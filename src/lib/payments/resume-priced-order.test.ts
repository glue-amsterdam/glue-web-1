import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ParticipantOrderRecord } from "@/lib/payments/payment-records";
import { orderToResume } from "@/lib/payments/resume-priced-order";

const order = (
  patch: Partial<ParticipantOrderRecord>
): ParticipantOrderRecord => ({
  id: "order-1",
  user_id: "user-1",
  plan_id: "plan-1",
  plan_label_snapshot: "Studio",
  plan_price_snapshot: 100,
  addons_total: 40,
  total_amount: 140,
  currency: "EUR",
  order_intent: "new",
  payment_regime: "direct",
  payment_status: "canceled",
  mollie_payment_link_id: null,
  mollie_payment_link_url: null,
  mollie_payment_id: null,
  mollie_account_id: null,
  invoice_email: null,
  ...patch,
});

describe("orderToResume", () => {
  it("reopens the canceled order that includes add-ons", () => {
    const priced = order({ id: "priced" });
    assert.equal(orderToResume([priced])?.id, "priced");
  });

  it("prefers the canceled add-on order over a later plan-only order", () => {
    const planOnly = order({
      id: "plan-only",
      addons_total: 0,
      total_amount: 100,
      payment_status: "awaiting_payment",
    });
    const priced = order({ id: "priced" });
    assert.equal(orderToResume([planOnly, priced])?.id, "priced");
  });

  it("leaves an open order alone when it already includes add-ons", () => {
    const open = order({ id: "open", payment_status: "awaiting_approval" });
    assert.equal(orderToResume([open]), null);
  });
});
