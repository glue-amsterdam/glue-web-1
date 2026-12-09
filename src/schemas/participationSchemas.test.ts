import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  participantApplicationSchema,
  participantApplicationWithAccountSchema,
  reactivationApplicationSchema,
} from "./participationSchemas";

const planId = "11111111-1111-4111-8111-111111111111";

const application = {
  intent: "new" as const,
  plan_id: planId,
  invoice_company_name: "Acme Studio",
  invoice_zip_code: "1012",
  invoice_address: "Dam 1",
  invoice_country: "Netherlands",
  invoice_city: "Amsterdam",
  visible_emails: [] as string[],
  glue_communication_email: "studio@acme.example",
  formatted_address: null,
  latitude: null,
  longitude: null,
  no_address: true,
  termsAccepted: true,
  requires_po_or_vendor: true,
};

const account = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@acme.example",
  password: "password1",
  newsletterSubscribe: false,
};

describe("participation application schemas", () => {
  it("rejects a PO or vendor choice without billing details", () => {
    const results = [
      participantApplicationSchema.safeParse(application),
      participantApplicationWithAccountSchema.safeParse({
        ...application,
        ...account,
      }),
      reactivationApplicationSchema.safeParse({
        intent: "reactivation",
        plan_id: planId,
        requires_po_or_vendor: true,
        reactivation: {
          plan_id: planId,
          termsAccepted: true,
          no_address: true,
          formatted_address: null,
          latitude: null,
          longitude: null,
          invoice_company_name: application.invoice_company_name,
          invoice_zip_code: application.invoice_zip_code,
          invoice_address: application.invoice_address,
          invoice_country: application.invoice_country,
          invoice_city: application.invoice_city,
          visible_emails: application.visible_emails,
          glue_communication_email: application.glue_communication_email,
        },
      }),
    ];

    for (const result of results) {
      assert.equal(result.success, false);
      if (result.success) continue;
      assert.ok(
        result.error.issues.some((issue) => issue.path[0] === "billing_details")
      );
    }
  });
});
