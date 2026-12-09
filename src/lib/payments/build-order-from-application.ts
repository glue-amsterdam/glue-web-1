import type { ParticipationIntent } from "@/schemas/participationSchemas";
import type {
  BillingDetails,
  OrderIntent,
  PaymentRegime,
} from "@/schemas/paymentSchemas";
import { validateAddonLines } from "@/lib/addons/validate-addon-lines";
import { computeOrderTotal } from "@/lib/payments/compute-order-total";
import { getOrderIntent } from "@/lib/payments/get-order-intent";
import { resolvePaymentRegime } from "@/lib/payments/resolve-payment-regime";

export type CatalogAddon = {
  id: string;
  label: string;
  price: number;
  is_enabled: boolean;
  currency?: string;
  max_quantity?: number | null;
};

export type ApplicationOrderInput = {
  addons: { id: string; quantity: number }[];
  requiresPoOrVendor: boolean;
  billingDetails?: BillingDetails | null;
};

export type BuiltOrderLine = {
  addonId: string;
  labelSnapshot: string;
  priceSnapshot: number;
  quantity: number;
};

export type BuiltApplicationOrder = {
  orderIntent: OrderIntent;
  paymentRegime: PaymentRegime;
  planLabel: string;
  planPrice: number;
  currency: string;
  addonsTotal: number;
  totalAmount: number;
  totalCents: number;
  lines: BuiltOrderLine[];
  billingDetails: BillingDetails | null;
};

export type BuildOrderResult =
  | { ok: true; order: BuiltApplicationOrder }
  | { ok: false; error: string };

export const INVOICE_NOT_ALLOWED_ERROR =
  "Invoice payment is not available for this package";

export const buildOrderFromApplication = (
  plan: {
    label: string;
    price: number;
    currency: string;
    allowsInvoice?: boolean;
    allowedAddonIds?: readonly string[];
  },
  catalog: CatalogAddon[],
  input: ApplicationOrderInput,
  intent: ParticipationIntent
): BuildOrderResult => {
  const orderIntent = getOrderIntent(intent);
  if (!orderIntent) {
    return { ok: false, error: "upgrade_does_not_create_order" };
  }

  if (input.requiresPoOrVendor && plan.allowsInvoice === false) {
    return { ok: false, error: INVOICE_NOT_ALLOWED_ERROR };
  }

  const allowedAddonIds = plan.allowedAddonIds;
  const scopedCatalog =
    allowedAddonIds == null
      ? catalog
      : catalog.filter((addon) => allowedAddonIds.includes(addon.id));

  const validated = validateAddonLines(
    scopedCatalog.map((addon) => ({
      id: addon.id,
      label: addon.label,
      price: addon.price,
      currency: addon.currency || plan.currency || "EUR",
      is_enabled: addon.is_enabled,
      max_quantity: addon.max_quantity ?? null,
    })),
    input.addons,
    { allowEmpty: true }
  );
  if (!validated.ok) return validated;

  const lines: BuiltOrderLine[] = validated.lines.map((line) => ({
    addonId: line.addonId,
    labelSnapshot: line.label,
    priceSnapshot: line.price,
    quantity: line.quantity,
  }));

  const paymentRegime = resolvePaymentRegime(input.requiresPoOrVendor);
  if (paymentRegime === "invoice_first" && !input.billingDetails) {
    return { ok: false, error: "billing_required" };
  }

  const totals = computeOrderTotal({
    planPrice: plan.price,
    addons: lines.map((line) => ({
      price: line.priceSnapshot,
      quantity: line.quantity,
    })),
  });

  return {
    ok: true,
    order: {
      orderIntent,
      paymentRegime,
      planLabel: plan.label,
      planPrice: plan.price,
      currency: plan.currency || "EUR",
      addonsTotal: totals.addonsTotal,
      totalAmount: totals.totalAmount,
      totalCents: totals.totalCents,
      lines,
      billingDetails:
        paymentRegime === "invoice_first" ? (input.billingDetails ?? null) : null,
    },
  };
};
