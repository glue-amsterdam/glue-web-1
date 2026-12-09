import { selectCurrentOrder } from "@/lib/payments/select-current-order";

export type AdminPaymentSignal = {
  paymentStatus: string;
  paymentRegime: string;
  planLabel: string;
  totalAmount: number;
  currency: string;
};

export type AdminAddonSignal = {
  pendingCount: number;
  paidCount: number;
};

export type AdminOrderSignalRow = {
  user_id: string;
  payment_status: string;
  payment_regime: string;
  plan_label_snapshot: string;
  total_amount: number | string;
  currency: string;
  created_at: string;
};

export type AdminAddonSignalRow = {
  user_id: string;
  status: string;
};

export type AdminPaymentSignals = {
  paymentByUserId: Map<string, AdminPaymentSignal>;
  addonsByUserId: Map<string, AdminAddonSignal>;
};

const asAmount = (value: number | string): number => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};

export const summarizeAdminPaymentSignals = (
  orders: AdminOrderSignalRow[],
  addonRows: AdminAddonSignalRow[]
): AdminPaymentSignals => {
  const ordersByUserId = new Map<string, AdminOrderSignalRow[]>();

  for (const order of orders) {
    if (!order.user_id || order.payment_status === "canceled") continue;
    const list = ordersByUserId.get(order.user_id) ?? [];
    list.push(order);
    ordersByUserId.set(order.user_id, list);
  }

  const paymentByUserId = new Map<string, AdminPaymentSignal>();
  for (const [userId, list] of ordersByUserId) {
    const newestFirst = [...list].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    );
    const current = selectCurrentOrder(newestFirst);
    if (!current) continue;
    paymentByUserId.set(userId, {
      paymentStatus: current.payment_status,
      paymentRegime: current.payment_regime,
      planLabel: current.plan_label_snapshot,
      totalAmount: asAmount(current.total_amount),
      currency: current.currency || "EUR",
    });
  }

  const addonsByUserId = new Map<string, AdminAddonSignal>();
  for (const row of addonRows) {
    if (!row.user_id) continue;
    if (row.status !== "pending" && row.status !== "paid") continue;
    const current = addonsByUserId.get(row.user_id) ?? {
      pendingCount: 0,
      paidCount: 0,
    };
    if (row.status === "pending") current.pendingCount += 1;
    if (row.status === "paid") current.paidCount += 1;
    addonsByUserId.set(row.user_id, current);
  }

  return { paymentByUserId, addonsByUserId };
};
