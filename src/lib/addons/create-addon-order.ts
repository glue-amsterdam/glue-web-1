import type { AddonOrderStore } from "@/lib/addons/addon-order-store";
import {
  validateAddonLines,
  type AddonLineInput,
} from "@/lib/addons/validate-addon-lines";
import { computeOrderTotal } from "@/lib/payments/compute-order-total";
import type { CreatedPaymentLink, OrderAddonLine } from "@/lib/payments/payment-records";

export type CreateAddonOrderResult =
  | { ok: true; orderId: string; paymentUrl: string }
  | { ok: false; error: string };

export const createAddonOrder = async (
  store: AddonOrderStore,
  createLink: (input: {
    orderId: string;
    userId: string;
    currency: string;
    totalCents: number;
    lines: OrderAddonLine[];
    mollieAccountId: string | null;
  }) => Promise<CreatedPaymentLink>,
  input: {
    userId: string;
    lines: AddonLineInput[];
    ownedByAddonId?: Record<string, number>;
    mollieAccountId?: string | null;
    allowedAddonIds: readonly string[];
  }
): Promise<CreateAddonOrderResult> => {
  const eligibility = await store.getPurchaseEligibility(input.userId);
  if (eligibility.access !== "full") {
    return {
      ok: false,
      error: "Add-ons are available once your participation is active.",
    };
  }

  const catalog = await store.listCatalog(input.lines.map((line) => line.id));
  const allowedAddonIds = new Set(input.allowedAddonIds);
  const validated = validateAddonLines(
    catalog.filter((item) => allowedAddonIds.has(item.id)),
    input.lines,
    { ownedByAddonId: input.ownedByAddonId }
  );
  if (!validated.ok) return validated;

  const totals = computeOrderTotal({
    planPrice: 0,
    addons: validated.lines.map((line) => ({
      price: line.price,
      quantity: line.quantity,
    })),
  });
  if (totals.totalCents <= 0) {
    return { ok: false, error: "Add-on total must be greater than zero" };
  }

  const mollieAccountId = input.mollieAccountId ?? null;
  const order = await store.insertOrder({
    userId: input.userId,
    currency: validated.currency,
    totalAmount: totals.totalAmount,
    mollieAccountId,
  });

  try {
    await store.insertLines(order.id, validated.lines);
    const link = await createLink({
      orderId: order.id,
      userId: input.userId,
      currency: validated.currency,
      totalCents: totals.totalCents,
      lines: validated.lines.map((line) => ({
        label: line.label,
        price: line.price,
        quantity: line.quantity,
      })),
      mollieAccountId,
    });
    await store.attachPaymentLink(order.id, link);
    return { ok: true, orderId: order.id, paymentUrl: link.url };
  } catch (error) {
    await store.deleteOrder(order.id);
    throw error;
  }
};
