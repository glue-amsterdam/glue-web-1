export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  awaiting_approval: "awaiting approval",
  awaiting_invoice: "awaiting invoice",
  awaiting_payment: "awaiting payment",
  paid: "paid",
  waived: "waived",
};

export const PAYMENT_REGIME_LABELS: Record<string, string> = {
  direct: "Payment link after approval",
  invoice_first: "Invoice first",
};

export const ADDON_SOURCE_LABELS: Record<string, string> = {
  application: "application",
  addon_order: "shop",
};

export const paymentStatusLabel = (status: string): string =>
  PAYMENT_STATUS_LABELS[status] ?? status;

export const paymentRegimeLabel = (regime: string): string =>
  PAYMENT_REGIME_LABELS[regime] ?? regime;

export const addonSourceLabel = (source: string): string =>
  ADDON_SOURCE_LABELS[source] ?? source;
