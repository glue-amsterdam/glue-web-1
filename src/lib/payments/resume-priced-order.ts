import type { ParticipantOrderRecord } from "@/lib/payments/payment-records";
import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";

const isOpen = (order: ParticipantOrderRecord) =>
  OPEN_PAYMENT_STATUSES.includes(order.payment_status);

const sameChoice = (
  left: ParticipantOrderRecord,
  right: ParticipantOrderRecord
) =>
  left.plan_id === right.plan_id && left.order_intent === right.order_intent;

export const orderToResume = (
  ordersNewestFirst: ParticipantOrderRecord[]
): ParticipantOrderRecord | null => {
  const open = ordersNewestFirst.find(isOpen) ?? null;
  const canceledWithAddons =
    ordersNewestFirst.find(
      (order) => order.payment_status === "canceled" && order.addons_total > 0
    ) ?? null;

  if (
    open &&
    canceledWithAddons &&
    open.addons_total === 0 &&
    sameChoice(open, canceledWithAddons)
  ) {
    return canceledWithAddons;
  }

  if (open) return null;

  const latest = ordersNewestFirst[0];
  if (!latest || latest.payment_status !== "canceled") return null;
  if (
    latest.addons_total === 0 &&
    canceledWithAddons &&
    sameChoice(latest, canceledWithAddons)
  ) {
    return canceledWithAddons;
  }
  return latest;
};
