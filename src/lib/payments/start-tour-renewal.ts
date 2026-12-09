import {
  CLEARED_PAYMENT_STATUSES,
  OPEN_PAYMENT_STATUSES,
} from "@/lib/payments/payment-status-transitions";
import type {
  ParticipantOrderRecord,
  PaymentLinkCreator,
  PaymentStore,
} from "@/lib/payments/payment-records";
import type { PaymentStatus } from "@/schemas/paymentSchemas";

export type StartTourRenewalResult =
  | { ok: true; order: ParticipantOrderRecord; paymentUrl: string | null }
  | { ok: false; error: string };

const blocksRenewal = (status: PaymentStatus) =>
  OPEN_PAYMENT_STATUSES.includes(status) ||
  CLEARED_PAYMENT_STATUSES.includes(status);

export const startTourRenewal = async (
  store: PaymentStore,
  links: PaymentLinkCreator,
  input: { userId: string }
): Promise<StartTourRenewalResult> => {
  const participant = await store.getParticipant(input.userId);
  if (
    !participant ||
    participant.status !== "accepted" ||
    !participant.is_active
  ) {
    return {
      ok: false,
      error: "Renewal is only available for an active accepted participant.",
    };
  }

  const orders = await store.listOrders(input.userId);
  if (orders.some((order) => blocksRenewal(order.payment_status))) {
    return { ok: false, error: "You already have a payment for this tour." };
  }

  const quote = await store.getPlanQuote(participant.plan_id);
  if (!quote) {
    return { ok: false, error: "This plan cannot be renewed." };
  }

  const total = quote.price;
  const waived = total <= 0;
  const inserted = await store.insertOrder({
    user_id: participant.user_id,
    plan_id: participant.plan_id,
    plan_label_snapshot: quote.label,
    plan_price_snapshot: total,
    addons_total: 0,
    total_amount: total,
    currency: quote.currency,
    mollie_account_id: quote.mollieAccountId,
    order_intent: "renewal",
    payment_regime: "direct",
    payment_status: waived ? "waived" : "awaiting_payment",
    settlement_channel: "mollie",
  });

  if (waived) {
    return { ok: true, order: inserted, paymentUrl: null };
  }

  const link = await links.create(inserted, []);
  const updated = await store.updateOrder(inserted.id, {
    mollie_payment_link_id: link.id,
    mollie_payment_link_url: link.url,
    payment_link_sent_at: new Date().toISOString(),
  });
  if (!updated) {
    return { ok: false, error: "Failed to start the payment for this tour." };
  }

  return { ok: true, order: updated, paymentUrl: link.url };
};
