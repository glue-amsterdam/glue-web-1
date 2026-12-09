import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addonAdminInputSchema,
  billingDetailsSchema,
  participantOrderSchema,
  paymentStatusSchema,
} from "./paymentSchemas";

const billingBase = {
  vat_number: "NL123456789B01",
  accounts_payable_name: "Accounts Payable",
  invoice_email: "billing@acme.example",
};

describe("payment schemas", () => {
  it("rejects a negative add-on price", () => {
    const result = addonAdminInputSchema.safeParse({
      label: "Beach flag",
      description: "Printed flag",
      price: -1,
    });
    assert.equal(result.success, false);
  });

  it("rejects billing details without a PO number or a vendor number", () => {
    const result = billingDetailsSchema.safeParse(billingBase);
    assert.equal(result.success, false);
  });

  it("accepts billing details with a PO number", () => {
    const result = billingDetailsSchema.safeParse({
      ...billingBase,
      po_number: "PO-100",
    });
    assert.equal(result.success, true);
  });

  it("rejects an invalid invoice email", () => {
    const result = billingDetailsSchema.safeParse({
      ...billingBase,
      invoice_email: "not-an-email",
      vendor_number: "V-1",
    });
    assert.equal(result.success, false);
  });

  it("rejects an unknown payment status", () => {
    const result = paymentStatusSchema.safeParse("processing");
    assert.equal(result.success, false);
  });

  it("rejects an order with a negative total", () => {
    const result = participantOrderSchema.safeParse({
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "22222222-2222-4222-8222-222222222222",
      plan_label_snapshot: "Studio",
      plan_price_snapshot: 100,
      addons_total: 0,
      total_amount: -1,
      currency: "EUR",
      order_intent: "new",
      payment_regime: "direct",
      payment_status: "awaiting_approval",
    });
    assert.equal(result.success, false);
  });
});
