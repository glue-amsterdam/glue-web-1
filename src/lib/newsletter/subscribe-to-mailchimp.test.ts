import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildNewsletterMergeFields,
  resolveCompanyMergeField,
  type NewsletterPayload,
} from "@/lib/newsletter/subscribe-to-mailchimp";

const payload: NewsletterPayload = {
  firstName: "Ada",
  lastName: "Lovelace",
  companyName: "",
  email: "ada@example.com",
};

describe("resolveCompanyMergeField", () => {
  it("uses MMERGE6 when the env value is absent", () => {
    assert.equal(resolveCompanyMergeField(undefined), "MMERGE6");
  });

  it("omits the company field for an empty value or none", () => {
    assert.equal(resolveCompanyMergeField(""), null);
    assert.equal(resolveCompanyMergeField("   "), null);
    assert.equal(resolveCompanyMergeField("none"), null);
    assert.equal(resolveCompanyMergeField(" none "), null);
  });

  it("uses a custom tag when one is set", () => {
    assert.equal(resolveCompanyMergeField("COMPANY"), "COMPANY");
    assert.equal(resolveCompanyMergeField(" MMERGE3 "), "MMERGE3");
  });
});

describe("buildNewsletterMergeFields", () => {
  it("sends MMERGE6 with an empty company when the tag is the Amsterdam default", () => {
    const tag = resolveCompanyMergeField(undefined);

    assert.deepEqual(buildNewsletterMergeFields(payload, tag), {
      FNAME: "Ada",
      LNAME: "Lovelace",
      MMERGE6: "",
    });
  });

  it("sends an empty MMERGE6 when company name is missing", () => {
    assert.deepEqual(
      buildNewsletterMergeFields(
        {
          firstName: payload.firstName,
          lastName: payload.lastName,
          email: payload.email,
        },
        "MMERGE6",
      ),
      {
        FNAME: "Ada",
        LNAME: "Lovelace",
        MMERGE6: "",
      },
    );
  });

  it("omits the company field when the tag is disabled", () => {
    const tag = resolveCompanyMergeField("none");

    assert.deepEqual(
      buildNewsletterMergeFields({ ...payload, companyName: "Glue" }, tag),
      {
        FNAME: "Ada",
        LNAME: "Lovelace",
      },
    );
  });

  it("omits the company field when the env value is empty", () => {
    const tag = resolveCompanyMergeField("");

    assert.deepEqual(buildNewsletterMergeFields(payload, tag), {
      FNAME: "Ada",
      LNAME: "Lovelace",
    });
  });

  it("sends a custom tag with the company name", () => {
    const tag = resolveCompanyMergeField("COMPANY");

    assert.deepEqual(
      buildNewsletterMergeFields({ ...payload, companyName: "Glue" }, tag),
      {
        FNAME: "Ada",
        LNAME: "Lovelace",
        COMPANY: "Glue",
      },
    );
  });
});
