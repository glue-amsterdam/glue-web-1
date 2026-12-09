import type { AddonOrderStore } from "@/lib/addons/addon-order-store";
import type { ModeratorAddonNotice } from "@/lib/addons/moderator-addon-notice";
import { buildUsersAdminReviewUrl } from "@/lib/admin/users-admin-review-url";
import type { PaymentEmail } from "@/lib/payments/payment-records";
import type { MolliePaymentReader } from "@/lib/payments/process-mollie-webhook";

export type AddonWebhookOutcome = {
  handled: boolean;
  userId: string | null;
  participantEmail: PaymentEmail | null;
  refundAlert: PaymentEmail | null;
  modNotice: ModeratorAddonNotice | null;
};

const emptyOutcome = (): AddonWebhookOutcome => ({
  handled: false,
  userId: null,
  participantEmail: null,
  refundAlert: null,
  modNotice: null,
});

const orderIdFromDescription = (description: string | null | undefined) => {
  const match = description?.match(
    /add-ons order ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
  );
  return match?.[1] ?? null;
};

const addonTotalLabel = (
  currency: string,
  lines: Array<{ price: number; quantity: number }>
) => {
  const total = lines.reduce(
    (sum, line) => sum + line.price * line.quantity,
    0
  );
  return `${currency} ${total.toFixed(2)}`;
};

export const processAddonWebhook = async (
  store: AddonOrderStore,
  mollie: MolliePaymentReader,
  input: {
    paymentId: string;
    baseUrl: string;
    adminEmails: string[];
    accountId?: string | null;
  }
): Promise<AddonWebhookOutcome> => {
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
      : await store.getOrder(payment.id);

  if (!order) return emptyOutcome();

  const webhookAccountId = input.accountId ?? null;
  if ((order.mollie_account_id ?? null) !== webhookAccountId) {
    return emptyOutcome();
  }
  if (payment.status !== "paid") {
    return { ...emptyOutcome(), handled: true };
  }

  if (order.status === "canceled") {
    const alertTo = input.adminEmails[0];
    return {
      handled: true,
      userId: null,
      participantEmail: null,
      modNotice: null,
      refundAlert: alertTo
        ? {
            to: alertTo,
            template: "participant-payment-needs-refund",
            variables: {
              user_name: order.user_id,
              amount: `${order.currency} ${Number(order.total_amount).toFixed(2)}`,
              payment_url: payment.id,
            },
          }
        : null,
    };
  }

  if (order.status !== "awaiting_payment") {
    return { ...emptyOutcome(), handled: true };
  }

  const updated = await store.updateOrder(
    order.id,
    {
      status: "paid",
      paid_at: new Date().toISOString(),
      ...(payment.id.startsWith("tr_") ? { mollie_payment_id: payment.id } : {}),
    },
    "awaiting_payment"
  );
  if (!updated) return { ...emptyOutcome(), handled: true };

  const [buyer, lines] = await Promise.all([
    store.getBuyer(order.user_id),
    store.listLines(order.id),
  ]);
  const totalLabel = addonTotalLabel(updated.currency, lines);
  const dashboardUrl = `${input.baseUrl.replace(/\/$/, "")}/dashboard/${order.user_id}/add-ons`;
  const modNotice: ModeratorAddonNotice = {
    userId: order.user_id,
    userName: buyer.displayName || buyer.email || order.user_id,
    email: buyer.email ?? "",
    lines: lines.map((line) => ({
      label: line.label,
      quantity: line.quantity,
      unitPrice: line.price,
    })),
    totalLabel,
    reviewUrl: buildUsersAdminReviewUrl(input.baseUrl, order.user_id),
  };

  return {
    handled: true,
    userId: order.user_id,
    refundAlert: null,
    modNotice,
    participantEmail: buyer.email
      ? {
          to: buyer.email,
          template: "addon-payment-confirmed",
          variables: {
            user_name: buyer.displayName || buyer.email,
            email: buyer.email,
            amount: totalLabel,
            dashboard_url: dashboardUrl,
          },
        }
      : null,
  };
};
