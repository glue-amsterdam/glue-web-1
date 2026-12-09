import {
  applyOrderDiscount,
  parseDiscount,
} from "@/lib/payments/apply-order-discount";
import { paymentLinkDescription } from "@/lib/mollie/payment-link-description";
import {
  canEnablePayment,
  OPEN_PAYMENT_STATUSES,
} from "@/lib/payments/payment-status-transitions";
import { orderToResume } from "@/lib/payments/resume-priced-order";
import {
  amountLabel,
  type ParticipantOrderRecord,
  type PaymentEmail,
  type PaymentLinkCreator,
  type PaymentStore,
  type SettlementChannel,
} from "@/lib/payments/payment-records";
import type { PaymentRegime } from "@/schemas/paymentSchemas";

export type ApprovalOutcome = {
  order: ParticipantOrderRecord;
  activated: boolean;
  createdLink: boolean;
  email: PaymentEmail | null;
};

const dashboardUrl = (baseUrl: string, userId: string) =>
  `${baseUrl.replace(/\/$/, "")}/dashboard/${userId}/participant-details`;

const emailFor = (
  participantEmail: string | null,
  template: string,
  variables: Record<string, string>
): PaymentEmail | null => {
  if (!participantEmail) return null;
  return { to: participantEmail, template, variables };
};

const createLinkIfNeeded = async (
  store: PaymentStore,
  links: PaymentLinkCreator,
  order: ParticipantOrderRecord
): Promise<{ order: ParticipantOrderRecord; created: boolean }> => {
  if (order.mollie_payment_link_id && order.mollie_payment_link_url) {
    return { order, created: false };
  }

  const addons = await store.listOrderAddons(order.id);
  const link = await links.create(order, addons);
  const updated = await store.updateOrder(order.id, {
    mollie_payment_link_id: link.id,
    mollie_payment_link_url: link.url,
    payment_link_sent_at: new Date().toISOString(),
  });
  if (!updated) {
    throw new Error("Failed to store the payment link");
  }
  return { order: updated, created: true };
};

const retirePaymentLink = async (
  links: PaymentLinkCreator,
  order: ParticipantOrderRecord
): Promise<
  | { mollie_payment_link_id: null; mollie_payment_link_url: null }
  | Record<string, never>
> => {
  if (!order.mollie_payment_link_id) return {};
  if (links.archive) {
    try {
      await links.archive(
        order.mollie_payment_link_id,
        order.mollie_account_id ?? null
      );
    } catch (error) {
      console.error("archive payment link:", error);
    }
  }
  return {
    mollie_payment_link_id: null,
    mollie_payment_link_url: null,
  };
};

export type ApprovalRequestInput = {
  userId: string;
  baseUrl: string;
  settlement?: SettlementChannel;
  discountPercent?: number;
  discountScope?: string;
  mollieDetail?: string | null;
};

const resolveSettlement = (
  regime: PaymentRegime,
  settlement: SettlementChannel | undefined
): SettlementChannel => {
  if (regime !== "invoice_first") return "mollie";
  if (settlement !== "mollie" && settlement !== "external") {
    throw new Error(
      "Choose Mollie or an outside payment for an invoice-first participant"
    );
  }
  return settlement;
};

const applyDiscountIfNeeded = async (
  store: PaymentStore,
  order: ParticipantOrderRecord,
  percent: number,
  scope: ReturnType<typeof parseDiscount>["scope"]
): Promise<ParticipantOrderRecord> => {
  if (percent <= 0 || scope === "none") return order;
  const addons = await store.listOrderAddons(order.id);
  const discounted = applyOrderDiscount({
    planPrice: order.plan_price_snapshot,
    planListPrice: order.plan_list_price ?? null,
    addons,
    percent,
    scope,
  });
  await store.updateAddonPrices(
    order.id,
    discounted.addons.map((line) => ({
      id: line.id,
      price: line.price,
      listPrice: line.listPrice,
    }))
  );
  const updated = await store.updateOrder(order.id, {
    plan_list_price: discounted.planListPrice,
    plan_price_snapshot: discounted.planPrice,
    addons_list_total: discounted.addonsListTotal,
    addons_total: discounted.addonsTotal,
    total_amount: discounted.totalAmount,
    discount_percent: percent,
    discount_scope: scope,
  });
  if (!updated) throw new Error("Failed to store the discount");
  return updated;
};

export const approveParticipant = async (
  store: PaymentStore,
  links: PaymentLinkCreator,
  input: ApprovalRequestInput
): Promise<ApprovalOutcome> => {
  const participant = await store.getParticipant(input.userId);
  if (!participant) {
    throw new Error("Participant not found");
  }

  const orders = await store.listOrders(input.userId);
  const resume = orderToResume(orders);
  let order =
    orders.find((item) => OPEN_PAYMENT_STATUSES.includes(item.payment_status)) ??
    null;
  if (resume) {
    const discarded = order && order.id !== resume.id ? order : null;
    if (discarded?.mollie_payment_link_id && links.archive) {
      try {
        await links.archive(
          discarded.mollie_payment_link_id,
          discarded.mollie_account_id ?? null
        );
      } catch (error) {
        console.error("archive payment link:", error);
      }
    }
    if (discarded) {
      await store.updateOrder(discarded.id, { payment_status: "canceled" });
    }
    const reopened = await store.updateOrder(resume.id, {
      payment_status: "awaiting_approval",
    });
    if (!reopened) {
      throw new Error("Failed to restore the priced order");
    }
    order = reopened;
  }
  if (!order) {
    const latest = orders[0] ?? null;
    if (
      latest &&
      (latest.payment_status === "paid" || latest.payment_status === "waived") &&
      !participant.reactivation_requested
    ) {
      throw new Error("This participant already has a settled payment");
    }
  }
  if (!order) {
    const quote = await store.getPlanQuote(participant.plan_id);
    order = await store.insertOrder({
      user_id: participant.user_id,
      plan_id: participant.plan_id,
      plan_label_snapshot: quote?.label ?? "Participation",
      plan_price_snapshot: quote?.price ?? 0,
      addons_total: 0,
      total_amount: quote?.price ?? 0,
      currency: quote?.currency ?? "EUR",
      mollie_account_id: quote?.mollieAccountId ?? null,
      order_intent: participant.reactivation_requested ? "reactivation" : "new",
      payment_regime: "direct",
      payment_status: "awaiting_approval",
    });
  }

  if (!order) {
    throw new Error("No open payment order");
  }

  const isReactivation = order.order_intent === "reactivation";
  if (isReactivation) {
    await store.applyReactivationProfile(input.userId);
  }

  const settlement = resolveSettlement(
    order.payment_regime,
    input.settlement
  );
  const discount = parseDiscount(input.discountPercent, input.discountScope);
  if (settlement === "external" && discount.percent > 0) {
    throw new Error("Discounts apply only when sending a Mollie payment link");
  }
  if (settlement === "mollie") {
    order = await applyDiscountIfNeeded(
      store,
      order,
      discount.percent,
      discount.scope
    );
  }

  const detail =
    settlement === "mollie" && order.payment_regime === "invoice_first"
      ? input.mollieDetail?.trim() || null
      : null;
  const total = Number(order.total_amount);
  const nextStatus =
    total <= 0
      ? "waived"
      : settlement === "external"
        ? "awaiting_invoice"
        : "awaiting_payment";
  const clearedLink =
    settlement === "external" ? await retirePaymentLink(links, order) : {};
  const moved = await store.updateOrder(order.id, {
    payment_status: nextStatus,
    settlement_channel: settlement,
    mollie_detail: detail,
    ...clearedLink,
  });
  if (!moved) {
    throw new Error("Failed to update the payment order");
  }
  order = moved;

  const name = participant.display_name || participant.email || "there";
  const variables = {
    user_name: name,
    email: participant.email ?? "",
    amount: amountLabel(order),
    invoice_email: order.invoice_email ?? participant.email ?? "",
    dashboard_url: dashboardUrl(input.baseUrl, input.userId),
  };

  const markAccepted = async (isActive: boolean) => {
    await store.updateParticipant(input.userId, {
      status: "accepted",
      reactivation_requested: isReactivation
        ? false
        : participant.reactivation_requested,
      is_active: isActive,
    });
  };
  const keptActive = isReactivation ? false : participant.is_active;

  if (nextStatus === "waived") {
    await markAccepted(true);
    return {
      order,
      activated: true,
      createdLink: false,
      email: emailFor(
        participant.email,
        isReactivation
          ? "participant-reactivated"
          : "participant-accepted",
        variables
      ),
    };
  }

  if (nextStatus === "awaiting_invoice") {
    await markAccepted(keptActive);
    return {
      order,
      activated: false,
      createdLink: false,
      email: emailFor(participant.email, "participant-approved-external", {
        user_name: name,
        email: participant.email ?? "",
        dashboard_url: dashboardUrl(input.baseUrl, input.userId),
      }),
    };
  }

  const linked = await createLinkIfNeeded(store, links, order);
  await markAccepted(keptActive);
  return {
    order: linked.order,
    activated: false,
    createdLink: linked.created,
    email: emailFor(participant.email, "participant-approved-payment", {
      ...variables,
      payment_url: linked.order.mollie_payment_link_url ?? "",
    }),
  };
};

export const enableParticipantPayment = async (
  store: PaymentStore,
  links: PaymentLinkCreator,
  input: { userId: string }
): Promise<ApprovalOutcome> => {
  const participant = await store.getParticipant(input.userId);
  const order = await store.getOpenOrder(input.userId);
  if (
    !participant ||
    !order ||
    !canEnablePayment(order.payment_status) ||
    order.settlement_channel === "external"
  ) {
    throw new Error(
      order?.settlement_channel === "external"
        ? "This payment is arranged outside Mollie"
        : "Payment cannot be enabled for this order"
    );
  }

  const linked = await createLinkIfNeeded(store, links, order);
  const updated = await store.updateOrder(
    linked.order.id,
    {
      payment_status: "awaiting_payment",
      invoice_sent_at: new Date().toISOString(),
    },
    "awaiting_invoice"
  );
  if (!updated) {
    throw new Error("Payment cannot be enabled for this order");
  }

  const name = participant.display_name || participant.email || "there";
  return {
    order: { ...updated, mollie_payment_link_url: linked.order.mollie_payment_link_url },
    activated: false,
    createdLink: linked.created,
    email: emailFor(participant.email, "participant-payment-link", {
      user_name: name,
      email: participant.email ?? "",
      amount: amountLabel(updated),
      payment_url: linked.order.mollie_payment_link_url ?? "",
    }),
  };
};

export const resendParticipantPaymentLink = async (
  store: PaymentStore,
  input: { userId: string }
): Promise<PaymentEmail> => {
  const participant = await store.getParticipant(input.userId);
  const order = await store.getOpenOrder(input.userId);
  if (
    !participant?.email ||
    !order ||
    order.payment_status !== "awaiting_payment" ||
    !order.mollie_payment_link_url
  ) {
    throw new Error("There is no payment link to resend");
  }

  return {
    to: participant.email,
    template: "participant-payment-link",
    variables: {
      user_name: participant.display_name || participant.email,
      email: participant.email,
      amount: amountLabel(order),
      payment_url: order.mollie_payment_link_url,
    },
  };
};

export const markExternalPaymentSettled = async (
  store: PaymentStore,
  links: PaymentLinkCreator,
  input: { userId: string; baseUrl: string }
): Promise<ApprovalOutcome> => {
  const participant = await store.getParticipant(input.userId);
  const order = await store.getOpenOrder(input.userId);
  if (
    !participant ||
    !order ||
    order.settlement_channel !== "external" ||
    order.payment_status !== "awaiting_invoice" ||
    order.mollie_payment_id
  ) {
    throw new Error("This payment cannot be marked as arranged outside");
  }

  const clearedLink = await retirePaymentLink(links, order);
  const updated = await store.updateOrder(
    order.id,
    {
      payment_status: "paid",
      paid_at: new Date().toISOString(),
      ...clearedLink,
    },
    "awaiting_invoice"
  );
  if (!updated) {
    throw new Error("This payment cannot be marked as arranged outside");
  }
  await store.updateParticipant(input.userId, { is_active: true });

  const name = participant.display_name || participant.email || "there";
  return {
    order: updated,
    activated: true,
    createdLink: false,
    email: emailFor(participant.email, "participant-payment-confirmed", {
      user_name: name,
      dashboard_url: dashboardUrl(input.baseUrl, input.userId),
    }),
  };
};

export const setMolliePaymentDetail = async (
  store: PaymentStore,
  links: PaymentLinkCreator,
  input: { userId: string; mollieDetail: string }
): Promise<ParticipantOrderRecord> => {
  const order = await store.getOpenOrder(input.userId);
  const detail = input.mollieDetail.trim();
  if (
    !order ||
    order.payment_regime !== "invoice_first" ||
    order.settlement_channel === "external" ||
    order.payment_status !== "awaiting_payment" ||
    order.mollie_payment_id ||
    !order.mollie_payment_link_id
  ) {
    throw new Error(
      "Invoice number can only be changed before the Mollie payment is completed"
    );
  }
  if (!links.updateDescription) {
    throw new Error("Payment link descriptions cannot be updated");
  }

  const nextDetail = detail || null;
  await links.updateDescription(
    order.mollie_payment_link_id,
    order.mollie_account_id,
    paymentLinkDescription({ ...order, mollie_detail: nextDetail })
  );
  const updated = await store.updateOrder(
    order.id,
    { mollie_detail: nextDetail },
    "awaiting_payment"
  );
  if (!updated) {
    throw new Error(
      "Invoice number can only be changed before the Mollie payment is completed"
    );
  }
  return updated;
};
