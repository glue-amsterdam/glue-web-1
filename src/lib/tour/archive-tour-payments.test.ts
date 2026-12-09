import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isWithinArchiveCutoff,
  planTourPaymentArchive,
  type TourOrderSnapshot,
} from "@/lib/tour/archive-tour-payments";

const orders = (): TourOrderSnapshot[] => [
  {
    id: "paid-ticket",
    kind: "participant",
    status: "paid",
    molliePaymentLinkId: "pl_paid",
    mollieAccountId: null,
  },
  {
    id: "open-ticket",
    kind: "participant",
    status: "awaiting_payment",
    molliePaymentLinkId: "pl_open",
    mollieAccountId: "amsterdam",
  },
  {
    id: "open-addon",
    kind: "addon",
    status: "awaiting_payment",
    molliePaymentLinkId: "pl_addon",
    mollieAccountId: null,
  },
  {
    id: "paid-addon",
    kind: "addon",
    status: "paid",
    molliePaymentLinkId: "pl_paid_addon",
    mollieAccountId: null,
  },
];

describe("planTourPaymentArchive", () => {
  it("archives settled orders and cancels open ones", () => {
    const plan = planTourPaymentArchive(orders(), "2026-12-08T00:00:00.000Z");
    const byId = new Map(plan.updates.map((update) => [update.id, update]));

    assert.equal(byId.get("paid-ticket")?.status, undefined);
    assert.equal(byId.get("paid-ticket")?.archivedAt, "2026-12-08T00:00:00.000Z");
    assert.equal(byId.get("open-ticket")?.status, "canceled");
    assert.equal(byId.get("open-ticket")?.canceledAt, undefined);
    assert.equal(byId.get("open-addon")?.status, "canceled");
    assert.equal(byId.get("open-addon")?.canceledAt, "2026-12-08T00:00:00.000Z");
    assert.equal(byId.get("paid-addon")?.status, undefined);

    assert.deepEqual(
      plan.linkArchives.map((link) => link.paymentLinkId),
      ["pl_open", "pl_addon"]
    );
    assert.equal(plan.linkArchives[0]?.accountId, "amsterdam");
  });

  it("keeps orders created after the close cutoff out of a later archive", () => {
    const cutoff = "2026-12-09T02:57:16.581Z";
    assert.equal(isWithinArchiveCutoff("2026-12-08T21:13:47.831Z", cutoff), true);
    assert.equal(isWithinArchiveCutoff(cutoff, cutoff), true);
    assert.equal(isWithinArchiveCutoff("2026-12-09T03:10:00.000Z", cutoff), false);
    assert.equal(isWithinArchiveCutoff("2026-12-09T03:10:00.000Z"), true);
  });

  it("does nothing when every order is already archived", () => {
    const plan = planTourPaymentArchive([], "2026-12-08T00:00:00.000Z");
    assert.deepEqual(plan.updates, []);
    assert.deepEqual(plan.linkArchives, []);
  });
});
