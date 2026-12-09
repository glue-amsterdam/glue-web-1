import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarizeAdminPaymentSignals } from "@/lib/admin/summarize-admin-payment-signals";
import { resolveAdminUserActivityRank } from "@/lib/admin/admin-user-attention";

const order = (
  patch: Partial<{
    user_id: string;
    payment_status: string;
    created_at: string;
  }> = {}
) => ({
  user_id: "user-1",
  payment_status: "paid",
  payment_regime: "direct",
  plan_label_snapshot: "Studio",
  total_amount: 100,
  currency: "EUR",
  created_at: "2026-05-01T00:00:00.000Z",
  ...patch,
});

describe("summarizeAdminPaymentSignals", () => {
  it("keeps an open order ahead of a newer paid one and drops canceled", () => {
    const signals = summarizeAdminPaymentSignals(
      [
        order({
          payment_status: "canceled",
          created_at: "2026-06-01T00:00:00.000Z",
        }),
        order({
          payment_status: "paid",
          created_at: "2026-05-02T00:00:00.000Z",
        }),
        order({
          payment_status: "awaiting_payment",
          created_at: "2026-04-01T00:00:00.000Z",
        }),
      ],
      [
        { user_id: "user-1", status: "pending" },
        { user_id: "user-1", status: "paid" },
        { user_id: "user-1", status: "canceled" },
        { user_id: "user-2", status: "paid" },
      ]
    );

    assert.equal(
      signals.paymentByUserId.get("user-1")?.paymentStatus,
      "awaiting_payment"
    );
    assert.deepEqual(signals.addonsByUserId.get("user-1"), {
      pendingCount: 1,
      paidCount: 1,
    });
    assert.deepEqual(signals.addonsByUserId.get("user-2"), {
      pendingCount: 0,
      paidCount: 1,
    });
  });
});

describe("resolveAdminUserActivityRank", () => {
  it("orders application, reactivation, open payment, then pending add-ons", () => {
    assert.equal(
      resolveAdminUserActivityRank({
        participantStatus: "pending",
        paymentStatus: "awaiting_payment",
        isAuthOnly: false,
      }),
      0
    );
    assert.equal(
      resolveAdminUserActivityRank({
        participantStatus: "accepted",
        participantReactivationRequested: true,
        participantReactivationStatus: "pending",
        isAuthOnly: false,
      }),
      1
    );
    assert.equal(
      resolveAdminUserActivityRank({
        participantStatus: "accepted",
        paymentStatus: "awaiting_invoice",
        isAuthOnly: false,
      }),
      2
    );
    assert.equal(
      resolveAdminUserActivityRank({
        participantStatus: "accepted",
        paymentStatus: "paid",
        addonsPendingCount: 2,
        isAuthOnly: false,
      }),
      3
    );
    assert.equal(
      resolveAdminUserActivityRank({
        participantStatus: "accepted",
        paymentStatus: "paid",
        addonsPendingCount: 0,
        isAuthOnly: false,
      }),
      4
    );
    assert.equal(resolveAdminUserActivityRank({ isAuthOnly: true }), 5);
  });
});
