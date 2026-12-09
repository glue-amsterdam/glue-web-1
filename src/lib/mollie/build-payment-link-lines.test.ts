import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAddonPaymentLinkLines,
  buildPaymentLinkLines,
} from "@/lib/mollie/build-payment-link-lines";
import type { ParticipantOrderRecord } from "@/lib/payments/payment-records";

const order = (
  patch: Partial<ParticipantOrderRecord> = {}
): ParticipantOrderRecord => ({
  id: "11111111-1111-1111-1111-111111111111",
  user_id: "user-1",
  plan_id: "plan-1",
  plan_label_snapshot: "Studio",
  plan_price_snapshot: 100,
  addons_total: 0,
  total_amount: 100,
  currency: "EUR",
  order_intent: "new",
  payment_regime: "direct",
  payment_status: "awaiting_payment",
  mollie_payment_link_id: null,
  mollie_payment_link_url: null,
  mollie_payment_id: null,
  mollie_account_id: null,
  invoice_email: null,
  ...patch,
});

describe("buildPaymentLinkLines", () => {
  it("returns a single plan line when there are no add-ons", () => {
    const lines = buildPaymentLinkLines(order(), []);

    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.description, "Studio");
    assert.equal(lines[0]?.quantity, 1);
    assert.equal(lines[0]?.type, "digital");
    assert.deepEqual(lines[0]?.unitPrice, { currency: "EUR", value: "100.00" });
    assert.deepEqual(lines[0]?.totalAmount, {
      currency: "EUR",
      value: "100.00",
    });
  });

  it("includes plan and add-on lines with Mollie amount formatting", () => {
    const lines = buildPaymentLinkLines(
      order({
        plan_price_snapshot: 250.5,
        addons_total: 45.4,
        total_amount: 295.9,
      }),
      [
        { label: "Flagship highlight", price: 25.5, quantity: 1 },
        { label: "Instagram story", price: 19.9, quantity: 1 },
      ]
    );

    assert.equal(lines.length, 3);
    assert.equal(lines[0]?.description, "Studio");
    assert.deepEqual(lines[0]?.unitPrice, { currency: "EUR", value: "250.50" });
    assert.deepEqual(lines[0]?.totalAmount, {
      currency: "EUR",
      value: "250.50",
    });
    assert.equal(lines[1]?.description, "Flagship highlight");
    assert.deepEqual(lines[1]?.totalAmount, {
      currency: "EUR",
      value: "25.50",
    });
    assert.equal(lines[2]?.description, "Instagram story");
    assert.deepEqual(lines[2]?.totalAmount, {
      currency: "EUR",
      value: "19.90",
    });
  });

  it("multiplies unit price by quantity for add-on totals", () => {
    const lines = buildPaymentLinkLines(order({ plan_price_snapshot: 10 }), [
      { label: "Extra pass", price: 5.25, quantity: 2 },
    ]);

    assert.equal(lines[1]?.quantity, 2);
    assert.deepEqual(lines[1]?.unitPrice, { currency: "EUR", value: "5.25" });
    assert.deepEqual(lines[1]?.totalAmount, {
      currency: "EUR",
      value: "10.50",
    });
  });
});

describe("buildAddonPaymentLinkLines", () => {
  it("charges only the add-ons", () => {
    const lines = buildAddonPaymentLinkLines("EUR", [
      { label: "Instagram post", price: 15, quantity: 2 },
    ]);

    assert.equal(lines.length, 1);
    assert.equal(lines[0]?.description, "Instagram post");
    assert.equal(lines[0]?.quantity, 2);
    assert.deepEqual(lines[0]?.totalAmount, {
      currency: "EUR",
      value: "30.00",
    });
  });
});
