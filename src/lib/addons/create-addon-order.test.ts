import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AddonOrderStore } from "@/lib/addons/addon-order-store";
import { createAddonOrder } from "@/lib/addons/create-addon-order";
import type { AddonCatalogItem } from "@/lib/addons/validate-addon-lines";

const catalog: AddonCatalogItem[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    label: "Instagram post",
    price: 10,
    currency: "EUR",
    is_enabled: true,
    max_quantity: null,
  },
];

const storeFor = (
  access: "full" | "awaiting_payment"
): AddonOrderStore & { deleted: string[] } => {
  const deleted: string[] = [];
  const store = {
    deleted,
    getPurchaseEligibility: async () => ({
      access,
      email: "ada@example.com",
      displayName: "Ada",
    }),
    listCatalog: async () => catalog,
    insertOrder: async () => ({
      id: "22222222-2222-4222-8222-222222222222",
      user_id: "user-1",
      currency: "EUR",
      total_amount: 20,
      status: "awaiting_payment" as const,
      mollie_account_id: null,
      mollie_payment_link_id: null,
      mollie_payment_link_url: null,
      mollie_payment_id: null,
      paid_at: null,
      canceled_at: null,
    }),
    insertLines: async () => undefined,
    attachPaymentLink: async () => undefined,
    deleteOrder: async (orderId: string) => {
      deleted.push(orderId);
    },
    getOrder: async () => null,
    getOrderByPaymentLinkId: async () => null,
    listLines: async () => [],
    updateOrder: async () => null,
    getBuyer: async () => ({ email: null, displayName: null }),
  };
  return store;
};

describe("createAddonOrder", () => {
  it("rejects a participant who does not have full access", async () => {
    const store = storeFor("awaiting_payment");
    const result = await createAddonOrder(store, async () => ({ id: "pl", url: "https://pay" }), {
      userId: "user-1",
      lines: [{ id: catalog[0].id, quantity: 1 }],
      allowedAddonIds: [catalog[0].id],
    });
    assert.equal(result.ok, false);
  });

  it("returns the Mollie url for an active participant", async () => {
    const store = storeFor("full");
    const result = await createAddonOrder(
      store,
      async (input) => {
        assert.equal(input.totalCents, 2000);
        assert.equal(input.lines[0]?.quantity, 2);
        return { id: "pl_1", url: "https://pay.example/1" };
      },
      {
        userId: "user-1",
        lines: [{ id: catalog[0].id, quantity: 2 }],
        allowedAddonIds: [catalog[0].id],
      }
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.paymentUrl, "https://pay.example/1");
    assert.equal(store.deleted.length, 0);
  });

  it("deletes the order when the payment link fails", async () => {
    const store = storeFor("full");
    await assert.rejects(() =>
      createAddonOrder(
        store,
        async () => {
          throw new Error("mollie down");
        },
        {
          userId: "user-1",
          lines: [{ id: catalog[0].id, quantity: 1 }],
          allowedAddonIds: [catalog[0].id],
        }
      )
    );
    assert.deepEqual(store.deleted, ["22222222-2222-4222-8222-222222222222"]);
  });

  it("rejects an add-on the participant plan does not allow", async () => {
    const store = storeFor("full");
    const result = await createAddonOrder(
      store,
      async () => ({ id: "pl", url: "https://pay" }),
      {
        userId: "user-1",
        lines: [{ id: catalog[0].id, quantity: 1 }],
        allowedAddonIds: [],
      }
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.match(result.error, /^invalid_addon:/);
  });
});
