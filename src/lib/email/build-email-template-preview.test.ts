import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildEmailTemplatePreview } from "@/lib/email/build-email-template-preview";
import { wrapEmailHtmlForPreview } from "@/lib/email/process-email-html";

describe("email template preview", () => {
  it("wraps fragment HTML in a preview document", () => {
    const wrapped = wrapEmailHtmlForPreview("<p>Hello</p>");
    assert.match(wrapped, /<!DOCTYPE html>/i);
    assert.match(wrapped, /<p>Hello<\/p>/);
  });

  it("leaves a full HTML document unchanged", () => {
    const documentHtml =
      "<!DOCTYPE html><html><body><table><tr><td>Brand</td></tr></table></body></html>";
    assert.equal(wrapEmailHtmlForPreview(documentHtml), documentHtml);
  });

  it("fills sample variables in the subject and body", () => {
    const preview = buildEmailTemplatePreview({
      slug: "participant-payment-link",
      subject: "Pay {{amount}}",
      htmlContent: "<p>Hi {{user_name}}</p><p><a href=\"{{payment_url}}\">Pay</a></p>",
      baseUrl: "https://glue.example",
    });

    assert.equal(preview.subject, "Pay EUR 10.00");
    assert.match(preview.html, /Hi Test User/);
    assert.match(
      preview.html,
      /https:\/\/payment-links\.mollie\.com\/payment\/test/
    );
  });
});
