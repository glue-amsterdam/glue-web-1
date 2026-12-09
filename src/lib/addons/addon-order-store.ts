import type { AddonCatalogItem } from "@/lib/addons/validate-addon-lines";
import type { ValidatedAddonLine } from "@/lib/addons/validate-addon-lines";
import { selectCurrentOrder } from "@/lib/payments/select-current-order";
import { resolveParticipantAccess } from "@/lib/payments/resolve-participant-access";
import type { ParticipantAccess } from "@/lib/payments/resolve-participant-access";
import type { PaymentStatus } from "@/schemas/paymentSchemas";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AddonOrderStatus = "awaiting_payment" | "paid" | "canceled";

export type AddonOrderRecord = {
  id: string;
  user_id: string;
  currency: string;
  total_amount: number;
  status: AddonOrderStatus;
  mollie_account_id: string | null;
  mollie_payment_link_id: string | null;
  mollie_payment_link_url: string | null;
  mollie_payment_id: string | null;
  paid_at: string | null;
  canceled_at: string | null;
};

export type AddonOrderLineView = {
  label: string;
  price: number;
  quantity: number;
};

export type AddonOrderStore = {
  getPurchaseEligibility: (userId: string) => Promise<{
    access: ParticipantAccess;
    email: string | null;
    displayName: string | null;
  }>;
  listCatalog: (ids: string[]) => Promise<AddonCatalogItem[]>;
  insertOrder: (input: {
    userId: string;
    currency: string;
    totalAmount: number;
    mollieAccountId: string | null;
  }) => Promise<AddonOrderRecord>;
  insertLines: (orderId: string, lines: ValidatedAddonLine[]) => Promise<void>;
  attachPaymentLink: (
    orderId: string,
    link: { id: string; url: string }
  ) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  getOrder: (orderId: string) => Promise<AddonOrderRecord | null>;
  getOrderByPaymentLinkId: (
    paymentLinkId: string
  ) => Promise<AddonOrderRecord | null>;
  listLines: (orderId: string) => Promise<AddonOrderLineView[]>;
  updateOrder: (
    orderId: string,
    patch: Partial<
      Pick<
        AddonOrderRecord,
        "status" | "paid_at" | "canceled_at" | "mollie_payment_id"
      >
    >,
    expectedStatus?: AddonOrderStatus
  ) => Promise<AddonOrderRecord | null>;
  getBuyer: (
    userId: string
  ) => Promise<{ email: string | null; displayName: string | null }>;
};

const asNumber = (value: unknown): number => Number(value ?? 0);

const asStatus = (value: unknown): AddonOrderStatus => {
  if (value === "paid" || value === "canceled") return value;
  return "awaiting_payment";
};

const mapOrder = (row: Record<string, unknown>): AddonOrderRecord => ({
  id: String(row.id),
  user_id: String(row.user_id),
  currency: String(row.currency ?? "EUR"),
  total_amount: asNumber(row.total_amount),
  status: asStatus(row.status),
  mollie_account_id: row.mollie_account_id ? String(row.mollie_account_id) : null,
  mollie_payment_link_id: row.mollie_payment_link_id
    ? String(row.mollie_payment_link_id)
    : null,
  mollie_payment_link_url: row.mollie_payment_link_url
    ? String(row.mollie_payment_link_url)
    : null,
  mollie_payment_id: row.mollie_payment_id ? String(row.mollie_payment_id) : null,
  paid_at: row.paid_at ? String(row.paid_at) : null,
  canceled_at: row.canceled_at ? String(row.canceled_at) : null,
});

export const readParticipantPlanLimits = async (
  admin: SupabaseClient,
  userId: string
): Promise<{ mollieAccountId: string | null; allowedAddonIds: string[] }> => {
  const { data: details, error } = await admin
    .from("participant_details")
    .select("plan_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!details?.plan_id) {
    return { mollieAccountId: null, allowedAddonIds: [] };
  }

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("mollie_account_id, allowed_addon_ids")
    .eq("plan_id", details.plan_id)
    .maybeSingle();
  if (planError) throw planError;

  const accountId = plan?.mollie_account_id;
  const allowedAddonIds = Array.isArray(plan?.allowed_addon_ids)
    ? plan.allowed_addon_ids.filter(
        (id): id is string => typeof id === "string"
      )
    : [];

  return {
    mollieAccountId:
      typeof accountId === "string" && accountId.length > 0 ? accountId : null,
    allowedAddonIds,
  };
};

export const readParticipantMollieAccountId = async (
  admin: SupabaseClient,
  userId: string
): Promise<string | null> => {
  const limits = await readParticipantPlanLimits(admin, userId);
  return limits.mollieAccountId;
};

export const createSupabaseAddonOrderStore = (
  admin: SupabaseClient
): AddonOrderStore => ({
  getPurchaseEligibility: async (userId) => {
    const [{ data: details }, { data: orders }, authUser] = await Promise.all([
      admin
        .from("participant_details")
        .select("status, is_active, display_name")
        .eq("user_id", userId)
        .maybeSingle(),
      admin
        .from("participant_orders")
        .select("payment_status, created_at")
        .eq("user_id", userId)
        .is("archived_at", null)
        .order("created_at", { ascending: false }),
      admin.auth.admin.getUserById(userId),
    ]);
    const current = selectCurrentOrder(orders ?? []);
    const access = resolveParticipantAccess({
      participantStatus: details?.status ?? null,
      isActive: Boolean(details?.is_active),
      latestOrderStatus: (current?.payment_status ?? null) as PaymentStatus | null,
      isMod: false,
    });
    return {
      access,
      email: authUser.data.user?.email ?? null,
      displayName: details?.display_name ? String(details.display_name) : null,
    };
  },
  listCatalog: async (ids) => {
    if (ids.length === 0) return [];
    const { data, error } = await admin
      .from("participation_addons")
      .select("id, label, price, currency, is_enabled, max_quantity")
      .in("id", ids);
    if (error) throw error;
    return (data ?? []).map(
      (row): AddonCatalogItem => ({
        id: String(row.id),
        label: String(row.label),
        price: asNumber(row.price),
        currency: String(row.currency ?? "EUR"),
        is_enabled: Boolean(row.is_enabled),
        max_quantity: row.max_quantity == null ? null : Number(row.max_quantity),
      })
    );
  },
  insertOrder: async (input) => {
    const { data, error } = await admin
      .from("addon_orders")
      .insert({
        user_id: input.userId,
        currency: input.currency,
        total_amount: input.totalAmount,
        status: "awaiting_payment",
        mollie_account_id: input.mollieAccountId,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapOrder(data);
  },
  insertLines: async (orderId, lines) => {
    const { error } = await admin.from("addon_order_lines").insert(
      lines.map((line) => ({
        order_id: orderId,
        addon_id: line.addonId,
        label_snapshot: line.label,
        price_snapshot: line.price,
        quantity: line.quantity,
      }))
    );
    if (error) throw error;
  },
  attachPaymentLink: async (orderId, link) => {
    const { error } = await admin
      .from("addon_orders")
      .update({
        mollie_payment_link_id: link.id,
        mollie_payment_link_url: link.url,
      })
      .eq("id", orderId);
    if (error) throw error;
  },
  deleteOrder: async (orderId) => {
    const { error } = await admin.from("addon_orders").delete().eq("id", orderId);
    if (error) throw error;
  },
  getOrder: async (orderId) => {
    const { data, error } = await admin
      .from("addon_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapOrder(data) : null;
  },
  getOrderByPaymentLinkId: async (paymentLinkId) => {
    const { data, error } = await admin
      .from("addon_orders")
      .select("*")
      .eq("mollie_payment_link_id", paymentLinkId)
      .maybeSingle();
    if (error) throw error;
    return data ? mapOrder(data) : null;
  },
  listLines: async (orderId) => {
    const { data, error } = await admin
      .from("addon_order_lines")
      .select("label_snapshot, price_snapshot, quantity")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => ({
      label: String(row.label_snapshot ?? ""),
      price: asNumber(row.price_snapshot),
      quantity: Math.max(1, asNumber(row.quantity) || 1),
    }));
  },
  updateOrder: async (orderId, patch, expectedStatus) => {
    const update: Record<string, unknown> = {};
    if (patch.status) update.status = patch.status;
    if (patch.paid_at !== undefined) update.paid_at = patch.paid_at;
    if (patch.canceled_at !== undefined) update.canceled_at = patch.canceled_at;
    if (patch.mollie_payment_id !== undefined) {
      update.mollie_payment_id = patch.mollie_payment_id;
    }
    let query = admin.from("addon_orders").update(update).eq("id", orderId);
    if (expectedStatus) query = query.eq("status", expectedStatus);
    const { data, error } = await query.select("*").maybeSingle();
    if (error) throw error;
    return data ? mapOrder(data) : null;
  },
  getBuyer: async (userId) => {
    const [{ data }, authUser] = await Promise.all([
      admin
        .from("participant_details")
        .select("display_name")
        .eq("user_id", userId)
        .maybeSingle(),
      admin.auth.admin.getUserById(userId),
    ]);
    return {
      email: authUser.data.user?.email ?? null,
      displayName: data?.display_name ? String(data.display_name) : null,
    };
  },
});
