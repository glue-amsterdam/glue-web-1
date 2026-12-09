import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectCurrentOrder } from "@/lib/payments/select-current-order";

describe("selectCurrentOrder", () => {
  it("prefers an older open order over a newer canceled one", () => {
    const current = selectCurrentOrder([
      { id: "plan-only", payment_status: "canceled" },
      { id: "priced", payment_status: "awaiting_payment" },
    ]);

    assert.equal(current?.id, "priced");
  });

  it("uses the latest paid order when nothing is open", () => {
    const current = selectCurrentOrder([
      { id: "canceled", payment_status: "canceled" },
      { id: "paid", payment_status: "paid" },
    ]);

    assert.equal(current?.id, "paid");
  });

  it("falls back to the newest order when every order is canceled", () => {
    const current = selectCurrentOrder([
      { id: "newer", payment_status: "canceled" },
      { id: "older", payment_status: "canceled" },
    ]);

    assert.equal(current?.id, "newer");
  });
});
