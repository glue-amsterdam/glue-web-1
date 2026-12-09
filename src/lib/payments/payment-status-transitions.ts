import type { PaymentRegime, PaymentStatus } from "@/schemas/paymentSchemas";

export const OPEN_PAYMENT_STATUSES: PaymentStatus[] = [
  "awaiting_approval",
  "awaiting_invoice",
  "awaiting_payment",
];

export const CLEARED_PAYMENT_STATUSES: PaymentStatus[] = ["paid", "waived"];

export const getNextStatusOnApprove = (
  regime: PaymentRegime,
  totalAmount: number
): PaymentStatus => {
  if (totalAmount <= 0) return "waived";
  if (regime === "invoice_first") return "awaiting_invoice";
  return "awaiting_payment";
};

export const canEnablePayment = (status: PaymentStatus): boolean =>
  status === "awaiting_invoice";

export const canMarkPaid = (status: PaymentStatus): boolean =>
  status === "awaiting_payment";

export const isOpenPaymentStatus = (status: PaymentStatus): boolean =>
  OPEN_PAYMENT_STATUSES.includes(status);
