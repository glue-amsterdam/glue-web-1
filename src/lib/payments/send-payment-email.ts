import { config } from "@/config";
import type { PaymentEmail } from "@/lib/payments/payment-records";
import {
  getEmailTemplateWithFallback,
  processEmailTemplate,
  replaceTemplateVariables,
} from "@/utils/email-templates";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

const FALLBACK_HTML: Record<string, { subject: string; html: string }> = {
  "participant-accepted": {
    subject: "Welcome to GLUE - payment received",
    html: "<p>Hi {{user_name}},</p><p>Payment {{amount}} received.</p><p><a href=\"{{dashboard_url}}\">Dashboard</a></p>",
  },
  "participant-approved-payment": {
    subject: "Your GLUE application is approved - complete your payment",
    html: "<p>Hi {{user_name}},</p><p>Total: {{amount}}.</p><p><a href=\"{{payment_url}}\">Pay now</a></p>",
  },
  "participant-approved-invoice": {
    subject: "Your GLUE application is approved - invoice on its way",
    html: "<p>Hi {{user_name}},</p><p>We will send your invoice to {{invoice_email}}.</p>",
  },
  "participant-approved-external": {
    subject: "Your GLUE application is approved",
    html: "<p>Hi {{user_name}},</p><p>Your application is approved. Your profile stays limited until we unlock it.</p><p><a href=\"{{dashboard_url}}\">Dashboard</a></p>",
  },
  "participant-payment-link": {
    subject: "Your GLUE payment link",
    html: "<p>Hi {{user_name}},</p><p>Pay {{amount}}: <a href=\"{{payment_url}}\">Pay now</a></p>",
  },
  "participant-payment-confirmed": {
    subject: "Your GLUE profile is unlocked",
    html: "<p>Hi {{user_name}},</p><p>Your profile is unlocked.</p><p><a href=\"{{dashboard_url}}\">Dashboard</a></p>",
  },
  "participant-reactivated": {
    subject: "Welcome back to GLUE",
    html: "<p>Hi {{user_name}},</p><p>Your payment {{amount}} is confirmed.</p>",
  },
  "participant-payment-needs-refund": {
    subject: "GLUE payment needs a manual refund",
    html: "<p>A payment arrived for a canceled order. Payment {{payment_url}}, user {{user_name}}, amount {{amount}}.</p>",
  },
  "addon-payment-confirmed": {
    subject: "Your GLUE add-on purchase is confirmed",
    html: "<p>Hi {{user_name}},</p><p>Payment {{amount}} received.</p><p><a href=\"{{dashboard_url}}\">View your add-ons</a></p>",
  },
};

export const sendPaymentEmail = async (email: PaymentEmail | null) => {
  if (!email) return;
  const fallback = FALLBACK_HTML[email.template];
  let subject = fallback?.subject ?? "GLUE payment update";
  let html = fallback?.html ?? "<p>{{user_name}}</p>";

  try {
    const template = await getEmailTemplateWithFallback(email.template);
    subject = template.subject || subject;
    html = template.html_content || html;
  } catch {
    // The migration seeds these templates. Fall back so a missing row still delivers the link.
  }

  const result = await resend.emails.send({
    from: `GLUE <${config.baseEmail}>`,
    to: email.to,
    subject: replaceTemplateVariables(subject, email.variables),
    html: processEmailTemplate(html, email.variables),
  });
  if (result.error) {
    throw new Error(result.error.message);
  }
};
