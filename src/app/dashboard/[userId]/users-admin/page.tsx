import {
  DEFAULT_ADMIN_USERS_PAGE_QUERY,
  getAdminUsersPage,
  type AdminUsersPageResponse,
} from "@/lib/admin/get-admin-users-page";
import { parseUsersAdminFocusUserId } from "@/lib/admin/users-admin-review-url";
import { generateDashboardSectionMetadata } from "@/lib/metadata/build-dashboard-metadata";
import { getIsPlatformMod } from "@/lib/permissions/get-is-mod";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { createClient } from "@/utils/supabase/server";
import { notFound, redirect } from "next/navigation";
import UsersAdminClient from "@/app/dashboard/[userId]/users-admin/users-admin-client";
import type { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ userId: string }>;
}): Promise<Metadata> {
  const { userId } = await params;
  return generateDashboardSectionMetadata(userId, "Users Admin");
}

export default async function UsersAdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ user?: string }>;
}) {
  const { userId } = await params;
  const { user: focusUserParam } = await searchParams;
  const focusUserId = parseUsersAdminFocusUserId(focusUserParam);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const isModerator = await getIsPlatformMod(supabase, user.id);
  if (!isModerator) {
    notFound();
  }

  const admin = await createAdminClient();
  const initialData: AdminUsersPageResponse = await getAdminUsersPage(admin, {
    ...DEFAULT_ADMIN_USERS_PAGE_QUERY,
    search: focusUserId ?? "",
    ...(focusUserId ? { category: "all" as const } : {}),
  });

  return (
    <UsersAdminClient
      initialData={initialData}
      initialFocusUserId={focusUserId}
      key={`${userId}:${focusUserId ?? ""}`}
    />
  );
}
