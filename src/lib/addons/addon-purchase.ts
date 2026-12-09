import type { SupabaseClient } from "@supabase/supabase-js";

export type AddonPurchaseSource = "application" | "addon_order";
export type AddonPurchaseStatus = "pending" | "paid" | "canceled";

export type AddonPurchase = {
  lineId: string;
  source: AddonPurchaseSource;
  orderId: string;
  userId: string;
  addonId: string | null;
  label: string;
  unitPrice: number;
  quantity: number;
  currency: string;
  status: AddonPurchaseStatus;
  purchasedAt: string;
  paidAt: string | null;
  fulfilledAt: string | null;
  paymentUrl: string | null;
};

const asStatus = (value: unknown): AddonPurchaseStatus => {
  if (value === "paid" || value === "canceled") return value;
  return "pending";
};

const asSource = (value: unknown): AddonPurchaseSource =>
  value === "application" ? "application" : "addon_order";

export const mapAddonPurchase = (
  row: Record<string, unknown>
): AddonPurchase => ({
  lineId: String(row.line_id),
  source: asSource(row.source),
  orderId: String(row.order_id),
  userId: String(row.user_id),
  addonId: row.addon_id ? String(row.addon_id) : null,
  label: String(row.label ?? ""),
  unitPrice: Number(row.unit_price ?? 0),
  quantity: Math.max(1, Number(row.quantity ?? 1) || 1),
  currency: String(row.currency ?? "EUR"),
  status: asStatus(row.status),
  purchasedAt: String(row.purchased_at ?? ""),
  paidAt: row.paid_at ? String(row.paid_at) : null,
  fulfilledAt: row.fulfilled_at ? String(row.fulfilled_at) : null,
  paymentUrl: row.payment_url ? String(row.payment_url) : null,
});

export const ownedAddonQuantities = (
  purchases: Pick<AddonPurchase, "addonId" | "quantity" | "status">[]
): Record<string, number> => {
  const totals: Record<string, number> = {};
  for (const purchase of purchases) {
    if (!purchase.addonId || purchase.status === "canceled") continue;
    totals[purchase.addonId] =
      (totals[purchase.addonId] ?? 0) + purchase.quantity;
  }
  return totals;
};

export const listAddonPurchases = async (
  admin: SupabaseClient,
  userId: string
): Promise<AddonPurchase[]> => {
  const { data, error } = await admin
    .from("participant_addon_purchases")
    .select("*")
    .eq("user_id", userId)
    .order("purchased_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => mapAddonPurchase(row));
};
