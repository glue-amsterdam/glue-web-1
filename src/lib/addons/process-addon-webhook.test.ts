import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  AddonOrderRecord,
  AddonOrderStore,
} from "@/lib/addons/addon-order-store";
import { processAddonWebhook } from "@/lib/addons/process-addon-webhook";

const order = (
  patch: Partial<AddonOrderRecord> = {}
): AddonOrderRecord => ({
  id: "33333333-3333-4333-8333-333333333333",
  user_id: "user-1",
  currency: "EUR",
  total_amount: 30,
  status: "awaiting_payment",
  mollie_account_id: null,
  mollie_payment_link_id: "pl_addon",
  mollie_payment_link_url: "https://pay.example/addon",
  mollie_payment_id: null,
  paid_at: null,
  canceled_at: null,
  ...patch,
});

const memoryStore = (initial: AddonOrderRecord) => {
  let current = initial;
  const store = {
    getOrder: async (orderId: string) =>
      current.id === orderId ? current : null,
    getOrderByPaymentLinkId: async (paymentLinkId: string) =>
      current.mollie_payment_link_id === paymentLinkId ? current : null,
    listLines: async () => [
      { label: "Instagram post", price: 15, quantity: 2 },
    ],
    updateOrder: async (
      _orderId: string,
      patch: Partial<AddonOrderRecord>,
      expectedStatus?: AddonOrderRecord["status"]
    ) => {
      if (expectedStatus && current.status !== expectedStatus) return null;
      current = { ...current, ...patch };
      return current;
    },
    getBuyer: async () => ({
      email: "ada@example.com",
      displayName: "Ada",
    }),
    snapshot: () => current,
  };
  return store;
};

const paidMollie = {
  getPayment: async () => ({
    id: "tr_addon",
    status: "paid",
    paymentLinkId: "pl_addon",
  }),
};

describe("processAddonWebhook", () => {
  it("marks the order paid and notifies the participant and moderators once", async () => {
    const memory = memoryStore(order());
    const input = {
      paymentId: "tr_addon",
      baseUrl: "https://glue.example",
      adminEmails: ["admin@glue.example"],
    };
    const first = await processAddonWebhook(
      memory as unknown as AddonOrderStore,
      paidMollie,
      input
    );
    const second = await processAddonWebhook(
      memory as unknown as AddonOrderStore,
      paidMollie,
      input
    );

    assert.equal(first.userId, "user-1");
    assert.equal(first.participantEmail?.template, "addon-payment-confirmed");
    assert.equal(first.modNotice?.lines[0]?.quantity, 2);
    assert.equal(first.modNotice?.totalLabel, "EUR 30.00");
    assert.equal(
      first.modNotice?.reviewUrl,
      "https://glue.example/dashboard/users-admin?user=user-1"
    );
    assert.equal(second.userId, null);
    assert.equal(second.participantEmail, null);
    assert.equal(second.modNotice, null);
    assert.equal(memory.snapshot().status, "paid");
    assert.equal(memory.snapshot().mollie_payment_id, "tr_addon");
  });

  it("alerts admins when a canceled order is paid", async () => {
    const memory = memoryStore(order({ status: "canceled" }));
    const result = await processAddonWebhook(
      memory as unknown as AddonOrderStore,
      paidMollie,
      {
        paymentId: "tr_addon",
        baseUrl: "https://glue.example",
        adminEmails: ["admin@glue.example"],
      }
    );

    assert.equal(result.refundAlert?.template, "participant-payment-needs-refund");
    assert.equal(result.modNotice, null);
    assert.equal(memory.snapshot().status, "canceled");
  });

  it("ignores an unpaid payment", async () => {
    const memory = memoryStore(order());
    const result = await processAddonWebhook(
      memory as unknown as AddonOrderStore,
      {
        getPayment: async () => ({
          id: "tr_open",
          status: "open",
          paymentLinkId: "pl_addon",
        }),
      },
      {
        paymentId: "tr_open",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );
    assert.equal(result.handled, true);
    assert.equal(result.modNotice, null);
    assert.equal(memory.snapshot().status, "awaiting_payment");
  });
});
