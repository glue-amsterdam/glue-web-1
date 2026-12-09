import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapAddonPurchase,
  type AddonPurchase,
} from "@/lib/addons/addon-purchase";

export const ADDON_PURCHASES_PAGE_SIZE = 25;

export const ADDON_PURCHASE_STATUSES = [
  "all",
  "pending",
  "paid",
  "canceled",
] as const;

export type AddonPurchaseListStatus = (typeof ADDON_PURCHASE_STATUSES)[number];

export type AddonPurchasePageItem = AddonPurchase & {
  displayName: string;
};

export type AddonPurchasesPageQuery = {
  page: number;
  status: AddonPurchaseListStatus;
  unfulfilledOnly: boolean;
};

export type AddonPurchasesPageResponse = {
  items: AddonPurchasePageItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

const clampPage = (value: number) =>
  Number.isFinite(value) && value >= 1 ? Math.floor(value) : 1;

const isListStatus = (value: string | null): value is AddonPurchaseListStatus =>
  ADDON_PURCHASE_STATUSES.includes(value as AddonPurchaseListStatus);

export const parseAddonPurchasesPageSearchParams = (
  searchParams: URLSearchParams
): AddonPurchasesPageQuery => {
  const rawStatus = searchParams.get("status");
  return {
    page: clampPage(Number(searchParams.get("page") ?? "1")),
    status: isListStatus(rawStatus) ? rawStatus : "all",
    unfulfilledOnly: searchParams.get("unfulfilled") === "1",
  };
};

export const listAddonPurchasesPage = async (
  admin: SupabaseClient,
  query: AddonPurchasesPageQuery
): Promise<AddonPurchasesPageResponse> => {
  const limit = ADDON_PURCHASES_PAGE_SIZE;
  const page = clampPage(query.page);
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let request = admin
    .from("participant_addon_purchases")
    .select("*", { count: "exact" })
    .order("purchased_at", { ascending: false })
    .order("line_id", { ascending: false });

  if (query.unfulfilledOnly) {
    request = request.is("fulfilled_at", null).eq("status", "paid");
  } else if (query.status !== "all") {
    request = request.eq("status", query.status);
  }

  const { data, error, count } = await request.range(from, to);
  if (error) throw new Error(error.message);

  const purchases = (data ?? []).map((row) =>
    mapAddonPurchase(row as Record<string, unknown>)
  );
  const userIds = [...new Set(purchases.map((purchase) => purchase.userId))];
  const names = new Map<string, string>();

  if (userIds.length > 0) {
    const { data: profiles, error: profilesError } = await admin
      .from("participant_details")
      .select("user_id, display_name")
      .in("user_id", userIds);
    if (profilesError) throw new Error(profilesError.message);
    for (const profile of profiles ?? []) {
      names.set(String(profile.user_id), String(profile.display_name ?? ""));
    }
  }

  const total = count ?? 0;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    items: purchases.map((purchase) => ({
      ...purchase,
      displayName: names.get(purchase.userId) ?? "",
    })),
    page,
    limit,
    total,
    totalPages,
  };
};
