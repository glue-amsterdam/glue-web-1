import { createClient } from "@supabase/supabase-js";
import { config } from "@/config";
import {
  processEmailTemplate,
  processImageTags,
  replaceTemplateVariables,
} from "@/lib/email/process-email-html";

export {
  processEmailTemplate,
  processImageTags,
  replaceTemplateVariables,
};

/**
 * Gets an email template from the database by slug
 * Falls back to default templates if not found in database
 */
export const getEmailTemplate = async (
  slug: string
): Promise<{ subject: string; html_content: string } | null> => {
  try {
    const supabase = createClient(
      config.supabaseUrl,
      process.env.SUPABASE_SERVICE_ROLE_KEY as string,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { data, error } = await supabase
      .from("email_templates")
      .select("subject, html_content")
      .eq("slug", slug)
      .single();

    if (error || !data) {
      console.warn(
        `Email template with slug "${slug}" not found in database, using fallback`
      );
      return null;
    }

    return {
      subject: data.subject,
      html_content: data.html_content,
    };
  } catch (error) {
    console.error(`Error fetching email template "${slug}":`, error);
    return null;
  }
};

/**
 * Gets all default email templates with their metadata
 */
export const getAllDefaultEmailTemplates = (): Record<
  string,
  {
    subject: string;
    html_content: string;
    description: string;
  }
> => {
  return {
    "participant-approved-external": {
      subject: "Your GLUE application is approved",
      html_content: `<p>Hi {{user_name}},</p><p>Your application is approved. Your profile stays limited until we unlock it.</p><p><a href="{{dashboard_url}}">Dashboard</a></p>`,
      description:
        "Sent on approval when payment will be arranged outside Mollie",
    },
    "participant-payment-confirmed": {
      subject: "Your GLUE profile is unlocked",
      html_content: `<p>Hi {{user_name}},</p><p>Your profile is unlocked.</p><p><a href="{{dashboard_url}}">Dashboard</a></p>`,
      description:
        "Sent when a moderator unlocks a profile after an outside payment",
    },
    "participant-accepted": {
      subject: "Your Participant Application Has Been Accepted",
      html_content: `<h1>Hello {{email}}</h1>
        <p>Congratulations! Your application to become a GLUE participant has been accepted.</p>
        <p>You can now start modifying your participant data and creating events.</p>
        <p>Log in to your account to get started!</p>`,
      description: "Sent when a participation payment is confirmed",
    },
    "participant-reactivated": {
      subject: "Your GLUE Account Has Been Reactivated",
      html_content: `<h1>Welcome back, {{user_name}}!</h1>
        <p>Your GLUE account has been successfully reactivated.</p>
        <p>You now have full access to all features and can start creating events and interacting with the community.</p>
        <p>Log in to your account to get started!</p>`,
      description: "Sent when a participant account is reactivated",
    },
    "upgrade-request-accepted": {
      subject: "Your Participant Application Has Been Accepted",
      html_content: `<h1>Hello {{email}}</h1>
        <p>Congratulations! Your application to become a GLUE participant has been accepted.</p>
        <p>You can now start modifying your participant data and creating events.</p>
        <p>Log in to your account to get started!</p>`,
      description:
        "Sent when a user's upgrade request to become a participant is accepted",
    },
    "participant-registration": {
      subject: "Your GLUE Participant Registration Has Been Received",
      html_content: `<h1>Hello {{user_name}}!</h1>
        <p>Thank you for registering as a GLUE participant!</p>
        <p>We have received your registration and a moderator will review your application shortly.</p>
        <p>You will receive an email notification once your application has been reviewed and approved.</p>
        <p>If you have any questions, please don't hesitate to contact us.</p>
        <p>Best regards,<br>The GLUE Team</p>`,
      description: "Sent when a new participant completes registration",
    },
    "password-reset": {
      subject: "Reset your password",
      html_content: `<h1>Hello {{user_name}}!</h1>
        <p>You requested a password reset for your GLUE account ({{email}}).</p>
        <p>Click the link below to set a new password:</p>
        <p><a href="{{reset_link}}">Reset your password</a></p>
        <p>If you did not request this, you can ignore this email.</p>
        <p>Best regards,<br>The GLUE Team</p>`,
      description: "Sent when a user requests a password reset",
    },
    "addon-payment-confirmed": {
      subject: "Your GLUE add-on purchase is confirmed",
      html_content: `<p>Hi {{user_name}},</p><p>Payment {{amount}} received.</p><p><a href="{{dashboard_url}}">View your add-ons</a></p>`,
      description: "Sent when an add-on purchase is paid",
    },
    "participant-payment-needs-refund": {
      subject: "GLUE payment needs a manual refund",
      html_content: `<p>A payment arrived for a canceled order. Payment {{payment_url}}, user {{user_name}}, amount {{amount}}.</p>`,
      description: "Sent to admins when a payment arrives for a canceled order",
    },
  };
};

/**
 * Gets default email templates (fallback)
 */
export const getDefaultEmailTemplate = (
  slug: string
): { subject: string; html_content: string } | null => {
  const allTemplates = getAllDefaultEmailTemplates();
  const template = allTemplates[slug];
  if (!template) return null;

  return {
    subject: template.subject,
    html_content: template.html_content,
  };
};

/**
 * Gets email template with fallback to defaults
 */
export const getEmailTemplateWithFallback = async (
  slug: string
): Promise<{ subject: string; html_content: string }> => {
  const dbTemplate = await getEmailTemplate(slug);
  if (dbTemplate) {
    return dbTemplate;
  }

  const defaultTemplate = getDefaultEmailTemplate(slug);
  if (defaultTemplate) {
    return defaultTemplate;
  }

  throw new Error(`No email template found for slug: ${slug}`);
};
