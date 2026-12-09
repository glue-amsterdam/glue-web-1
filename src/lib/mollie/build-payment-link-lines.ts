import { formatMollieAmount } from "@/lib/payments/compute-order-total";
import type {
  OrderAddonLine,
  ParticipantOrderRecord,
} from "@/lib/payments/payment-records";
import {
  PaymentLineType,
  type PaymentLineItem,
} from "mollie-api-typescript/models";

const amountValue = (cents: number, currency: string) => ({
  currency,
  value: formatMollieAmount(cents),
});

const toCents = (value: number): number => Math.round(value * 100);

const lineItem = ({
  description,
  quantity,
  unitCents,
  currency,
}: {
  description: string;
  quantity: number;
  unitCents: number;
  currency: string;
}): PaymentLineItem => {
  const safeQuantity = Math.max(1, quantity);
  const totalCents = unitCents * safeQuantity;
  return {
    type: PaymentLineType.Digital,
    description: description.slice(0, 255),
    quantity: safeQuantity,
    unitPrice: amountValue(unitCents, currency),
    totalAmount: amountValue(totalCents, currency),
  };
};

export const buildAddonPaymentLinkLines = (
  currency: string,
  addons: OrderAddonLine[]
): PaymentLineItem[] =>
  addons.map((addon) =>
    lineItem({
      description: addon.label || "Add-on",
      quantity: addon.quantity,
      unitCents: toCents(addon.price),
      currency,
    })
  );

export const buildPaymentLinkLines = (
  order: ParticipantOrderRecord,
  addons: OrderAddonLine[]
): PaymentLineItem[] => [
  lineItem({
    description: order.plan_label_snapshot || "Participation",
    quantity: 1,
    unitCents: toCents(order.plan_price_snapshot),
    currency: order.currency,
  }),
  ...buildAddonPaymentLinkLines(order.currency, addons),
];
