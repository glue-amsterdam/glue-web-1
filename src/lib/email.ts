import { Resend } from "resend";
import { config } from "@/config";
import type { ModeratorAddonNotice } from "@/lib/addons/moderator-addon-notice";
import {
  buildAmountDueHtml,
  escapeHtml,
  type AmountDue,
} from "@/lib/email/build-amount-due-html";
import {
  getEmailTemplateWithFallback,
  processEmailTemplate,
  replaceTemplateVariables,
} from "@/utils/email-templates";
import type {
  BillingDetails,
  PaymentRegime,
} from "@/schemas/paymentSchemas";

const resend = new Resend(process.env.RESEND_API_KEY);

const adminEmails = config.adminEmails
  .split(",")
  .filter((email) => email.trim() !== "");

type PlanNotificationFields = {
  plan_id: string;
  plan_type: string;
  plan_label: string;
  plan_price: number | string;
  plan_currency: string;
};

type ReviewCtaFields = {
  review_url: string;
};

type PaymentPreferenceFields = {
  payment_regime: PaymentRegime;
  billing_details?: BillingDetails | null;
};

export type ModeratorParticipantNotificationData = PlanNotificationFields &
  ReviewCtaFields &
  PaymentPreferenceFields & {
    amount_due: AmountDue;
    user_id: string;
    user_name: string;
    email: string;
    intent: "new" | "upgrade";
    invoice_company_name: string;
    invoice_address: string;
    invoice_city: string;
    invoice_zip_code: string;
    invoice_country: string;
    invoice_extra?: string;
    formatted_address: string | null;
    latitude: number | null;
    longitude: number | null;
    no_address?: boolean;
    exhibition_space_preference?: string | null;
    social_media?: Record<string, string>;
    visible_emails?: string[];
    glue_communication_email?: string;
    visible_websites?: string[];
    phone_numbers?: string[];
  };

export type ModeratorReactivationNotificationData = PlanNotificationFields &
  ReviewCtaFields &
  PaymentPreferenceFields & {
    amount_due: AmountDue;
    user_id: string;
    user_name: string;
    email: string;
    invoice_company_name?: string;
    invoice_city?: string;
    invoice_country?: string;
    formatted_address?: string | null;
    exhibition_space_preference?: string | null;
    glue_communication_email?: string;
  };

const displayOrNa = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  return trimmed ? escapeHtml(trimmed) : "N/A";
};

const buildReviewCtaHtml = (reviewUrl: string, label: string) => `
  <p style="margin: 24px 0;">
    <a
      href="${escapeHtml(reviewUrl)}"
      style="display: inline-block; background-color: #111111; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 6px; font-weight: 600;"
    >${escapeHtml(label)}</a>
  </p>
`;

const buildPlanListHtml = (plan: PlanNotificationFields) => `
  <h2>Plan Information</h2>
  <ul>
    <li>Plan: ${escapeHtml(plan.plan_label)}</li>
    <li>Plan Type: ${escapeHtml(plan.plan_type)}</li>
    <li>Plan ID: ${escapeHtml(plan.plan_id)}</li>
  </ul>
`;

const buildPaymentPreferenceHtml = ({
  payment_regime,
  billing_details,
}: PaymentPreferenceFields) => {
  const isInvoiceFirst = payment_regime === "invoice_first";
  const preferenceLabel = isInvoiceFirst
    ? "Invoice first"
    : "Payment link after approval";

  if (!isInvoiceFirst) {
    return `
    <h2>Payment preference</h2>
    <ul>
      <li><strong>Choice:</strong> ${preferenceLabel}</li>
      <li>A payment link will be sent after approval.</li>
    </ul>
  `;
  }

  return `
    <h2>Payment preference</h2>
    <ul>
      <li><strong>Choice:</strong> ${preferenceLabel}</li>
      <li>VAT number: ${displayOrNa(billing_details?.vat_number)}</li>
      <li>KVK number: ${displayOrNa(billing_details?.kvk_number)}</li>
      <li>Accounts payable contact: ${displayOrNa(billing_details?.accounts_payable_name)}</li>
      <li>Invoice email: ${displayOrNa(billing_details?.invoice_email)}</li>
      <li>PO number: ${displayOrNa(billing_details?.po_number)}</li>
      <li>Vendor number: ${displayOrNa(billing_details?.vendor_number)}</li>
      <li>Internal reference: ${displayOrNa(billing_details?.internal_reference)}</li>
    </ul>
  `;
};

async function sendEmail(subject: string, htmlContent: string) {
  if (adminEmails.length === 0) {
    console.warn("No admin emails configured. Skipping notification.");
    return;
  }

  try {
    await resend.emails.send({
      from: `GLUE <${config.baseEmail}>`,
      to: adminEmails,
      subject,
      html: htmlContent,
    });
  } catch (error) {
    console.error("Error sending email:", error);
  }
}

export async function sendModeratorParticipantNotification(
  userData: ModeratorParticipantNotificationData,
) {
  const isUpgrade = userData.intent === "upgrade";
  const title = isUpgrade
    ? "Participant Upgrade Request"
    : "New Participant Registered";
  const summary = isUpgrade
    ? "A participant has requested a plan upgrade and requires approval."
    : "A new participant has registered and requires approval.";
  const intentLabel = isUpgrade ? "Upgrade" : "New application";
  const ctaLabel = isUpgrade
    ? "Review & accept upgrade"
    : "Review & accept participant";
  const ctaHtml = buildReviewCtaHtml(userData.review_url, ctaLabel);

  const socialMedia =
    userData.social_media && Object.keys(userData.social_media).length > 0
      ? Object.entries(userData.social_media)
          .map(
            ([platform, link]) =>
              `${escapeHtml(platform)}: ${escapeHtml(link)}`,
          )
          .join(", ")
      : "N/A";

  const htmlContent = `
    <h1>${title}</h1>
    <p>${summary}</p>
    <p><strong>Intent:</strong> ${intentLabel}</p>
    <p><strong>Email:</strong> ${escapeHtml(userData.email)}</p>
    <p><strong>Plan:</strong> ${escapeHtml(userData.plan_label)}</p>
    ${buildPaymentPreferenceHtml(userData)}
    ${buildAmountDueHtml(userData.amount_due)}
    ${ctaHtml}

    <h2>User Information</h2>
    <ul>
      <li>User ID: ${escapeHtml(userData.user_id)}</li>
      <li>Username: ${displayOrNa(userData.user_name)}</li>
      <li>Email: ${escapeHtml(userData.email)}</li>
      <li>Email for Practical GLUE Communication: ${displayOrNa(userData.glue_communication_email)}</li>
      <li>Phone Numbers: ${
        userData.phone_numbers?.length
          ? userData.phone_numbers.map(escapeHtml).join(", ")
          : "N/A"
      }</li>
      <li>Social Media: ${socialMedia}</li>
      <li>Visible Emails: ${
        userData.visible_emails?.length
          ? userData.visible_emails.map(escapeHtml).join(", ")
          : "N/A"
      }</li>
      <li>Visible Websites: ${
        userData.visible_websites?.length
          ? userData.visible_websites.map(escapeHtml).join(", ")
          : "N/A"
      }</li>
    </ul>

    ${buildPlanListHtml(userData)}

    <h2>Address Information</h2>
    <ul>
      <li>Formatted Address: ${displayOrNa(userData.formatted_address)}</li>
      <li>Latitude: ${userData.latitude ?? "N/A"}</li>
      <li>Longitude: ${userData.longitude ?? "N/A"}</li>
      <li>No Address: ${userData.no_address ? "Yes" : "No"}</li>
      <li>Exhibition Space Preference: ${displayOrNa(userData.exhibition_space_preference)}</li>
    </ul>

    <h2>Invoice Information</h2>
    <ul>
      <li>Company Name: ${escapeHtml(userData.invoice_company_name)}</li>
      <li>Address: ${escapeHtml(userData.invoice_address)}</li>
      <li>City: ${escapeHtml(userData.invoice_city)}</li>
      <li>Zip Code: ${escapeHtml(userData.invoice_zip_code)}</li>
      <li>Country: ${escapeHtml(userData.invoice_country)}</li>
      <li>Extra Information: ${displayOrNa(userData.invoice_extra)}</li>
    </ul>

    <p>Please review and approve or reject this participant.</p>
    ${ctaHtml}
  `;

  await sendEmail(
    isUpgrade ? "Participant Upgrade Request" : "New Participant Registration",
    htmlContent,
  );
}

export async function sendModeratorReactivationNotification(
  userData: ModeratorReactivationNotificationData,
) {
  const ctaHtml = buildReviewCtaHtml(
    userData.review_url,
    "Review/ accept reactivation",
  );

  const htmlContent = `
    <h1>Participant Reactivation Request</h1>
    <p>A participant has requested reactivation and requires approval.</p>
    <p><strong>Email:</strong> ${escapeHtml(userData.email)}</p>
    <p><strong>Name:</strong> ${displayOrNa(userData.user_name)}</p>
    <p><strong>Plan:</strong> ${escapeHtml(userData.plan_label)}</p>
    ${buildPaymentPreferenceHtml(userData)}
    ${buildAmountDueHtml(userData.amount_due)}
    ${ctaHtml}

    <h2>User Information</h2>
    <ul>
      <li>User ID: ${escapeHtml(userData.user_id)}</li>
      <li>Username: ${displayOrNa(userData.user_name)}</li>
      <li>Email: ${escapeHtml(userData.email)}</li>
      <li>Email for Practical GLUE Communication: ${displayOrNa(userData.glue_communication_email)}</li>
    </ul>

    ${buildPlanListHtml(userData)}

    <h2>Location &amp; Invoice Snapshot</h2>
    <ul>
      <li>Formatted Address: ${displayOrNa(userData.formatted_address)}</li>
      <li>Exhibition Space Preference: ${displayOrNa(userData.exhibition_space_preference)}</li>
      <li>Invoice Company: ${displayOrNa(userData.invoice_company_name)}</li>
      <li>Invoice City: ${displayOrNa(userData.invoice_city)}</li>
      <li>Invoice Country: ${displayOrNa(userData.invoice_country)}</li>
    </ul>

    <p>Open the participant profile in the dashboard for full reactivation notes and to accept or decline.</p>
    ${ctaHtml}
  `;

  await sendEmail("Participant Reactivation Request", htmlContent);
}

export async function sendModeratorAddonPurchaseNotification(
  notice: ModeratorAddonNotice,
) {
  const lineItems = notice.lines
    .map(
      (line) =>
        `<li>${escapeHtml(line.label)} × ${line.quantity} — ${line.unitPrice.toFixed(2)} each</li>`,
    )
    .join("");

  const htmlContent = `
    <h1>Add-on purchase paid</h1>
    <p>A participant paid for add-ons.</p>
    <ul>
      <li>Name: ${escapeHtml(notice.userName)}</li>
      <li>Email: ${displayOrNa(notice.email)}</li>
      <li>User ID: ${escapeHtml(notice.userId)}</li>
      <li>Add-ons total: ${escapeHtml(notice.totalLabel)}</li>
    </ul>
    <h2>Lines</h2>
    <ul>${lineItems}</ul>
    ${buildReviewCtaHtml(notice.reviewUrl, "Open in users admin")}
  `;

  await sendEmail("Add-on purchase paid", htmlContent);
}

export async function sendParticipantRegistrationEmail(userData: {
  email: string;
  user_name: string;
}) {
  try {
    const template = await getEmailTemplateWithFallback(
      "participant-registration",
    );
    const variables = {
      email: userData.email,
      user_name: userData.user_name,
    };
    const htmlContent = processEmailTemplate(template.html_content, variables);

    await resend.emails.send({
      from: `GLUE <${config.baseEmail}>`,
      to: userData.email,
      subject: replaceTemplateVariables(template.subject, variables),
      html: htmlContent,
    });
  } catch (error) {
    console.error("Error sending participant registration email:", error);
    // No lanzamos el error para que el registro no falle si el email falla
  }
}
