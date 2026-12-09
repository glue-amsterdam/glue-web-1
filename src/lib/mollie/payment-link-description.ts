const MAX_DESCRIPTION_LENGTH = 255;

export const paymentLinkDescription = (order: {
  id: string;
  plan_label_snapshot: string;
  mollie_detail?: string | null;
}): string => {
  const base = `GLUE ${order.plan_label_snapshot} order ${order.id}`;
  const detail = order.mollie_detail?.trim();
  if (!detail) return base.slice(0, MAX_DESCRIPTION_LENGTH);

  const suffix = ` — ${base}`;
  const room = MAX_DESCRIPTION_LENGTH - suffix.length;
  if (room <= 0) return base.slice(0, MAX_DESCRIPTION_LENGTH);
  return `${detail.slice(0, room)}${suffix}`;
};
