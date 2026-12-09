import {
  buildAddonPaymentLinkLines,
  buildPaymentLinkLines,
} from "@/lib/mollie/build-payment-link-lines";
import { paymentLinkDescription } from "@/lib/mollie/payment-link-description";
import { formatMollieAmount } from "@/lib/payments/compute-order-total";
import type {
  CreatedPaymentLink,
  OrderAddonLine,
  ParticipantOrderRecord,
  PaymentLinkCreator,
} from "@/lib/payments/payment-records";
import { resolveMollieApiKey } from "@/lib/mollie/accounts";
import type { MolliePaymentSnapshot } from "@/lib/payments/process-mollie-webhook";
import { Client } from "mollie-api-typescript";

const clients = new Map<string, Client>();

const clientCacheKey = (accountId: string | null) => accountId ?? "";

export const getMollieClient = (accountId: string | null = null): Client => {
  const cacheKey = clientCacheKey(accountId);
  const existing = clients.get(cacheKey);
  if (existing) return existing;
  const created = new Client({
    security: { apiKey: resolveMollieApiKey(accountId) },
  });
  clients.set(cacheKey, created);
  return created;
};

const siteBaseUrl = () =>
  (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");

const webhookBaseUrl = () =>
  (process.env.MOLLIE_WEBHOOK_BASE_URL ?? siteBaseUrl()).replace(/\/$/, "");

const orderWebhookUrl = (accountId: string | null) => {
  const base = webhookBaseUrl();
  return accountId
    ? `${base}/api/webhooks/mollie/${accountId}`
    : `${base}/api/webhooks/mollie`;
};

const addonWebhookUrl = (accountId: string | null) => {
  const base = webhookBaseUrl();
  return accountId
    ? `${base}/api/webhooks/mollie/addons/${accountId}`
    : `${base}/api/webhooks/mollie/addons`;
};

export { paymentLinkDescription } from "@/lib/mollie/payment-link-description";

export const addonOrderDescription = (orderId: string): string =>
  `GLUE add-ons order ${orderId}`.slice(0, 255);

export const createAddonOrderPaymentLink = async (input: {
  orderId: string;
  userId: string;
  currency: string;
  totalCents: number;
  lines: OrderAddonLine[];
  mollieAccountId?: string | null;
}): Promise<CreatedPaymentLink> => {
  const accountId = input.mollieAccountId ?? null;
  const mollie = getMollieClient(accountId);
  const created = await mollie.paymentLinks.create({
    requestBody: {
      description: addonOrderDescription(input.orderId),
      amount: {
        currency: input.currency,
        value: formatMollieAmount(input.totalCents),
      },
      lines: buildAddonPaymentLinkLines(input.currency, input.lines),
      redirectUrl: `${siteBaseUrl()}/dashboard/${input.userId}/add-ons?return=1`,
      webhookUrl: addonWebhookUrl(accountId),
      reusable: false,
    },
  });

  return {
    id: created.id,
    url: created.links.paymentLink.href,
  };
};

export const createMolliePaymentLinkCreator = (): PaymentLinkCreator => ({
  create: async (
    order,
    addons: OrderAddonLine[] = []
  ): Promise<CreatedPaymentLink> => {
    const accountId = order.mollie_account_id ?? null;
    const mollie = getMollieClient(accountId);
    const cents = Math.round(Number(order.total_amount) * 100);
    const created = await mollie.paymentLinks.create({
      requestBody: {
        description: paymentLinkDescription(order),
        amount: {
          currency: order.currency,
          value: formatMollieAmount(cents),
        },
        lines: buildPaymentLinkLines(order, addons),
        redirectUrl: `${siteBaseUrl()}/dashboard/${order.user_id}/participant-details?return=1`,
        webhookUrl: orderWebhookUrl(accountId),
        reusable: false,
      },
    });

    return {
      id: created.id,
      url: created.links.paymentLink.href,
    };
  },
  archive: async (paymentLinkId, accountId = null) => {
    await getMollieClient(accountId).paymentLinks.update({
      paymentLinkId,
      requestBody: { archived: true },
    });
  },
  updateDescription: async (paymentLinkId, accountId, description) => {
    await getMollieClient(accountId).paymentLinks.update({
      paymentLinkId,
      requestBody: { description },
    });
  },
});

export const readMolliePaymentLink = async (
  paymentLinkId: string,
  accountId: string | null = null
): Promise<MolliePaymentSnapshot> => {
  const mollie = getMollieClient(accountId);
  const link = await mollie.paymentLinks.get({ paymentLinkId });
  let transactionId: string | null = null;
  if (link.paidAt) {
    try {
      const page = await mollie.paymentLinks.listPayments({ paymentLinkId });
      const payments = page.result?.embedded?.payments ?? [];
      transactionId =
        payments.find((payment) => String(payment.status) === "paid")?.id ??
        null;
    } catch (error) {
      console.error("mollie payment link payments:", error);
    }
  }

  return {
    id: transactionId?.startsWith("tr_") ? transactionId : paymentLinkId,
    status: link.paidAt ? "paid" : "open",
    paymentLinkId,
    description: link.description,
  };
};

export const readMolliePayment = async (
  paymentId: string,
  accountId: string | null = null
): Promise<MolliePaymentSnapshot> => {
  const payment = await getMollieClient(accountId).payments.get({ paymentId });
  return {
    id: payment.id,
    status: String(payment.status),
    paymentLinkId: null,
    description: payment.description,
  };
};
