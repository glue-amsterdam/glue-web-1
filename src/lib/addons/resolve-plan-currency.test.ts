import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveSharedPlanCurrency } from "@/lib/addons/resolve-plan-currency";

describe("resolveSharedPlanCurrency", () => {
  it("uses the currency shared by the plans", () => {
    assert.equal(resolveSharedPlanCurrency(["EUR", "eur", " EUR "]), "EUR");
  });

  it("falls back to EUR when plans have no currency", () => {
    assert.equal(resolveSharedPlanCurrency([null, " ", undefined]), "EUR");
  });

  it("keeps the currency used by most plans", () => {
    assert.equal(resolveSharedPlanCurrency(["USD", "EUR", "EUR"]), "EUR");
  });
});
