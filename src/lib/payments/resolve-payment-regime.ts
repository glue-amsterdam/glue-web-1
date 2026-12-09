import type { PaymentRegime } from "@/schemas/paymentSchemas";

export const resolvePaymentRegime = (
  requiresPoOrVendor: boolean
): PaymentRegime => (requiresPoOrVendor ? "invoice_first" : "direct");
