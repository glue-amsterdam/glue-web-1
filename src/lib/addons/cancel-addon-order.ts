import type { AddonOrderStore } from "@/lib/addons/addon-order-store";

export type CancelAddonOrderResult =
  | { ok: true }
  | { ok: false; error: string };

export const cancelAddonOrder = async (
  store: AddonOrderStore,
  archiveLink: (paymentLinkId: string, accountId: string | null) => Promise<void>,
  input: { orderId: string; actorUserId: string | null }
): Promise<CancelAddonOrderResult> => {
  const order = await store.getOrder(input.orderId);
  if (!order) return { ok: false, error: "Order not found" };
  if (input.actorUserId && order.user_id !== input.actorUserId) {
    return { ok: false, error: "Forbidden" };
  }
  if (order.status !== "awaiting_payment") {
    return { ok: false, error: "Only unpaid orders can be canceled" };
  }

  if (order.mollie_payment_link_id) {
    try {
      await archiveLink(
        order.mollie_payment_link_id,
        order.mollie_account_id ?? null
      );
    } catch (error) {
      console.error("archive addon payment link:", error);
    }
  }

  const updated = await store.updateOrder(
    order.id,
    {
      status: "canceled",
      canceled_at: new Date().toISOString(),
    },
    "awaiting_payment"
  );
  if (!updated) return { ok: false, error: "Order could not be canceled" };
  return { ok: true };
};
