import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  validateAddonLines,
  type AddonCatalogItem,
} from "@/lib/addons/validate-addon-lines";

const catalog: AddonCatalogItem[] = [
  {
    id: "post",
    label: "Instagram post",
    price: 15,
    currency: "EUR",
    is_enabled: true,
    max_quantity: 3,
  },
  {
    id: "flag",
    label: "Flag",
    price: 20,
    currency: "EUR",
    is_enabled: false,
    max_quantity: null,
  },
];

describe("validateAddonLines", () => {
  it("accepts a quantity within the max", () => {
    const result = validateAddonLines(catalog, [{ id: "post", quantity: 3 }]);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.lines[0]?.quantity, 3);
    assert.equal(result.currency, "EUR");
  });

  it("rejects a quantity above the max", () => {
    const result = validateAddonLines(catalog, [{ id: "post", quantity: 4 }]);
    assert.equal(result.ok, false);
  });

  it("rejects another unit when the buyer already owns the max", () => {
    const result = validateAddonLines(
      [{ ...catalog[0], max_quantity: 1 }],
      [{ id: "post", quantity: 1 }],
      { ownedByAddonId: { post: 1 } }
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.error, "quantity_exceeds_max:post");
  });

  it("rejects a disabled add-on", () => {
    const result = validateAddonLines(catalog, [{ id: "flag", quantity: 1 }]);
    assert.equal(result.ok, false);
  });

  it("rejects an empty selection unless empty is allowed", () => {
    assert.equal(validateAddonLines(catalog, []).ok, false);
    const allowed = validateAddonLines(catalog, [], { allowEmpty: true });
    assert.equal(allowed.ok, true);
  });
});
