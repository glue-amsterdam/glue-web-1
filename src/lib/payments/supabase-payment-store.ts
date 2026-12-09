import { applyReactivationProfile } from "@/lib/payments/apply-reactivation-profile";
import type { DiscountScope } from "@/lib/payments/apply-order-discount";
import { DISCOUNT_SCOPES } from "@/lib/payments/apply-order-discount";
import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";
import type {
  OrderAddonLine,
  ParticipantOrderRecord,
  PaymentStore,
  SettlementChannel,
} from "@/lib/payments/payment-records";
import type { OrderIntent } from "@/schemas/paymentSchemas";
import type { SupabaseClient } from "@supabase/supabase-js";

const asNumber = (value: unknown): number => Number(value ?? 0);

const asDiscountScope = (value: unknown): DiscountScope =>
  DISCOUNT_SCOPES.includes(value as DiscountScope)
    ? (value as DiscountScope)
    : "none";

const asSettlementChannel = (value: unknown): SettlementChannel =>
  value === "external" ? "external" : "mollie";

const asOrderIntent = (value: unknown): OrderIntent => {
  if (value === "reactivation" || value === "renewal") return value;
  return "new";
};

const mapOrder = (
  row: Record<string, unknown>,
  invoiceEmail: string | null
): ParticipantOrderRecord => ({
  id: String(row.id),
  user_id: String(row.user_id),
  plan_id: row.plan_id ? String(row.plan_id) : null,
  plan_label_snapshot: String(row.plan_label_snapshot ?? ""),
  plan_price_snapshot: asNumber(row.plan_price_snapshot),
  addons_total: asNumber(row.addons_total),
  total_amount: asNumber(row.total_amount),
  currency: String(row.currency ?? "EUR"),
  order_intent: asOrderIntent(row.order_intent),
  payment_regime:
    row.payment_regime === "invoice_first" ? "invoice_first" : "direct",
  payment_status: row.payment_status as ParticipantOrderRecord["payment_status"],
  mollie_account_id: row.mollie_account_id ? String(row.mollie_account_id) : null,
  mollie_payment_link_id: row.mollie_payment_link_id
    ? String(row.mollie_payment_link_id)
    : null,
  mollie_payment_link_url: row.mollie_payment_link_url
    ? String(row.mollie_payment_link_url)
    : null,
  mollie_payment_id: row.mollie_payment_id ? String(row.mollie_payment_id) : null,
  invoice_email: invoiceEmail,
  paid_at: row.paid_at ? String(row.paid_at) : null,
  discount_percent: asNumber(row.discount_percent),
  discount_scope: asDiscountScope(row.discount_scope),
  plan_list_price:
    row.plan_list_price == null ? null : asNumber(row.plan_list_price),
  addons_list_total:
    row.addons_list_total == null ? null : asNumber(row.addons_list_total),
  mollie_detail: row.mollie_detail ? String(row.mollie_detail) : null,
  settlement_channel: asSettlementChannel(row.settlement_channel),
  archived_at: row.archived_at ? String(row.archived_at) : null,
});

const withInvoiceEmail = async (
  admin: SupabaseClient,
  row: Record<string, unknown> | null
): Promise<ParticipantOrderRecord | null> => {
  if (!row) return null;
  const { data } = await admin
    .from("participant_billing_details")
    .select("invoice_email")
    .eq("order_id", row.id)
    .maybeSingle();
  return mapOrder(row, data?.invoice_email ? String(data.invoice_email) : null);
};

export const createSupabasePaymentStore = (
  admin: SupabaseClient
): PaymentStore => ({
  getParticipant: async (userId) => {
    const [{ data }, authUser] = await Promise.all([
      admin
        .from("participant_details")
        .select(
          "user_id, status, is_active, display_name, plan_id, reactivation_requested, reactivation_notes"
        )
        .eq("user_id", userId)
        .maybeSingle(),
      admin.auth.admin.getUserById(userId),
    ]);
    if (!data) return null;
    return {
      user_id: data.user_id,
      status: data.status ?? "pending",
      is_active: Boolean(data.is_active),
      email: authUser.data.user?.email ?? null,
      display_name: data.display_name ?? null,
      plan_id: data.plan_id ?? null,
      reactivation_requested: Boolean(data.reactivation_requested),
      reactivation_notes:
        (data.reactivation_notes as Record<string, unknown> | null) ?? null,
    };
  },
  updateParticipant: async (userId, patch) => {
    const update: Record<string, unknown> = {};
    if (patch.status !== undefined) update.status = patch.status;
    if (patch.is_active !== undefined) update.is_active = patch.is_active;
    if (patch.reactivation_requested !== undefined) {
      update.reactivation_requested = patch.reactivation_requested;
    }
    if (Object.keys(update).length === 0) return;
    const { error } = await admin
      .from("participant_details")
      .update(update)
      .eq("user_id", userId);
    if (error) throw error;
  },
  getOrder: async (orderId) => {
    const { data, error } = await admin
      .from("participant_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    return withInvoiceEmail(admin, data);
  },
  listOrderAddons: async (orderId) => {
    const { data, error } = await admin
      .from("participant_order_addons")
      .select("id, label_snapshot, price_snapshot, list_price_snapshot, quantity")
      .eq("order_id", orderId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(
      (row): OrderAddonLine => ({
        id: String(row.id),
        label: String(row.label_snapshot ?? ""),
        price: asNumber(row.price_snapshot),
        listPrice:
          row.list_price_snapshot == null
            ? null
            : asNumber(row.list_price_snapshot),
        quantity: Math.max(1, asNumber(row.quantity) || 1),
      })
    );
  },
  updateAddonPrices: async (orderId, lines) => {
    await Promise.all(
      lines.map(async (line) => {
        const { error } = await admin
          .from("participant_order_addons")
          .update({
            price_snapshot: line.price,
            list_price_snapshot: line.listPrice,
          })
          .eq("id", line.id)
          .eq("order_id", orderId);
        if (error) throw error;
      })
    );
  },
  listOrders: async (userId) => {
    const { data, error } = await admin
      .from("participant_orders")
      .select("*")
      .eq("user_id", userId)
      .is("archived_at", null)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return Promise.all(
      (data ?? []).map((row) => withInvoiceEmail(admin, row))
    ).then((rows) =>
      rows.filter((row): row is ParticipantOrderRecord => row !== null)
    );
  },
  getLatestOrder: async (userId) => {
    const { data, error } = await admin
      .from("participant_orders")
      .select("*")
      .eq("user_id", userId)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return withInvoiceEmail(admin, data);
  },
  getOpenOrder: async (userId) => {
    const { data, error } = await admin
      .from("participant_orders")
      .select("*")
      .eq("user_id", userId)
      .is("archived_at", null)
      .in("payment_status", OPEN_PAYMENT_STATUSES)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return withInvoiceEmail(admin, data);
  },
  getOrderByPaymentLinkId: async (paymentLinkId) => {
    const { data, error } = await admin
      .from("participant_orders")
      .select("*")
      .eq("mollie_payment_link_id", paymentLinkId)
      .maybeSingle();
    if (error) throw error;
    return withInvoiceEmail(admin, data);
  },
  getOrderByMolliePaymentId: async (paymentId) => {
    const { data, error } = await admin
      .from("participant_orders")
      .select("*")
      .eq("mollie_payment_id", paymentId)
      .maybeSingle();
    if (error) throw error;
    return withInvoiceEmail(admin, data);
  },
  insertOrder: async (input) => {
    const { data, error } = await admin
      .from("participant_orders")
      .insert({
        user_id: input.user_id,
        plan_id: input.plan_id,
        plan_label_snapshot: input.plan_label_snapshot,
        plan_price_snapshot: input.plan_price_snapshot,
        addons_total: input.addons_total,
        total_amount: input.total_amount,
        currency: input.currency,
        order_intent: input.order_intent,
        payment_regime: input.payment_regime,
        payment_status: input.payment_status,
        mollie_account_id: input.mollie_account_id,
      })
      .select("*")
      .single();
    if (error) throw error;
    return mapOrder(data, input.invoice_email ?? null);
  },
  updateOrder: async (orderId, patch, expectedStatus) => {
    const update: Record<string, unknown> = {};
    if (patch.payment_status) update.payment_status = patch.payment_status;
    if (patch.mollie_payment_link_id !== undefined) {
      update.mollie_payment_link_id = patch.mollie_payment_link_id;
    }
    if (patch.mollie_payment_link_url !== undefined) {
      update.mollie_payment_link_url = patch.mollie_payment_link_url;
    }
    if (patch.mollie_payment_id !== undefined) {
      update.mollie_payment_id = patch.mollie_payment_id;
    }
    if ("paid_at" in patch) update.paid_at = new Date().toISOString();
    if ("invoice_sent_at" in patch) update.invoice_sent_at = new Date().toISOString();
    if ("payment_link_sent_at" in patch) {
      update.payment_link_sent_at = new Date().toISOString();
    }
    if (patch.plan_price_snapshot !== undefined) {
      update.plan_price_snapshot = patch.plan_price_snapshot;
    }
    if (patch.addons_total !== undefined) update.addons_total = patch.addons_total;
    if (patch.total_amount !== undefined) update.total_amount = patch.total_amount;
    if (patch.discount_percent !== undefined) {
      update.discount_percent = patch.discount_percent;
    }
    if (patch.discount_scope !== undefined) {
      update.discount_scope = patch.discount_scope;
    }
    if (patch.plan_list_price !== undefined) {
      update.plan_list_price = patch.plan_list_price;
    }
    if (patch.addons_list_total !== undefined) {
      update.addons_list_total = patch.addons_list_total;
    }
    if ("mollie_detail" in patch) update.mollie_detail = patch.mollie_detail;
    if (patch.settlement_channel !== undefined) {
      update.settlement_channel = patch.settlement_channel;
    }

    let query = admin.from("participant_orders").update(update).eq("id", orderId);
    if (expectedStatus) query = query.eq("payment_status", expectedStatus);
    const { data, error } = await query.select("*").maybeSingle();
    if (error) throw error;
    return withInvoiceEmail(admin, data);
  },
  applyReactivationProfile: (userId) => applyReactivationProfile(admin, userId),
  cancelOpenOrders: async (userIds) => {
    if (userIds.length === 0) return [];
    const { data, error } = await admin
      .from("participant_orders")
      .update({ payment_status: "canceled" })
      .in("user_id", userIds)
      .is("archived_at", null)
      .in("payment_status", OPEN_PAYMENT_STATUSES)
      .select("id");
    if (error) throw error;
    return (data ?? []).map((row) => String(row.id));
  },
  getPlanQuote: async (planId) => {
    if (!planId) return null;
    const { data, error } = await admin
      .from("plans")
      .select("plan_label, plan_price, plan_currency, mollie_account_id")
      .eq("plan_id", planId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      label: String(data.plan_label ?? "Participation"),
      price: asNumber(data.plan_price),
      currency: String(data.plan_currency ?? "EUR"),
      mollieAccountId: data.mollie_account_id
        ? String(data.mollie_account_id)
        : null,
    };
  },
});
