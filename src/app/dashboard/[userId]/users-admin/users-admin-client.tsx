"use client";

import type { AdminUsersPageResponse } from "@/lib/admin/get-admin-users-page";
import UsersAdminPanel from "@/app/dashboard/[userId]/users-admin/admin-panel-content";

type Props = {
  initialData: AdminUsersPageResponse;
  initialFocusUserId?: string | null;
};

export default function UsersAdminClient({
  initialData,
  initialFocusUserId = null,
}: Props) {
  return (
    <UsersAdminPanel
      initialData={initialData}
      initialFocusUserId={initialFocusUserId}
    />
  );
}
