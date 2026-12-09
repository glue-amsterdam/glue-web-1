import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAddonPurchasesPageSearchParams } from "@/lib/addons/list-addon-purchases-page";

describe("parseAddonPurchasesPageSearchParams", () => {
  it("defaults to the first page of every status", () => {
    const query = parseAddonPurchasesPageSearchParams(new URLSearchParams());
    assert.deepEqual(query, {
      page: 1,
      status: "all",
      unfulfilledOnly: false,
    });
  });

  it("reads page, status, and the awaiting-delivery flag", () => {
    const query = parseAddonPurchasesPageSearchParams(
      new URLSearchParams("page=3&status=paid&unfulfilled=1")
    );
    assert.deepEqual(query, {
      page: 3,
      status: "paid",
      unfulfilledOnly: true,
    });
  });

  it("drops an unknown status and a non-positive page", () => {
    const query = parseAddonPurchasesPageSearchParams(
      new URLSearchParams("page=0&status=shipped&unfulfilled=true")
    );
    assert.deepEqual(query, {
      page: 1,
      status: "all",
      unfulfilledOnly: false,
    });
  });
});
