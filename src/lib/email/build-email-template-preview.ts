import {
  buildEmailTemplateSampleVariables,
} from "@/lib/email/email-template-catalog";
import {
  processEmailTemplate,
  replaceTemplateVariables,
  wrapEmailHtmlForPreview,
} from "@/lib/email/process-email-html";

export const EMAIL_TEMPLATE_PREVIEW_EMAIL = "preview@example.com";

export type EmailTemplatePreview = {
  subject: string;
  html: string;
};

export const buildEmailTemplatePreview = (input: {
  slug: string;
  subject: string;
  htmlContent: string;
  baseUrl: string;
  email?: string;
}): EmailTemplatePreview => {
  const variables = buildEmailTemplateSampleVariables(input.slug, {
    email: input.email ?? EMAIL_TEMPLATE_PREVIEW_EMAIL,
    baseUrl: input.baseUrl,
  });

  return {
    subject: replaceTemplateVariables(input.subject, variables),
    html: wrapEmailHtmlForPreview(
      processEmailTemplate(input.htmlContent, variables)
    ),
  };
};
