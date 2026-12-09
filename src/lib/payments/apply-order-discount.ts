import { computeOrderTotal } from "@/lib/payments/compute-order-total";

export const DISCOUNT_SCOPES = ["none", "plan", "addons", "both"] as const;

export type DiscountScope = (typeof DISCOUNT_SCOPES)[number];

export type DiscountAddonInput = {
  id?: string;
  price: number;
  listPrice?: number | null;
  quantity: number;
};

export type DiscountedAddonLine = {
  id: string;
  listPrice: number;
  price: number;
  quantity: number;
};

export type DiscountedOrder = {
  planListPrice: number;
  planPrice: number;
  addons: DiscountedAddonLine[];
  addonsListTotal: number;
  addonsTotal: number;
  totalAmount: number;
};

const toCents = (value: number): number => Math.round(value * 100);

const discountCents = (cents: number, percent: number): number =>
  Math.round((cents * (100 - percent)) / 100);

const isDiscountScope = (value: string): value is DiscountScope =>
  (DISCOUNT_SCOPES as readonly string[]).includes(value);

export const parseDiscount = (
  percent: number | undefined,
  scope: string | undefined
): { percent: number; scope: DiscountScope } => {
  const value = percent ?? 0;
  const chosen = scope ?? "none";
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error("Discount percent must be between 0 and 100");
  }
  if (!isDiscountScope(chosen)) {
    throw new Error("Choose where the discount applies");
  }
  if (value > 0 && chosen === "none") {
    throw new Error("Choose where the discount applies");
  }
  if (value === 0) return { percent: 0, scope: "none" };
  return { percent: value, scope: chosen };
};

export const applyOrderDiscount = ({
  planPrice,
  planListPrice,
  addons,
  percent,
  scope,
}: {
  planPrice: number;
  planListPrice: number | null;
  addons: DiscountAddonInput[];
  percent: number;
  scope: DiscountScope;
}): DiscountedOrder => {
  const listPlan = planListPrice ?? planPrice;
  const listLines = addons.map((addon, index) => ({
    id: addon.id ?? `line-${index}`,
    quantity: Math.max(1, addon.quantity),
    listPrice: addon.listPrice ?? addon.price,
  }));
  const discountsPlan = percent > 0 && (scope === "plan" || scope === "both");
  const discountsAddons =
    percent > 0 && (scope === "addons" || scope === "both");

  const chargedPlanCents = discountsPlan
    ? discountCents(toCents(listPlan), percent)
    : toCents(listPlan);
  const chargedLines = listLines.map((line) => {
    const listCents = toCents(line.listPrice);
    const unitCents = discountsAddons
      ? discountCents(listCents, percent)
      : listCents;
    return {
      id: line.id,
      quantity: line.quantity,
      listPrice: listCents / 100,
      price: unitCents / 100,
    };
  });

  const charged = computeOrderTotal({
    planPrice: chargedPlanCents / 100,
    addons: chargedLines.map((line) => ({
      price: line.price,
      quantity: line.quantity,
    })),
  });
  const listed = computeOrderTotal({
    planPrice: listPlan,
    addons: listLines.map((line) => ({
      price: line.listPrice,
      quantity: line.quantity,
    })),
  });

  return {
    planListPrice: toCents(listPlan) / 100,
    planPrice: chargedPlanCents / 100,
    addons: chargedLines,
    addonsListTotal: listed.addonsTotal,
    addonsTotal: charged.addonsTotal,
    totalAmount: charged.totalAmount,
  };
};
