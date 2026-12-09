const FOCUS_USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const parseUsersAdminFocusUserId = (
  value: string | null | undefined
): string | null => {
  const trimmed = value?.trim() ?? "";
  if (!FOCUS_USER_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
};

export const buildUsersAdminPath = (focusUserId: string | null): string => {
  if (!focusUserId) return "/dashboard/users-admin";
  const params = new URLSearchParams({ user: focusUserId });
  return `/dashboard/users-admin?${params.toString()}`;
};

export const buildModeratorUsersAdminPath = (
  moderatorId: string,
  focusUserId: string | null
): string => {
  const params = new URLSearchParams();
  if (focusUserId) params.set("user", focusUserId);
  const query = params.toString();
  return `/dashboard/${moderatorId}/users-admin${query ? `?${query}` : ""}`;
};

export const buildUsersAdminReviewUrl = (
  baseUrl: string,
  userId: string
): string => {
  const origin = baseUrl.replace(/\/$/, "");
  const params = new URLSearchParams({ user: userId });
  return `${origin}/dashboard/users-admin?${params.toString()}`;
};
