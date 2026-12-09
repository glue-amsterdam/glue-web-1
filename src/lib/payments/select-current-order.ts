import {
  CLEARED_PAYMENT_STATUSES,
  OPEN_PAYMENT_STATUSES,
} from "@/lib/payments/payment-status-transitions";

const OPEN_STATUSES = new Set<string>(OPEN_PAYMENT_STATUSES);
const CLEARED_STATUSES = new Set<string>(CLEARED_PAYMENT_STATUSES);

export const selectCurrentOrder = <T extends { payment_status: string }>(
  ordersNewestFirst: T[]
): T | null => {
  const open = ordersNewestFirst.find((order) =>
    OPEN_STATUSES.has(order.payment_status)
  );
  if (open) return open;

  const cleared = ordersNewestFirst.find((order) =>
    CLEARED_STATUSES.has(order.payment_status)
  );
  if (cleared) return cleared;

  return ordersNewestFirst[0] ?? null;
};
