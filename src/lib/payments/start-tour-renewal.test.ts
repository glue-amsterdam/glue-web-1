import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  ParticipantOrderRecord,
  PaymentParticipantRecord,
  PaymentStore,
} from "@/lib/payments/payment-records";
import { startTourRenewal } from "@/lib/payments/start-tour-renewal";

const participant = (
  patch: Partial<PaymentParticipantRecord> = {}
): PaymentParticipantRecord => ({
  user_id: "user-1",
  status: "accepted",
  is_active: true,
  email: "ada@example.com",
  display_name: "Ada",
  plan_id: "plan-1",
  reactivation_requested: false,
  reactivation_notes: null,
  ...patch,
});

const order = (
  patch: Partial<ParticipantOrderRecord> = {}
): ParticipantOrderRecord => ({
  id: "order-1",
  user_id: "user-1",
  plan_id: "plan-1",
  plan_label_snapshot: "Studio",
  plan_price_snapshot: 80,
  addons_total: 0,
  total_amount: 80,
  currency: "EUR",
  order_intent: "new",
  payment_regime: "direct",
  payment_status: "paid",
  mollie_payment_link_id: null,
  mollie_payment_link_url: null,
  mollie_payment_id: null,
  mollie_account_id: null,
  invoice_email: null,
  ...patch,
});

const storeFor = (
  current: PaymentParticipantRecord,
  orders: ParticipantOrderRecord[],
  price = 80
) => {
  let currentOrders = [...orders];
  let createdAddons: unknown = "unset";
  const store = {
    getParticipant: async () => current,
    listOrders: async () => currentOrders,
    getPlanQuote: async () => ({
      label: "Studio",
      price,
      currency: "EUR",
      mollieAccountId: "amsterdam",
    }),
    insertOrder: async (input) => {
      const created = order({
        ...input,
        id: "renewal-1",
        mollie_payment_link_id: null,
        mollie_payment_link_url: null,
        mollie_payment_id: null,
        invoice_email: null,
      });
      currentOrders = [created, ...currentOrders];
      return created;
    },
    updateOrder: async (_orderId, patch) => {
      const currentOrder = currentOrders[0];
      if (!currentOrder) return null;
      currentOrders[0] = { ...currentOrder, ...patch };
      return currentOrders[0];
    },
  } as PaymentStore;

  const links = {
    create: async (_order: ParticipantOrderRecord, addons: unknown) => {
      createdAddons = addons;
      return { id: "pl_renew", url: "https://pay.example/renew" };
    },
  };

  return {
    store,
    links,
    createdAddons: () => createdAddons,
    orders: () => currentOrders,
  };
};

describe("startTourRenewal", () => {
  it("rejects an inactive participant", async () => {
    const memory = storeFor(participant({ is_active: false }), []);
    const result = await startTourRenewal(memory.store, memory.links, {
      userId: "user-1",
    });
    assert.equal(result.ok, false);
  });

  it("rejects a participant who already has a current payment", async () => {
    const memory = storeFor(participant(), [order()]);
    const result = await startTourRenewal(memory.store, memory.links, {
      userId: "user-1",
    });
    assert.equal(result.ok, false);
  });

  it("creates a renewal order with no add-ons", async () => {
    const memory = storeFor(participant(), []);
    const result = await startTourRenewal(memory.store, memory.links, {
      userId: "user-1",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.order.order_intent, "renewal");
    assert.equal(result.order.payment_status, "awaiting_payment");
    assert.equal(result.order.addons_total, 0);
    assert.equal(result.paymentUrl, "https://pay.example/renew");
    assert.deepEqual(memory.createdAddons(), []);
  });

  it("waives a zero-price renewal without a payment link", async () => {
    const memory = storeFor(participant(), [], 0);
    const result = await startTourRenewal(memory.store, memory.links, {
      userId: "user-1",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.order.payment_status, "waived");
    assert.equal(result.paymentUrl, null);
    assert.equal(memory.createdAddons(), "unset");
  });
});
