export type EmailTemplateVariable = {
  name: string;
  description: string;
  /** Sample used in test emails. A leading slash is joined to the site base URL. */
  example: string;
};

export type EmailTemplateCatalogEntry = {
  slug: string;
  label: string;
  description: string;
  sent: boolean;
  color: string;
  variables: EmailTemplateVariable[];
};

const userName: EmailTemplateVariable = {
  name: "user_name",
  description: "Participant display name. Falls back to their email.",
  example: "Test User",
};

const email: EmailTemplateVariable = {
  name: "email",
  description: "Participant email address.",
  example: "person@example.com",
};

const amount: EmailTemplateVariable = {
  name: "amount",
  description: "Order total with currency, such as EUR 10.00.",
  example: "EUR 10.00",
};

const invoiceEmail: EmailTemplateVariable = {
  name: "invoice_email",
  description:
    "Invoice email on the order. Uses the participant email when the order has none.",
  example: "invoice@example.com",
};

const participantDashboard: EmailTemplateVariable = {
  name: "dashboard_url",
  description: "Link to the participant dashboard.",
  example: "/dashboard/test-user/participant-details",
};

const paymentUrl: EmailTemplateVariable = {
  name: "payment_url",
  description: "Mollie checkout link.",
  example: "https://payment-links.mollie.com/payment/test",
};

const confirmedVariables: EmailTemplateVariable[] = [
  userName,
  email,
  amount,
  participantDashboard,
  invoiceEmail,
];

export const EMAIL_TEMPLATE_CATALOG: EmailTemplateCatalogEntry[] = [
  {
    slug: "participant-accepted",
    label: "Payment confirmed",
    description: "Sent when a participation payment is confirmed",
    sent: true,
    color: "bg-green-500",
    variables: confirmedVariables,
  },
  {
    slug: "participant-approved-payment",
    label: "Approved — payment link",
    description: "Sent on approval when the participant pays by link",
    sent: true,
    color: "bg-emerald-600",
    variables: [userName, email, amount, paymentUrl, invoiceEmail, participantDashboard],
  },
  {
    slug: "participant-approved-invoice",
    label: "Approved — invoice",
    description: "Sent on approval when the participant pays by invoice",
    sent: true,
    color: "bg-sky-600",
    variables: [userName, email, amount, invoiceEmail, participantDashboard],
  },
  {
    slug: "participant-approved-external",
    label: "Approved — outside payment",
    description:
      "Sent on approval when payment will be arranged outside Mollie",
    sent: true,
    color: "bg-teal-600",
    variables: [userName, email, participantDashboard],
  },
  {
    slug: "participant-payment-link",
    label: "Payment link",
    description: "Sent when an invoice payment link is enabled or resent",
    sent: true,
    color: "bg-indigo-500",
    variables: [userName, email, amount, paymentUrl],
  },
  {
    slug: "participant-reactivated",
    label: "Participant reactivated",
    description: "Sent when a reactivation payment is confirmed",
    sent: true,
    color: "bg-blue-500",
    variables: confirmedVariables,
  },
  {
    slug: "participant-registration",
    label: "Participant registration",
    description: "Sent when a new participant completes registration",
    sent: true,
    color: "bg-orange-500",
    variables: [email, userName],
  },
  {
    slug: "password-reset",
    label: "Password reset",
    description: "Sent when a user requests a password reset",
    sent: true,
    color: "bg-amber-500",
    variables: [
      email,
      userName,
      {
        name: "reset_link",
        description: "One-time link to set a new password.",
        example: "/reset-password?token=test-token-placeholder",
      },
    ],
  },
  {
    slug: "addon-payment-confirmed",
    label: "Add-on payment confirmed",
    description: "Sent when an add-on purchase is paid",
    sent: true,
    color: "bg-teal-600",
    variables: [
      userName,
      email,
      {
        name: "amount",
        description: "Add-on total with currency, such as EUR 10.00.",
        example: "EUR 10.00",
      },
      {
        name: "dashboard_url",
        description: "Link to the participant add-ons page.",
        example: "/dashboard/test-user/add-ons",
      },
    ],
  },
  {
    slug: "participant-payment-needs-refund",
    label: "Payment needs refund",
    description: "Sent to admins when a payment arrives for a canceled order",
    sent: true,
    color: "bg-red-500",
    variables: [
      {
        name: "user_name",
        description: "User id of the canceled order, not the display name.",
        example: "user-test-id",
      },
      amount,
      {
        name: "payment_url",
        description: "Mollie payment id, not a checkout link.",
        example: "tr_testpayment",
      },
    ],
  },
  {
    slug: "participant-payment-confirmed",
    label: "Profile unlocked",
    description:
      "Sent when a moderator unlocks a profile after an outside payment",
    sent: true,
    color: "bg-green-600",
    variables: [userName, participantDashboard],
  },
  {
    slug: "upgrade-request-accepted",
    label: "Upgrade request accepted",
    description: "Not sent. No current flow uses this template.",
    sent: false,
    color: "bg-purple-500",
    variables: [],
  },
];

const catalogBySlug = new Map(
  EMAIL_TEMPLATE_CATALOG.map((entry) => [entry.slug, entry])
);

export const getEmailTemplateCatalogEntry = (
  slug: string
): EmailTemplateCatalogEntry | null => catalogBySlug.get(slug) ?? null;

export const buildEmailTemplateSampleVariables = (
  slug: string,
  input: { email: string; baseUrl: string }
): Record<string, string> => {
  const entry = getEmailTemplateCatalogEntry(slug);
  if (!entry?.sent) return {};

  const baseUrl = input.baseUrl.replace(/\/$/, "");
  const variables: Record<string, string> = {};

  for (const variable of entry.variables) {
    if (variable.name === "email") {
      variables.email = input.email;
      continue;
    }
    variables[variable.name] = variable.example.startsWith("/")
      ? `${baseUrl}${variable.example}`
      : variable.example;
  }

  return variables;
};

const collectPlaceholderNames = (value: string, pattern: RegExp): string[] => {
  const names: string[] = [];
  for (const match of value.matchAll(pattern)) {
    const name = (match[1] ?? "").replace(/<[^>]+>/g, "").trim();
    if (name) names.push(name);
  }
  return names;
};

export const extractTemplateVariableNames = (value: string): string[] => {
  const names = new Set<string>([
    ...collectPlaceholderNames(value, /\{\{([\s\S]*?)\}\}/g),
    ...collectPlaceholderNames(value, /&#123;&#123;([\s\S]*?)&#125;&#125;/g),
  ]);
  return [...names];
};

export const findUnknownTemplateVariables = (
  slug: string,
  ...parts: string[]
): string[] => {
  const allowed = new Set(
    (getEmailTemplateCatalogEntry(slug)?.variables ?? []).map(
      (variable) => variable.name
    )
  );
  const unknown = new Set<string>();

  for (const part of parts) {
    for (const name of extractTemplateVariableNames(part)) {
      if (!allowed.has(name)) unknown.add(name);
    }
  }

  return [...unknown];
};
