import { buildLoginHref } from "@/lib/auth/post-auth-redirect";
import {
  buildModeratorUsersAdminPath,
  buildUsersAdminPath,
  parseUsersAdminFocusUserId,
} from "@/lib/admin/users-admin-review-url";
import { getIsPlatformMod } from "@/lib/permissions/get-is-mod";
import { createClient } from "@/utils/supabase/server";
import { notFound, redirect } from "next/navigation";

export default async function UsersAdminEntryPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  const params = await searchParams;
  const focusUserId = parseUsersAdminFocusUserId(params.user);
  const returnTo = buildUsersAdminPath(focusUserId);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(buildLoginHref({ returnTo }));
  }

  const isModerator = await getIsPlatformMod(supabase, user.id);
  if (!isModerator) {
    notFound();
  }

  redirect(buildModeratorUsersAdminPath(user.id, focusUserId));
}
