const toCents = (value: number): number => Math.round(value * 100);

export type OrderAddonPrice = {
  price: number;
  quantity?: number;
};

export type OrderTotal = {
  planCents: number;
  addonsTotalCents: number;
  totalCents: number;
  addonsTotal: number;
  totalAmount: number;
};

export const computeOrderTotal = ({
  planPrice,
  addons,
}: {
  planPrice: number;
  addons: OrderAddonPrice[];
}): OrderTotal => {
  const planCents = toCents(planPrice);
  const addonsTotalCents = addons.reduce(
    (sum, addon) => sum + toCents(addon.price) * (addon.quantity ?? 1),
    0
  );
  const totalCents = planCents + addonsTotalCents;

  return {
    planCents,
    addonsTotalCents,
    totalCents,
    addonsTotal: addonsTotalCents / 100,
    totalAmount: totalCents / 100,
  };
};

export const formatMollieAmount = (cents: number): string =>
  (cents / 100).toFixed(2);

export const formatOrderAmount = (amount: number, currency: string): string =>
  `${currency} ${amount.toFixed(2)}`;
