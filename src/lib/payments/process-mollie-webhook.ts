import type { ModeratorAddonNotice } from "@/lib/addons/moderator-addon-notice";
import { buildUsersAdminReviewUrl } from "@/lib/admin/users-admin-review-url";
import type { PaymentEmail, PaymentStore } from "@/lib/payments/payment-records";
import { amountLabel } from "@/lib/payments/payment-records";

export type MolliePaymentSnapshot = {
  id: string;
  status: string;
  paymentLinkId: string | null;
  description?: string | null;
};

export const orderIdFromDescription = (description: string | null | undefined) => {
  const match = description?.match(
    /order ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  return match?.[1] ?? null;
};

export type MolliePaymentReader = {
  getPayment: (paymentId: string) => Promise<MolliePaymentSnapshot>;
  getPaymentLink?: (paymentLinkId: string) => Promise<MolliePaymentSnapshot>;
};

export type WebhookOutcome = {
  handled: boolean;
  activated: boolean;
  userId: string | null;
  email: PaymentEmail | null;
  adminAlert: PaymentEmail | null;
  modAddonNotice: ModeratorAddonNotice | null;
};

const emptyOutcome = (): WebhookOutcome => ({
  handled: false,
  activated: false,
  userId: null,
  email: null,
  adminAlert: null,
  modAddonNotice: null,
});

export const processMollieWebhook = async (
  store: PaymentStore,
  mollie: MolliePaymentReader,
  input: {
    paymentId: string;
    baseUrl: string;
    adminEmails: string[];
    accountId?: string | null;
  }
): Promise<WebhookOutcome> => {
  const payment = input.paymentId.startsWith("pl_")
    ? await mollie.getPaymentLink?.(input.paymentId)
    : input.paymentId.startsWith("tr_")
      ? await mollie.getPayment(input.paymentId)
      : null;
  if (!payment) return emptyOutcome();
  const describedOrderId = orderIdFromDescription(payment.description);
  const order = payment.paymentLinkId
    ? await store.getOrderByPaymentLinkId(payment.paymentLinkId)
    : describedOrderId
      ? await store.getOrder(describedOrderId)
      : await store.getOrderByMolliePaymentId(payment.id);

  if (!order) return emptyOutcome();

  const webhookAccountId = input.accountId ?? null;
  if ((order.mollie_account_id ?? null) !== webhookAccountId) {
    return emptyOutcome();
  }

  if (payment.status !== "paid") {
    return { ...emptyOutcome(), handled: true };
  }

  if (order.archived_at && order.payment_status !== "canceled") {
    return { ...emptyOutcome(), handled: true };
  }

  if (order.payment_status === "canceled") {
    const alertTo = input.adminEmails[0];
    return {
      handled: true,
      activated: false,
      userId: null,
      email: null,
      modAddonNotice: null,
      adminAlert: alertTo
        ? {
            to: alertTo,
            template: "participant-payment-needs-refund",
            variables: {
              user_name: order.user_id,
              amount: amountLabel(order),
              payment_url: payment.id,
            },
          }
        : null,
    };
  }

  if (order.payment_status !== "awaiting_payment") {
    return { ...emptyOutcome(), handled: true };
  }

  const updated = await store.updateOrder(
    order.id,
    {
      payment_status: "paid",
      paid_at: new Date().toISOString(),
      ...(payment.id.startsWith("tr_")
        ? { mollie_payment_id: payment.id }
        : {}),
    },
    "awaiting_payment"
  );

  if (!updated) {
    return { ...emptyOutcome(), handled: true };
  }

  await store.updateParticipant(order.user_id, { is_active: true });
  const [participant, addonLines] = await Promise.all([
    store.getParticipant(order.user_id),
    store.listOrderAddons(order.id),
  ]);
  const template =
    order.order_intent === "reactivation"
      ? "participant-reactivated"
      : order.order_intent === "renewal"
        ? "participant-payment-confirmed"
        : "participant-accepted";
  const addonTotal = addonLines.reduce(
    (sum, line) => sum + line.price * line.quantity,
    0
  );
  const modAddonNotice: ModeratorAddonNotice | null =
    addonLines.length > 0
      ? {
          userId: order.user_id,
          userName:
            participant?.display_name || participant?.email || order.user_id,
          email: participant?.email ?? "",
          lines: addonLines.map((line) => ({
            label: line.label,
            quantity: line.quantity,
            unitPrice: line.price,
          })),
          totalLabel: `${updated.currency} ${addonTotal.toFixed(2)}`,
          reviewUrl: buildUsersAdminReviewUrl(input.baseUrl, order.user_id),
        }
      : null;

  return {
    handled: true,
    activated: true,
    userId: order.user_id,
    adminAlert: null,
    modAddonNotice,
    email: participant?.email
      ? {
          to: participant.email,
          template,
          variables: {
            user_name: participant.display_name || participant.email,
            email: participant.email,
            amount: amountLabel(updated),
            dashboard_url: `${input.baseUrl.replace(/\/$/, "")}/dashboard/${order.user_id}/participant-details`,
            invoice_email: updated.invoice_email ?? participant.email ?? "",
          },
        }
      : null,
  };
};
