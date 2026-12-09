import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paymentLinkDescription } from "@/lib/mollie/payment-link-description";
import { orderIdFromDescription } from "@/lib/payments/process-mollie-webhook";

const orderId = "11111111-1111-4111-8111-111111111111";

describe("paymentLinkDescription", () => {
  it("keeps the current description when there is no invoice number", () => {
    assert.equal(
      paymentLinkDescription({
        id: orderId,
        plan_label_snapshot: "Studio",
      }),
      `GLUE Studio order ${orderId}`
    );
  });

  it("puts the invoice number first and keeps the order id for the webhook", () => {
    const description = paymentLinkDescription({
      id: orderId,
      plan_label_snapshot: "Studio",
      mollie_detail: "2026-0042",
    });
    assert.equal(description, `2026-0042 — GLUE Studio order ${orderId}`);
    assert.equal(orderIdFromDescription(description), orderId);
    assert.ok(description.length <= 255);
  });

  it("truncates a long invoice number without dropping the order id", () => {
    const description = paymentLinkDescription({
      id: orderId,
      plan_label_snapshot: "Studio",
      mollie_detail: "X".repeat(400),
    });
    assert.equal(description.length, 255);
    assert.equal(orderIdFromDescription(description), orderId);
    assert.match(description, /^X+ — GLUE Studio order /);
  });
});
