import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAmountDueHtml } from "./build-amount-due-html";

describe("buildAmountDueHtml", () => {
  it("lists each add-on and the total", () => {
    const html = buildAmountDueHtml({
      currency: "EUR",
      planLabel: "Studio",
      planAmount: 100,
      addons: [
        { label: "Beach flag", amount: 40 },
        { label: "Extra post", amount: 25.5 },
      ],
      totalAmount: 165.5,
    });

    assert.match(html, /Plan \(Studio\): EUR 100\.00/);
    assert.match(html, /Beach flag: EUR 40\.00/);
    assert.match(html, /Extra post: EUR 25\.50/);
    assert.match(html, /Total: EUR 165\.50/);
  });

  it("says there are no add-ons when none were selected", () => {
    const html = buildAmountDueHtml({
      currency: "EUR",
      planLabel: "Studio",
      planAmount: 100,
      addons: [],
      totalAmount: 100,
    });

    assert.match(html, /Add-ons: none/);
    assert.match(html, /Total: EUR 100\.00/);
  });
});
