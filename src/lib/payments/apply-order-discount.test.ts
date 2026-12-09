import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyOrderDiscount,
  parseDiscount,
} from "@/lib/payments/apply-order-discount";

const flag = {
  id: "flag",
  price: 10.01,
  quantity: 2,
};

describe("applyOrderDiscount", () => {
  it("discounts only the package", () => {
    const result = applyOrderDiscount({
      planPrice: 100,
      planListPrice: null,
      addons: [flag],
      percent: 10,
      scope: "plan",
    });
    assert.equal(result.planListPrice, 100);
    assert.equal(result.planPrice, 90);
    assert.equal(result.addons[0]?.price, 10.01);
    assert.equal(result.totalAmount, 110.02);
  });

  it("discounts add-on unit prices before multiplying quantity", () => {
    const result = applyOrderDiscount({
      planPrice: 20,
      planListPrice: null,
      addons: [{ id: "pass", price: 5.25, quantity: 2 }],
      percent: 10,
      scope: "addons",
    });
    assert.equal(result.planPrice, 20);
    assert.equal(result.addons[0]?.price, 4.73);
    assert.equal(result.addonsTotal, 9.46);
  });

  it("applies one percent to the package and the add-ons", () => {
    const result = applyOrderDiscount({
      planPrice: 80,
      planListPrice: null,
      addons: [{ id: "pass", price: 20, quantity: 1 }],
      percent: 25,
      scope: "both",
    });
    assert.equal(result.planPrice, 60);
    assert.equal(result.addons[0]?.price, 15);
    assert.equal(result.totalAmount, 75);
  });

  it("discounts from the stored list price on a second pass", () => {
    const once = applyOrderDiscount({
      planPrice: 200,
      planListPrice: null,
      addons: [{ id: "pass", price: 40, quantity: 1 }],
      percent: 50,
      scope: "both",
    });
    const twice = applyOrderDiscount({
      planPrice: once.planPrice,
      planListPrice: once.planListPrice,
      addons: once.addons.map((line) => ({
        id: line.id,
        price: line.price,
        listPrice: line.listPrice,
        quantity: line.quantity,
      })),
      percent: 50,
      scope: "both",
    });
    assert.equal(once.planPrice, 100);
    assert.equal(twice.planPrice, 100);
    assert.equal(twice.addons[0]?.price, 20);
    assert.equal(twice.totalAmount, 120);
  });

  it("leaves prices unchanged when the percent is 0", () => {
    const result = applyOrderDiscount({
      planPrice: 15,
      planListPrice: null,
      addons: [flag],
      percent: 0,
      scope: "none",
    });
    assert.equal(result.planPrice, 15);
    assert.equal(result.addons[0]?.price, 10.01);
    assert.equal(result.planListPrice, 15);
  });

  it("rejects a percent without a scope", () => {
    assert.throws(() => parseDiscount(10, "none"));
    assert.deepEqual(parseDiscount(0, "both"), { percent: 0, scope: "none" });
  });
});
