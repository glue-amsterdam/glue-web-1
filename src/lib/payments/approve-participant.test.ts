import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  approveParticipant,
  enableParticipantPayment,
  markExternalPaymentSettled,
  setMolliePaymentDetail,
} from "@/lib/payments/approve-participant";
import { inactiveUserIdsAfterCarryover } from "@/lib/payments/cancel-open-orders";
import { processMollieWebhook } from "@/lib/payments/process-mollie-webhook";
import type {
  OrderAddonLine,
  ParticipantOrderRecord,
  PaymentParticipantRecord,
  PaymentStore,
} from "@/lib/payments/payment-records";

const participant = (
  patch: Partial<PaymentParticipantRecord> = {}
): PaymentParticipantRecord => ({
  user_id: "user-1",
  status: "pending",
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
  plan_price_snapshot: 100,
  addons_total: 0,
  total_amount: 100,
  currency: "EUR",
  order_intent: "new",
  payment_regime: "direct",
  payment_status: "awaiting_approval",
  mollie_payment_link_id: null,
  mollie_payment_link_url: null,
  mollie_payment_id: null,
  mollie_account_id: null,
  invoice_email: null,
  ...patch,
});

const memoryStore = (
  initialParticipant: PaymentParticipantRecord,
  initialOrder: ParticipantOrderRecord | null,
  options: {
    addons?: OrderAddonLine[];
    failLinkCreate?: boolean;
    failArchive?: boolean;
  } = {}
) => {
  let currentParticipant = initialParticipant;
  let currentOrder = initialOrder;
  let profileApplied = false;
  const canceled: string[] = [];
  let linksCreated = 0;
  let lastCreateAddons: unknown = undefined;
  let lastDescription: string | null = null;
  let lastLinkedOrder: ParticipantOrderRecord | null = null;
  const archivedLinks: string[] = [];
  let addons: OrderAddonLine[] = [...(options.addons ?? [])];

  const store: PaymentStore = {
    getParticipant: async () => currentParticipant,
    updateParticipant: async (_userId, patch) => {
      currentParticipant = { ...currentParticipant, ...patch };
    },
    getOrder: async (orderId) =>
      currentOrder?.id === orderId ? currentOrder : null,
    listOrderAddons: async () => addons,
    updateAddonPrices: async (_orderId, lines) => {
      addons = addons.map((addon) => {
        const next = lines.find((line) => line.id === addon.id);
        if (!next) return addon;
        return { ...addon, price: next.price, listPrice: next.listPrice };
      });
    },
    getLatestOrder: async () => currentOrder,
    listOrders: async () => (currentOrder ? [currentOrder] : []),
    getOpenOrder: async () =>
      currentOrder &&
      ["awaiting_approval", "awaiting_invoice", "awaiting_payment"].includes(
        currentOrder.payment_status
      )
        ? currentOrder
        : null,
    getOrderByPaymentLinkId: async (paymentLinkId) =>
      currentOrder?.mollie_payment_link_id === paymentLinkId
        ? currentOrder
        : null,
    getOrderByMolliePaymentId: async (paymentId) =>
      currentOrder?.mollie_payment_id === paymentId ? currentOrder : null,
    insertOrder: async (input) => {
      currentOrder = order({
        ...input,
        id: "order-created",
        mollie_payment_link_id: null,
        mollie_payment_link_url: null,
        mollie_payment_id: null,
        invoice_email: input.invoice_email ?? null,
      });
      return currentOrder;
    },
    updateOrder: async (_orderId, patch, expectedStatus) => {
      if (!currentOrder) return null;
      if (expectedStatus && currentOrder.payment_status !== expectedStatus) {
        return null;
      }
      currentOrder = { ...currentOrder, ...patch };
      return currentOrder;
    },
    applyReactivationProfile: async () => {
      profileApplied = true;
    },
    cancelOpenOrders: async (userIds) => {
      canceled.push(...userIds);
      if (currentOrder && userIds.includes(currentOrder.user_id)) {
        if (
          ["awaiting_approval", "awaiting_invoice", "awaiting_payment"].includes(
            currentOrder.payment_status
          )
        ) {
          currentOrder = { ...currentOrder, payment_status: "canceled" };
        }
      }
      return userIds;
    },
    getPlanQuote: async () => ({
      label: "Studio",
      price: 100,
      currency: "EUR",
      mollieAccountId: null,
    }),
  };

  return {
    store,
    links: {
      create: async (
        linkedOrder: ParticipantOrderRecord,
        createdAddons: OrderAddonLine[]
      ) => {
        if (options.failLinkCreate) {
          throw new Error("Mollie link failed");
        }
        linksCreated += 1;
        lastLinkedOrder = linkedOrder;
        lastCreateAddons = createdAddons;
        return { id: `pl_${linksCreated}`, url: `https://pay.example/${linksCreated}` };
      },
      updateDescription: async (_paymentLinkId, _accountId, description) => {
        lastDescription = description;
      },
      archive: async (paymentLinkId) => {
        if (options.failArchive) {
          throw new Error("Payment link already archived");
        }
        archivedLinks.push(paymentLinkId);
      },
    },
    snapshot: () => ({
      participant: currentParticipant,
      order: currentOrder,
      profileApplied,
      canceled,
      linksCreated,
      archivedLinks,
      lastCreateAddons,
      lastDescription,
      lastLinkedOrder,
      addons,
    }),
  };
};

describe("approveParticipant", () => {
  it("creates a payment link for a direct order and does not send the invoice email", async () => {
    const memory = memoryStore(participant(), order());
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example/",
    });

    assert.equal(result.createdLink, true);
    assert.equal(result.order.payment_status, "awaiting_payment");
    assert.equal(result.email?.template, "participant-approved-payment");
    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().participant.status, "accepted");
    assert.deepEqual(memory.snapshot().lastCreateAddons, []);
  });

  it("leaves the participant pending when the payment link cannot be created", async () => {
    const memory = memoryStore(participant(), order(), {
      failLinkCreate: true,
    });

    await assert.rejects(
      () =>
        approveParticipant(memory.store, memory.links, {
          userId: "user-1",
          baseUrl: "https://glue.example/",
        }),
      /Mollie link failed/
    );

    assert.equal(memory.snapshot().participant.status, "pending");
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_payment");
    assert.equal(memory.snapshot().order?.mollie_payment_link_id, null);
    assert.equal(memory.snapshot().linksCreated, 0);
  });

  it("passes order add-ons into the payment link creator", async () => {
    const addons = [
      { label: "Flagship highlight", price: 25.5, quantity: 1 },
    ];
    const memory = memoryStore(
      participant(),
      order({ addons_total: 25.5, total_amount: 125.5 }),
      { addons }
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example/",
    });

    assert.equal(result.createdLink, true);
    assert.deepEqual(memory.snapshot().lastCreateAddons, addons);
  });

  it("keeps an invoice-first participant pending when payment is arranged outside", async () => {
    const memory = memoryStore(
      participant({ is_active: false }),
      order({ payment_regime: "invoice_first", invoice_email: "ap@acme.example" })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      settlement: "external",
    });

    assert.equal(result.createdLink, false);
    assert.equal(result.order.payment_status, "awaiting_invoice");
    assert.equal(result.order.settlement_channel, "external");
    assert.equal(result.email?.template, "participant-approved-external");
    assert.equal(result.email?.variables.amount, undefined);
    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().linksCreated, 0);
    assert.equal(memory.snapshot().participant.is_active, false);
  });

  it("requires a settlement choice for invoice-first approval", async () => {
    const memory = memoryStore(
      participant(),
      order({ payment_regime: "invoice_first" })
    );
    await assert.rejects(() =>
      approveParticipant(memory.store, memory.links, {
        userId: "user-1",
        baseUrl: "https://glue.example",
      })
    );
  });

  it("creates a Mollie link for invoice-first approval without an invoice number", async () => {
    const memory = memoryStore(
      participant(),
      order({ payment_regime: "invoice_first", invoice_email: "ap@acme.example" })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      settlement: "mollie",
    });

    assert.equal(result.createdLink, true);
    assert.equal(result.order.payment_status, "awaiting_payment");
    assert.equal(result.order.mollie_detail, null);
    assert.equal(result.email?.template, "participant-approved-payment");
    assert.equal(result.activated, false);
  });

  it("stores an optional invoice number on an invoice-first Mollie approval", async () => {
    const memory = memoryStore(
      participant(),
      order({ payment_regime: "invoice_first" })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      settlement: "mollie",
      mollieDetail: " 2026-0042 ",
    });

    assert.equal(result.order.mollie_detail, "2026-0042");
    assert.equal(result.order.payment_status, "awaiting_payment");
    assert.equal(result.createdLink, true);
    assert.equal(memory.snapshot().lastLinkedOrder?.mollie_detail, "2026-0042");
  });

  it("waives the order when a discount removes the total", async () => {
    const memory = memoryStore(participant({ is_active: false }), order());
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      discountPercent: 100,
      discountScope: "plan",
    });

    assert.equal(result.order.total_amount, 0);
    assert.equal(result.order.payment_status, "waived");
    assert.equal(result.activated, true);
    assert.equal(result.createdLink, false);
    assert.equal(memory.snapshot().participant.is_active, true);
    assert.equal(memory.snapshot().linksCreated, 0);
  });

  it("discounts the package from the list price and does not discount twice", async () => {
    const memory = memoryStore(
      participant(),
      order(),
      { addons: [{ id: "addon-1", label: "Flag", price: 50, quantity: 2 }] }
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      discountPercent: 10,
      discountScope: "plan",
    });

    assert.equal(result.order.plan_list_price, 100);
    assert.equal(result.order.plan_price_snapshot, 90);
    assert.equal(result.order.addons_total, 100);
    assert.equal(result.order.total_amount, 190);
    assert.equal(memory.snapshot().addons[0]?.price, 50);

    const again = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      discountPercent: 10,
      discountScope: "plan",
    });
    assert.equal(again.order.plan_price_snapshot, 90);
    assert.equal(again.order.total_amount, 190);
  });

  it("rejects a discount when payment is arranged outside", async () => {
    const memory = memoryStore(
      participant(),
      order({ payment_regime: "invoice_first" })
    );
    await assert.rejects(() =>
      approveParticipant(memory.store, memory.links, {
        userId: "user-1",
        baseUrl: "https://glue.example",
        settlement: "external",
        discountPercent: 10,
        discountScope: "both",
      })
    );
  });

  it("rejects enable-payment unless the order is waiting for the invoice", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({ payment_status: "awaiting_payment" })
    );
    await assert.rejects(() =>
      enableParticipantPayment(memory.store, memory.links, { userId: "user-1" })
    );
  });

  it("does not enable a Mollie link for an outside payment", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_invoice",
        settlement_channel: "external",
      })
    );
    await assert.rejects(
      () => enableParticipantPayment(memory.store, memory.links, { userId: "user-1" }),
      /outside Mollie/
    );
  });

  it("marks an outside payment as paid and activates the participant", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_invoice",
        settlement_channel: "external",
      })
    );
    const result = await markExternalPaymentSettled(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example/",
    });
    assert.equal(result.order.payment_status, "paid");
    assert.equal(result.activated, true);
    assert.equal(memory.snapshot().participant.is_active, true);
    assert.equal(result.email?.template, "participant-payment-confirmed");
    assert.equal(result.email?.variables.amount, undefined);
    assert.equal(
      result.email?.variables.dashboard_url,
      "https://glue.example/dashboard/user-1/participant-details"
    );
  });

  it("drops a previous Mollie link when a canceled invoice-first order is approved outside", async () => {
    const memory = memoryStore(
      participant({ status: "declined" }),
      order({
        payment_regime: "invoice_first",
        payment_status: "canceled",
        settlement_channel: "mollie",
        mollie_payment_link_id: "pl_old",
        mollie_payment_link_url: "https://pay.example/old",
      })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      settlement: "external",
    });

    assert.equal(result.order.payment_status, "awaiting_invoice");
    assert.equal(result.order.settlement_channel, "external");
    assert.equal(result.order.mollie_payment_link_id, null);
    assert.equal(result.order.mollie_payment_link_url, null);
    assert.deepEqual(memory.snapshot().archivedLinks, ["pl_old"]);

    const settled = await markExternalPaymentSettled(
      memory.store,
      memory.links,
      { userId: "user-1", baseUrl: "https://glue.example" }
    );
    assert.equal(settled.order.payment_status, "paid");
    assert.equal(settled.activated, true);
  });

  it("still clears the Mollie link when archiving it was already done", async () => {
    const memory = memoryStore(
      participant({ status: "declined" }),
      order({
        payment_regime: "invoice_first",
        payment_status: "canceled",
        mollie_payment_link_id: "pl_old",
        mollie_payment_link_url: "https://pay.example/old",
      }),
      { failArchive: true }
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
      settlement: "external",
    });

    assert.equal(result.order.payment_status, "awaiting_invoice");
    assert.equal(result.order.mollie_payment_link_id, null);
    assert.equal(result.order.mollie_payment_link_url, null);
    assert.deepEqual(memory.snapshot().archivedLinks, []);
  });

  it("clears a leftover Mollie link when an outside payment is recorded", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_invoice",
        settlement_channel: "external",
        mollie_payment_link_id: "pl_stale",
        mollie_payment_link_url: "https://pay.example/stale",
      })
    );
    const result = await markExternalPaymentSettled(
      memory.store,
      memory.links,
      { userId: "user-1", baseUrl: "https://glue.example" }
    );

    assert.equal(result.order.payment_status, "paid");
    assert.equal(result.order.mollie_payment_link_id, null);
    assert.equal(result.order.mollie_payment_link_url, null);
    assert.deepEqual(memory.snapshot().archivedLinks, ["pl_stale"]);
    assert.equal(memory.snapshot().participant.is_active, true);
  });

  it("refuses an outside payment when Mollie already recorded a payment", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_invoice",
        settlement_channel: "external",
        mollie_payment_id: "tr_paid",
        mollie_payment_link_id: "pl_paid",
        mollie_payment_link_url: "https://pay.example/paid",
      })
    );
    await assert.rejects(
      () =>
        markExternalPaymentSettled(memory.store, memory.links, {
          userId: "user-1",
          baseUrl: "https://glue.example",
        }),
      /arranged outside/
    );
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_invoice");
    assert.deepEqual(memory.snapshot().archivedLinks, []);
  });

  it("updates the open Mollie description when an invoice number is added later", async () => {
    const orderId = "11111111-1111-4111-8111-111111111111";
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        id: orderId,
        plan_label_snapshot: "Studio",
        payment_regime: "invoice_first",
        payment_status: "awaiting_payment",
        settlement_channel: "mollie",
        mollie_payment_link_id: "pl_1",
        mollie_payment_link_url: "https://pay.example/1",
      })
    );
    const updated = await setMolliePaymentDetail(memory.store, memory.links, {
      userId: "user-1",
      mollieDetail: "FAC-9",
    });
    assert.equal(updated.mollie_detail, "FAC-9");
    assert.match(memory.snapshot().lastDescription ?? "", /^FAC-9 — GLUE Studio order /);
    assert.match(memory.snapshot().lastDescription ?? "", new RegExp(orderId));
  });

  it("refuses an invoice number after Mollie has recorded the payment", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_payment",
        settlement_channel: "mollie",
        mollie_payment_id: "tr_paid",
        mollie_payment_link_id: "pl_1",
        mollie_payment_link_url: "https://pay.example/1",
      })
    );
    await assert.rejects(() =>
      setMolliePaymentDetail(memory.store, memory.links, {
        userId: "user-1",
        mollieDetail: "FAC-9",
      })
    );
  });

  it("refuses an invoice number for an outside payment", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_invoice",
        settlement_channel: "external",
        mollie_payment_link_id: "pl_1",
        mollie_payment_link_url: "https://pay.example/1",
      })
    );
    await assert.rejects(() =>
      setMolliePaymentDetail(memory.store, memory.links, {
        userId: "user-1",
        mollieDetail: "FAC-9",
      })
    );
  });

  it("does not create a second payment link when one already exists", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_regime: "invoice_first",
        payment_status: "awaiting_invoice",
        mollie_payment_link_id: "pl_existing",
        mollie_payment_link_url: "https://pay.example/existing",
      })
    );
    const result = await enableParticipantPayment(memory.store, memory.links, {
      userId: "user-1",
    });
    assert.equal(result.createdLink, false);
    assert.equal(result.order.mollie_payment_link_url, "https://pay.example/existing");
    assert.equal(memory.snapshot().linksCreated, 0);
  });

  it("approves a reactivation without activating the participant", async () => {
    const memory = memoryStore(
      participant({
        status: "accepted",
        is_active: false,
        reactivation_requested: true,
      }),
      order({
        order_intent: "reactivation",
        payment_status: "awaiting_approval",
      })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
    });
    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().profileApplied, true);
    assert.equal(memory.snapshot().participant.is_active, false);
  });

  it("restores add-ons from the canceled order instead of charging the plan only", async () => {
    const memory = memoryStore(
      participant({ status: "declined" }),
      order({
        payment_status: "canceled",
        addons_total: 40,
        total_amount: 140,
      })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
    });

    assert.equal(result.order.id, "order-1");
    assert.equal(result.order.addons_total, 40);
    assert.equal(result.order.total_amount, 140);
    assert.equal(result.order.payment_status, "awaiting_payment");
    assert.equal(result.createdLink, true);
  });

  it("sends participant-accepted when a non-reactivation order is waived", async () => {
    const memory = memoryStore(
      participant(),
      order({ total_amount: 0, invoice_email: "ap@acme.example" })
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example/",
    });

    assert.equal(result.email?.template, "participant-accepted");
    assert.equal(result.activated, true);
    assert.equal(result.email?.variables.amount, "EUR 0.00");
    assert.equal(result.email?.variables.invoice_email, "ap@acme.example");
    assert.equal(
      result.email?.variables.dashboard_url,
      "https://glue.example/dashboard/user-1/participant-details"
    );
  });

  it("creates an order when a legacy reactivation has none", async () => {
    const memory = memoryStore(
      participant({
        status: "accepted",
        is_active: false,
        reactivation_requested: true,
      }),
      null
    );
    const result = await approveParticipant(memory.store, memory.links, {
      userId: "user-1",
      baseUrl: "https://glue.example",
    });
    assert.equal(result.order.order_intent, "reactivation");
    assert.equal(result.order.total_amount, 100);
    assert.equal(result.order.payment_status, "awaiting_payment");
    assert.equal(result.createdLink, true);
    assert.equal(memory.snapshot().participant.is_active, false);
  });
});

describe("tour close", () => {
  it("cancels open orders only for participants who are not carried over", () => {
    assert.deepEqual(
      inactiveUserIdsAfterCarryover(["a", "b", "c"], ["b"]),
      ["a", "c"]
    );
  });
});

describe("processMollieWebhook", () => {
  it("activates and emails once when the same paid webhook arrives twice", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
        mollie_payment_link_url: "https://pay.example/1",
      })
    );
    const mollie = {
      getPayment: async () => ({
        id: "tr_1",
        status: "paid",
        paymentLinkId: "pl_1",
      }),
    };
    const first = await processMollieWebhook(memory.store, mollie, {
      paymentId: "tr_1",
      baseUrl: "https://glue.example",
      adminEmails: ["admin@glue.example"],
    });
    const second = await processMollieWebhook(memory.store, mollie, {
      paymentId: "tr_1",
      baseUrl: "https://glue.example",
      adminEmails: ["admin@glue.example"],
    });

    assert.equal(first.activated, true);
    assert.equal(first.userId, "user-1");
    assert.equal(first.email?.template, "participant-accepted");
    assert.equal(first.email?.variables.invoice_email, "ada@example.com");
    assert.equal(
      first.email?.variables.dashboard_url,
      "https://glue.example/dashboard/user-1/participant-details"
    );
    assert.equal(first.modAddonNotice, null);
    assert.equal(second.userId, null);
    assert.equal(second.email, null);
    assert.equal(memory.snapshot().participant.is_active, true);
    assert.equal(memory.snapshot().order?.mollie_payment_id, "tr_1");
  });

  it("does not activate a participant when the paid webhook hits an archived order", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_status: "awaiting_payment",
        archived_at: "2026-12-08T00:00:00.000Z",
        mollie_payment_link_id: "pl_archived",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_archived",
          status: "paid",
          paymentLinkId: "pl_archived",
        }),
      },
      {
        paymentId: "tr_archived",
        baseUrl: "https://glue.example",
        adminEmails: ["admin@glue.example"],
      }
    );

    assert.equal(result.handled, true);
    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().participant.is_active, false);
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_payment");
  });

  it("confirms a renewal payment without the new-application email", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: true }),
      order({
        order_intent: "renewal",
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_renew",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_renew",
          status: "paid",
          paymentLinkId: "pl_renew",
        }),
      },
      {
        paymentId: "tr_renew",
        baseUrl: "https://glue.example",
        adminEmails: ["admin@glue.example"],
      }
    );

    assert.equal(result.activated, true);
    assert.equal(result.email?.template, "participant-payment-confirmed");
    assert.equal(
      result.email?.variables.dashboard_url,
      "https://glue.example/dashboard/user-1/participant-details"
    );
  });

  it("notifies moderators when a paid participation order includes add-ons", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_status: "awaiting_payment",
        addons_total: 20,
        total_amount: 120,
        mollie_payment_link_id: "pl_1",
      }),
      { addons: [{ label: "Instagram post", price: 10, quantity: 2 }] }
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_addons",
          status: "paid",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "tr_addons",
        baseUrl: "https://glue.example",
        adminEmails: ["admin@glue.example"],
      }
    );

    assert.equal(result.activated, true);
    assert.equal(result.modAddonNotice?.totalLabel, "EUR 20.00");
    assert.equal(result.modAddonNotice?.lines[0]?.quantity, 2);
    assert.equal(
      result.modAddonNotice?.reviewUrl,
      "https://glue.example/dashboard/users-admin?user=user-1"
    );
  });

  it("activates the order when a paid payment link webhook arrives", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
        mollie_payment_link_url: "https://pay.example/1",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => {
          throw new Error("payment link webhooks are not payments");
        },
        getPaymentLink: async () => ({
          id: "tr_link",
          status: "paid",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "pl_1",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );

    assert.equal(result.activated, true);
    assert.equal(result.email?.template, "participant-accepted");
    assert.equal(memory.snapshot().order?.payment_status, "paid");
    assert.equal(memory.snapshot().order?.mollie_payment_id, "tr_link");
    assert.equal(memory.snapshot().participant.is_active, true);
  });

  it("does not activate an unpaid payment link", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => {
          throw new Error("payment link webhooks are not payments");
        },
        getPaymentLink: async () => ({
          id: "pl_1",
          status: "open",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "pl_1",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );

    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_payment");
    assert.equal(memory.snapshot().participant.is_active, false);
  });

  it("ignores an unknown payment id", async () => {
    const memory = memoryStore(participant(), order());
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "not-a-payment",
          status: "paid",
          paymentLinkId: null,
        }),
      },
      {
        paymentId: "not-a-payment",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );
    assert.equal(result.handled, false);
  });

  it("does not change the order when the payment expires", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_2",
          status: "expired",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "tr_2",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );
    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_payment");
  });

  it("ignores a payment that belongs to another link", async () => {
    const memory = memoryStore(
      participant(),
      order({
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_3",
          status: "paid",
          paymentLinkId: "pl_other",
        }),
      },
      {
        paymentId: "tr_3",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );
    assert.equal(result.activated, false);
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_payment");
  });

  it("activates a reactivation order when it is paid", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        order_intent: "reactivation",
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_4",
          status: "paid",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "tr_4",
        baseUrl: "https://glue.example",
        adminEmails: [],
      }
    );
    assert.equal(result.email?.template, "participant-reactivated");
    assert.equal(memory.snapshot().participant.is_active, true);
  });

  it("does not activate a canceled order and alerts admins", async () => {
    const memory = memoryStore(
      participant({ status: "accepted", is_active: false }),
      order({
        payment_status: "canceled",
        mollie_payment_link_id: "pl_1",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_5",
          status: "paid",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "tr_5",
        baseUrl: "https://glue.example",
        adminEmails: ["admin@glue.example"],
      }
    );
    assert.equal(result.activated, false);
    assert.equal(result.adminAlert?.to, "admin@glue.example");
    assert.equal(memory.snapshot().participant.is_active, false);
  });

  it("does not activate when the webhook account does not match the order", async () => {
    const memory = memoryStore(
      participant({ status: "accepted" }),
      order({
        payment_status: "awaiting_payment",
        mollie_payment_link_id: "pl_1",
        mollie_account_id: "first",
      })
    );
    const result = await processMollieWebhook(
      memory.store,
      {
        getPayment: async () => ({
          id: "tr_unused",
          status: "paid",
          paymentLinkId: null,
        }),
        getPaymentLink: async () => ({
          id: "pl_1",
          status: "paid",
          paymentLinkId: "pl_1",
        }),
      },
      {
        paymentId: "pl_1",
        accountId: "second",
        baseUrl: "https://glue.example",
        adminEmails: ["admin@glue.example"],
      }
    );

    assert.equal(result.activated, false);
    assert.equal(result.userId, null);
    assert.equal(result.email, null);
    assert.equal(memory.snapshot().order?.payment_status, "awaiting_payment");
    assert.equal(memory.snapshot().participant.is_active, true);
  });
});
