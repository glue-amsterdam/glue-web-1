import { buildOrderFromApplication } from "@/lib/payments/build-order-from-application";
import type { CatalogAddon } from "@/lib/payments/build-order-from-application";
import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";
import type { ParticipationIntent } from "@/schemas/participationSchemas";
import type { BillingDetails } from "@/schemas/paymentSchemas";
import type { SupabaseClient } from "@supabase/supabase-js";

export const persistApplicationOrder = async (
  admin: SupabaseClient,
  input: {
    userId: string;
    planId: string;
    plan: {
      label: string;
      price: number;
      currency: string;
      allowsInvoice: boolean;
      allowedAddonIds: readonly string[];
    };
    mollieAccountId?: string | null;
    addons: { id: string; quantity: number }[];
    requiresPoOrVendor: boolean;
    billingDetails?: BillingDetails | null;
    intent: ParticipationIntent;
  }
) => {
  const { data: existingOpen, error: openError } = await admin
    .from("participant_orders")
    .select("id")
    .eq("user_id", input.userId)
    .is("archived_at", null)
    .in("payment_status", OPEN_PAYMENT_STATUSES)
    .limit(1)
    .maybeSingle();
  if (openError) throw openError;
  if (existingOpen) {
    return { ok: false as const, error: "You already have a payment in progress." };
  }

  let catalog: CatalogAddon[] = [];
  const addonIds = input.addons.map((addon) => addon.id);
  if (addonIds.length > 0) {
    const { data, error } = await admin
      .from("participation_addons")
      .select("id, label, price, currency, is_enabled, max_quantity")
      .in("id", addonIds);
    if (error) throw error;
    catalog = (data ?? []).map((row) => ({
      id: String(row.id),
      label: String(row.label),
      price: Number(row.price),
      currency: String(row.currency ?? "EUR"),
      is_enabled: Boolean(row.is_enabled),
      max_quantity:
        row.max_quantity == null ? null : Number(row.max_quantity),
    }));
  }

  const built = buildOrderFromApplication(
    input.plan,
    catalog,
    {
      addons: input.addons,
      requiresPoOrVendor: input.requiresPoOrVendor,
      billingDetails: input.billingDetails,
    },
    input.intent
  );
  if (!built.ok) return built;

  const { data: inserted, error: insertError } = await admin
    .from("participant_orders")
    .insert({
      user_id: input.userId,
      plan_id: input.planId,
      plan_label_snapshot: built.order.planLabel,
      plan_price_snapshot: built.order.planPrice,
      addons_total: built.order.addonsTotal,
      total_amount: built.order.totalAmount,
      currency: built.order.currency,
      order_intent: built.order.orderIntent,
      payment_regime: built.order.paymentRegime,
      payment_status: "awaiting_approval",
      mollie_account_id: input.mollieAccountId ?? null,
    })
    .select("id")
    .single();
  if (insertError) throw insertError;

  if (built.order.lines.length > 0) {
    const { error: linesError } = await admin.from("participant_order_addons").insert(
      built.order.lines.map((line) => ({
        order_id: inserted.id,
        addon_id: line.addonId,
        label_snapshot: line.labelSnapshot,
        price_snapshot: line.priceSnapshot,
        quantity: line.quantity,
      }))
    );
    if (linesError) throw linesError;
  }

  if (built.order.billingDetails) {
    const billing = built.order.billingDetails;
    const { error: billingError } = await admin
      .from("participant_billing_details")
      .insert({
        order_id: inserted.id,
        user_id: input.userId,
        vat_number: billing.vat_number,
        kvk_number: billing.kvk_number ?? null,
        accounts_payable_name: billing.accounts_payable_name,
        invoice_email: billing.invoice_email,
        po_number: billing.po_number?.trim() || null,
        vendor_number: billing.vendor_number?.trim() || null,
        internal_reference: billing.internal_reference ?? null,
      });
    if (billingError) throw billingError;
  }

  return { ok: true as const, order: built.order, orderId: String(inserted.id) };
};
