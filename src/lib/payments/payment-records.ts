import type { DiscountScope } from "@/lib/payments/apply-order-discount";
import type {
  OrderIntent,
  PaymentRegime,
  PaymentStatus,
} from "@/schemas/paymentSchemas";

export type SettlementChannel = "mollie" | "external";

export type ParticipantOrderRecord = {
  id: string;
  user_id: string;
  plan_id: string | null;
  plan_label_snapshot: string;
  plan_price_snapshot: number;
  addons_total: number;
  total_amount: number;
  currency: string;
  order_intent: OrderIntent;
  payment_regime: PaymentRegime;
  payment_status: PaymentStatus;
  mollie_account_id: string | null;
  mollie_payment_link_id: string | null;
  mollie_payment_link_url: string | null;
  mollie_payment_id: string | null;
  invoice_email: string | null;
  paid_at?: string | null;
  invoice_sent_at?: string | null;
  payment_link_sent_at?: string | null;
  discount_percent?: number;
  discount_scope?: DiscountScope;
  plan_list_price?: number | null;
  addons_list_total?: number | null;
  mollie_detail?: string | null;
  settlement_channel?: SettlementChannel;
  archived_at?: string | null;
};

export type PaymentParticipantRecord = {
  user_id: string;
  status: string;
  is_active: boolean;
  email: string | null;
  display_name: string | null;
  plan_id: string | null;
  reactivation_requested: boolean;
  reactivation_notes: Record<string, unknown> | null;
};

export type PaymentEmail = {
  to: string;
  template: string;
  variables: Record<string, string>;
};

export type CreatedPaymentLink = {
  id: string;
  url: string;
};

export type OrderAddonLine = {
  id?: string;
  label: string;
  price: number;
  quantity: number;
  listPrice?: number | null;
};

export type PaymentStore = {
  getParticipant: (userId: string) => Promise<PaymentParticipantRecord | null>;
  updateParticipant: (
    userId: string,
    patch: Partial<PaymentParticipantRecord>
  ) => Promise<void>;
  getOpenOrder: (userId: string) => Promise<ParticipantOrderRecord | null>;
  getLatestOrder: (userId: string) => Promise<ParticipantOrderRecord | null>;
  listOrders: (userId: string) => Promise<ParticipantOrderRecord[]>;
  getOrder: (orderId: string) => Promise<ParticipantOrderRecord | null>;
  listOrderAddons: (orderId: string) => Promise<OrderAddonLine[]>;
  updateAddonPrices: (
    orderId: string,
    lines: Array<{ id: string; price: number; listPrice: number }>
  ) => Promise<void>;
  getOrderByPaymentLinkId: (
    paymentLinkId: string
  ) => Promise<ParticipantOrderRecord | null>;
  getOrderByMolliePaymentId: (
    paymentId: string
  ) => Promise<ParticipantOrderRecord | null>;
  insertOrder: (
    order: Omit<
      ParticipantOrderRecord,
      | "id"
      | "mollie_payment_link_id"
      | "mollie_payment_link_url"
      | "mollie_payment_id"
      | "invoice_email"
    > & { invoice_email?: string | null }
  ) => Promise<ParticipantOrderRecord>;
  updateOrder: (
    orderId: string,
    patch: Partial<ParticipantOrderRecord>,
    expectedStatus?: PaymentStatus
  ) => Promise<ParticipantOrderRecord | null>;
  applyReactivationProfile: (userId: string) => Promise<void>;
  cancelOpenOrders: (userIds: string[]) => Promise<string[]>;
  getPlanQuote: (
    planId: string | null
  ) => Promise<{
    label: string;
    price: number;
    currency: string;
    mollieAccountId: string | null;
  } | null>;
};

export type PaymentLinkCreator = {
  create: (
    order: ParticipantOrderRecord,
    addons: OrderAddonLine[]
  ) => Promise<CreatedPaymentLink>;
  archive?: (
    paymentLinkId: string,
    accountId: string | null
  ) => Promise<void>;
  updateDescription?: (
    paymentLinkId: string,
    accountId: string | null,
    description: string
  ) => Promise<void>;
};

export const amountLabel = (order: ParticipantOrderRecord): string =>
  `${order.currency} ${Number(order.total_amount).toFixed(2)}`;
