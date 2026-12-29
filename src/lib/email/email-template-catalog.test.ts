import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildEmailTemplateSampleVariables,
  findUnknownTemplateVariables,
  getEmailTemplateCatalogEntry,
} from "@/lib/email/email-template-catalog";
import { replaceTemplateVariables } from "@/utils/email-templates";

describe("email template catalog", () => {
  it("lists only the variables the payment link email actually fills", () => {
    const entry = getEmailTemplateCatalogEntry("participant-payment-link");
    assert.deepEqual(
      entry?.variables.map((variable) => variable.name),
      ["user_name", "email", "amount", "payment_url"]
    );
  });

  it("keeps payment confirmation and reactivation on the same variable set", () => {
    const accepted = getEmailTemplateCatalogEntry("participant-accepted");
    const reactivated = getEmailTemplateCatalogEntry("participant-reactivated");
    const names = ["user_name", "email", "amount", "dashboard_url", "invoice_email"];
    assert.deepEqual(
      accepted?.variables.map((variable) => variable.name),
      names
    );
    assert.deepEqual(
      reactivated?.variables.map((variable) => variable.name),
      names
    );
  });

  it("marks templates the app no longer sends", () => {
    assert.equal(
      getEmailTemplateCatalogEntry("upgrade-request-accepted")?.sent,
      false
    );
    assert.equal(
      getEmailTemplateCatalogEntry("participant-approved-invoice")?.sent,
      false
    );
  });

  it("lists the variables sent when an outside payment is confirmed", () => {
    assert.equal(
      getEmailTemplateCatalogEntry("participant-payment-confirmed")?.sent,
      true
    );
    assert.deepEqual(
      getEmailTemplateCatalogEntry("participant-payment-confirmed")?.variables.map(
        (variable) => variable.name
      ),
      ["user_name", "dashboard_url"]
    );
    assert.deepEqual(
      getEmailTemplateCatalogEntry("participant-approved-external")?.variables.map(
        (variable) => variable.name
      ),
      ["user_name", "email", "dashboard_url"]
    );
  });

  it("builds a sample for every listed variable and uses the test inbox", () => {
    const samples = buildEmailTemplateSampleVariables("participant-payment-link", {
      email: "admin@glue.example",
      baseUrl: "https://glue.example/",
    });

    assert.equal(samples.email, "admin@glue.example");
    assert.equal(samples.user_name, "Test User");
    assert.equal(samples.amount, "EUR 10.00");
    assert.equal(
      samples.payment_url,
      "https://payment-links.mollie.com/payment/test"
    );
    assert.equal(
      buildEmailTemplateSampleVariables("password-reset", {
        email: "admin@glue.example",
        baseUrl: "https://glue.example/",
      }).reset_link,
      "https://glue.example/reset-password?token=test-token-placeholder"
    );
  });

  it("does not invent samples for a template that is not sent", () => {
    assert.deepEqual(
      buildEmailTemplateSampleVariables("upgrade-request-accepted", {
        email: "admin@glue.example",
        baseUrl: "https://glue.example",
      }),
      {}
    );
  });

  it("flags placeholders the sender will not replace, including editor markup", () => {
    assert.deepEqual(
      findUnknownTemplateVariables(
        "participant-payment-link",
        "Hello {{user}}",
        "<p>Pay {{<span>amount</span>}} via {{invoice_email}}</p>"
      ),
      ["user", "invoice_email"]
    );
  });

  it("replaces variables in a subject line", () => {
    assert.equal(
      replaceTemplateVariables("Payment {{amount}} for {{user_name}}", {
        amount: "EUR 10.00",
        user_name: "Ada",
      }),
      "Payment EUR 10.00 for Ada"
    );
  });
});
