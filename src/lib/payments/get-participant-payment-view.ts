import { selectCurrentOrder } from "@/lib/payments/select-current-order";
import { createAdminClient } from "@/utils/supabase/adminClient";

export type PaymentViewBilling = {
  invoice_email: string;
  po_number: string | null;
  vendor_number: string | null;
  vat_number: string;
  kvk_number: string | null;
  accounts_payable_name: string;
  internal_reference: string | null;
};

export type PaymentViewAddon = {
  id: string;
  label: string;
  price: number;
  quantity: number;
  listPrice: number | null;
};

export type PaymentView = {
  status: string | null;
  regime: string | null;
  totalAmount: number | null;
  planAmount: number | null;
  planListPrice: number | null;
  currency: string | null;
  planLabel: string | null;
  paymentUrl: string | null;
  discountPercent: number;
  discountScope: string;
  mollieDetail: string | null;
  settlementChannel: string;
  molliePaymentId: string | null;
  addons: PaymentViewAddon[];
  billing: PaymentViewBilling | null;
};

export const getParticipantPaymentView = async (
  userId: string
): Promise<PaymentView | null> => {
  const admin = await createAdminClient();
  const { data: orders, error } = await admin
    .from("participant_orders")
    .select(
      "id, payment_status, payment_regime, total_amount, plan_price_snapshot, plan_list_price, currency, plan_label_snapshot, mollie_payment_link_url, mollie_payment_id, discount_percent, discount_scope, mollie_detail, settlement_channel"
    )
    .eq("user_id", userId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  const order = error ? null : selectCurrentOrder(orders ?? []);
  if (!order) return null;

  const [{ data: addons }, { data: billing }] = await Promise.all([
    admin
      .from("participant_order_addons")
      .select("id, label_snapshot, price_snapshot, list_price_snapshot, quantity")
      .eq("order_id", order.id),
    admin
      .from("participant_billing_details")
      .select(
        "invoice_email, po_number, vendor_number, vat_number, kvk_number, accounts_payable_name, internal_reference"
      )
      .eq("order_id", order.id)
      .maybeSingle(),
  ]);

  return {
    status: order.payment_status,
    regime: order.payment_regime,
    totalAmount: Number(order.total_amount),
    planAmount: Number(order.plan_price_snapshot),
    planListPrice:
      order.plan_list_price == null ? null : Number(order.plan_list_price),
    currency: order.currency,
    planLabel: order.plan_label_snapshot,
    paymentUrl: order.mollie_payment_link_url,
    discountPercent: Number(order.discount_percent ?? 0),
    discountScope: order.discount_scope ?? "none",
    mollieDetail: order.mollie_detail ? String(order.mollie_detail) : null,
    settlementChannel:
      order.settlement_channel === "external" ? "external" : "mollie",
    molliePaymentId: order.mollie_payment_id
      ? String(order.mollie_payment_id)
      : null,
    addons: (addons ?? []).map((addon) => ({
      id: String(addon.id),
      label: addon.label_snapshot,
      price: Number(addon.price_snapshot),
      quantity: Math.max(1, Number(addon.quantity) || 1),
      listPrice:
        addon.list_price_snapshot == null
          ? null
          : Number(addon.list_price_snapshot),
    })),
    billing: billing
      ? {
          invoice_email: billing.invoice_email,
          po_number: billing.po_number,
          vendor_number: billing.vendor_number,
          vat_number: billing.vat_number,
          kvk_number: billing.kvk_number,
          accounts_payable_name: billing.accounts_payable_name,
          internal_reference: billing.internal_reference,
        }
      : null,
  };
};
