import { after, NextResponse } from "next/server";
import {
  participantApplicationSchema,
  participantApplicationWithAccountSchema,
  reactivationApplicationSchema,
} from "@/schemas/participationSchemas";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { generateUniqueSlug } from "@/utils/slugUtils";
import { getVisitorDisplayName } from "@/lib/visitor/display-name";
import { ensureVisitorDataForAuthUser } from "@/lib/visitor/ensure-visitor-data";
import { createVisitorToken } from "@/lib/visitor/create-visitor-token";
import {
  sendModeratorParticipantNotification,
  sendModeratorReactivationNotification,
  sendParticipantRegistrationEmail,
} from "@/lib/email";
import { config } from "@/config";
import type { AmountDue } from "@/lib/email/build-amount-due-html";
import { normalizePlanLimits } from "@/lib/plans/normalize-plan-limits";
import { persistApplicationOrder } from "@/lib/payments/persist-application-order";
import { resolvePaymentRegime } from "@/lib/payments/resolve-payment-regime";
import { revalidateParticipantVisibilityCaches } from "@/lib/participants/revalidate-participant-visibility-caches";
import { checkAuthUserExistsByEmail } from "@/lib/auth/check-email-exists";
import { EXISTING_ACCOUNT_APPLY_ERROR } from "@/lib/participate/existing-account-apply-error";
import { subscribeToNewsletterBestEffort } from "@/lib/newsletter/subscribe-to-mailchimp";

const PARTICIPANT_PLAN_TYPE = "participant" as const;

const buildParticipantReviewUrl = (userId: string) =>
  `${config.baseUrl}/dashboard/${userId}/participant-details`;

const amountDueFromPlan = (plan: {
  plan_label: string;
  plan_price: number | string;
  plan_currency: string;
}): AmountDue => {
  const planAmount = Number(plan.plan_price);
  return {
    currency: plan.plan_currency,
    planLabel: plan.plan_label,
    planAmount,
    addons: [],
    totalAmount: planAmount,
  };
};

const amountDueFromOrder = (
  plan: { plan_currency: string },
  order: {
    planLabel: string;
    planPrice: number;
    totalAmount: number;
    lines: { labelSnapshot: string; priceSnapshot: number; quantity: number }[];
  }
): AmountDue => ({
  currency: plan.plan_currency || "EUR",
  planLabel: order.planLabel,
  planAmount: order.planPrice,
  addons: order.lines.map((line) => ({
    label:
      line.quantity > 1
        ? `${line.labelSnapshot} × ${line.quantity}`
        : line.labelSnapshot,
    amount: line.priceSnapshot * line.quantity,
  })),
  totalAmount: order.totalAmount,
});

const ensureParticipantPlan = async (
  supabase: Awaited<ReturnType<typeof createClient>>,
  planId: string,
) => {
  const { data: plan, error } = await supabase
    .from("plans")
    .select(
      "plan_id, plan_type, plan_label, plan_price, plan_currency, is_participant_enabled, mollie_account_id, allows_invoice, allowed_addon_ids",
    )
    .eq("plan_id", planId)
    .maybeSingle();

  if (error || !plan?.is_participant_enabled) {
    return null;
  }

  return plan;
};

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const intent =
    typeof json === "object" &&
    json !== null &&
    "intent" in json &&
    typeof (json as { intent: string }).intent === "string"
      ? (json as { intent: string }).intent
      : "new";

  if (intent === "reactivation") {
    const parsed = reactivationApplicationSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = await createAdminClient();
    const { data: participantDetails } = await admin
      .from("participant_details")
      .select("user_id, is_active, status, reactivation_status")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!participantDetails) {
      return NextResponse.json(
        {
          error:
            "No participant profile found. Submit a new application instead.",
        },
        { status: 409 },
      );
    }

    if (participantDetails.is_active) {
      return NextResponse.json(
        {
          error:
            "You are already an active participant. Manage your profile from the dashboard.",
        },
        { status: 409 },
      );
    }

    if (participantDetails.status === "pending") {
      return NextResponse.json(
        {
          error:
            "Your participant application is still under review. Reactivation is not available yet.",
        },
        { status: 409 },
      );
    }

    if (participantDetails.reactivation_status === "pending") {
      return NextResponse.json(
        {
          error:
            "Your reactivation request is already pending review by administrators.",
        },
        { status: 409 },
      );
    }

    const plan = await ensureParticipantPlan(supabase, parsed.data.plan_id);
    if (!plan) {
      return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
    }

    const reactivationData = {
      ...parsed.data.reactivation,
      plan_type: PARTICIPANT_PLAN_TYPE,
      plan_label: plan.plan_label,
    };

    const { error: updateError } = await admin
      .from("participant_details")
      .update({
        reactivation_requested: true,
        reactivation_notes: reactivationData,
        reactivation_status: "pending",
        plan_id: parsed.data.plan_id,
        plan_type: PARTICIPANT_PLAN_TYPE,
      })
      .eq("user_id", user.id);

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    const reactivationLimits = normalizePlanLimits(plan);
    const orderResult = await persistApplicationOrder(admin, {
      userId: user.id,
      planId: plan.plan_id,
      plan: {
        label: plan.plan_label,
        price: Number(plan.plan_price),
        currency: plan.plan_currency,
        allowsInvoice: reactivationLimits.allows_invoice,
        allowedAddonIds: reactivationLimits.allowed_addon_ids,
      },
      addons: parsed.data.addons,
      requiresPoOrVendor: parsed.data.requires_po_or_vendor,
      billingDetails: parsed.data.billing_details,
      intent: "reactivation",
      mollieAccountId:
        typeof plan.mollie_account_id === "string" ? plan.mollie_account_id : null,
    });
    if (!orderResult.ok) {
      return NextResponse.json({ error: orderResult.error }, { status: 400 });
    }

    const { data: profile } = await admin
      .from("participant_details")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    const reactivation = parsed.data.reactivation;

    await sendModeratorReactivationNotification({
      user_id: user.id,
      user_name: profile?.display_name ?? user.email ?? "Unknown",
      email: user.email ?? reactivation.glue_communication_email ?? "N/A",
      plan_id: plan.plan_id,
      plan_type: PARTICIPANT_PLAN_TYPE,
      plan_label: plan.plan_label,
      plan_price: plan.plan_price,
      plan_currency: plan.plan_currency,
      amount_due: amountDueFromOrder(plan, orderResult.order),
      review_url: buildParticipantReviewUrl(user.id),
      payment_regime: resolvePaymentRegime(parsed.data.requires_po_or_vendor),
      billing_details: parsed.data.billing_details ?? null,
      invoice_company_name: reactivation.invoice_company_name,
      invoice_city: reactivation.invoice_city,
      invoice_country: reactivation.invoice_country,
      formatted_address: reactivation.formatted_address,
      exhibition_space_preference:
        reactivation.exhibition_space_preference ?? null,
      glue_communication_email: reactivation.glue_communication_email,
    });

    return NextResponse.json({ success: true });
  }

  const supabase = await createClient();
  let {
    data: { user },
  } = await supabase.auth.getUser();

  const needsAccount = !user;

  const parsed = needsAccount
    ? participantApplicationWithAccountSchema.safeParse(json)
    : participantApplicationSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;

  if (needsAccount) {
    const accountData = participantApplicationWithAccountSchema.parse(json);
    const admin = await createAdminClient();
    const normalizedEmail = accountData.email.toLowerCase();
    if (await checkAuthUserExistsByEmail(normalizedEmail)) {
      return NextResponse.json(
        { error: EXISTING_ACCOUNT_APPLY_ERROR },
        { status: 409 },
      );
    }

    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: accountData.password,
    });

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 });
    }
    if (!authData.user) {
      return NextResponse.json({ error: "Sign up failed" }, { status: 500 });
    }

    user = authData.user;

    const fullName = `${accountData.firstName} ${accountData.lastName}`.trim();
    const { data: existingVisitor } = await admin
      .from("visitor_data")
      .select("id")
      .eq("email", normalizedEmail)
      .maybeSingle();

    if (existingVisitor?.id) {
      const { error: visitorError } = await admin
        .from("visitor_data")
        .update({
          auth_user_id: user.id,
          first_name: accountData.firstName,
          last_name: accountData.lastName,
          email: normalizedEmail,
          full_name: fullName,
          birth_date: null,
          area_id: null,
        })
        .eq("id", existingVisitor.id);

      if (visitorError) {
        return NextResponse.json(
          { error: visitorError.message },
          { status: 500 },
        );
      }
    } else {
      const { error: visitorError } = await admin.from("visitor_data").insert({
        auth_user_id: user.id,
        first_name: accountData.firstName,
        last_name: accountData.lastName,
        email: normalizedEmail,
        full_name: fullName,
        birth_date: null,
        area_id: null,
        visitor_token: createVisitorToken(),
      });

      if (visitorError) {
        return NextResponse.json(
          { error: visitorError.message },
          { status: 500 },
        );
      }
    }

    if (accountData.newsletterSubscribe) {
      after(() =>
        subscribeToNewsletterBestEffort(
          {
            firstName: accountData.firstName,
            lastName: accountData.lastName,
            email: normalizedEmail,
          },
          "POST /api/participation/apply",
        ),
      );
    }
  }

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const plan = await ensureParticipantPlan(supabase, data.plan_id);
  if (!plan) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }

  const admin = await createAdminClient();
  const { data: visitorRow } = await admin
    .from("visitor_data")
    .select("first_name, last_name, display_name, full_name, email")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  const displayName = getVisitorDisplayName(visitorRow ?? {});
  const userEmail =
    user.email ?? visitorRow?.email ?? data.glue_communication_email;

  const { data: existingParticipant } = await admin
    .from("participant_details")
    .select("user_id, status, is_active, reactivation_status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingParticipant && data.intent === "upgrade") {
    if (!existingParticipant.is_active) {
      return NextResponse.json(
        {
          error:
            "Inactive participants must use the reactivation flow instead of upgrade.",
        },
        { status: 409 },
      );
    }

    if (existingParticipant.status === "pending") {
      return NextResponse.json(
        {
          error:
            "Your participant application is still under review. Upgrade is not available yet.",
        },
        { status: 409 },
      );
    }
  }

  if (
    existingParticipant &&
    data.intent === "new" &&
    existingParticipant.status !== "declined"
  ) {
    if (existingParticipant.status === "pending") {
      return NextResponse.json(
        {
          error:
            "Your participant application is already under review. Please wait for moderator approval.",
        },
        { status: 409 },
      );
    }

    if (!existingParticipant.is_active) {
      return NextResponse.json(
        {
          error:
            "You already have a participant profile. Use the reactivation flow if you need to re-subscribe.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        error:
          "You are already an active participant. Manage your profile from the dashboard.",
      },
      { status: 409 },
    );
  }

  const baseSlug = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const slug = await generateUniqueSlug(admin, baseSlug || user.id);

  const participantPayload = {
    user_id: user.id,
    short_description: null as string | null,
    description: null as string | null,
    slug,
    status: "pending",
    is_active: true,
    category: "standard",
    reactivation_requested: false,
    plan_id: data.plan_id,
    plan_type: PARTICIPANT_PLAN_TYPE,
    display_name: displayName,
    phone_numbers: data.phone_numbers ?? [],
    social_media: data.social_media ?? {},
    visible_emails: data.visible_emails ?? [],
    visible_websites: data.visible_websites ?? [],
    glue_communication_email: data.glue_communication_email,
    upgrade_requested: data.intent === "upgrade",
    upgrade_requested_plan_id: data.intent === "upgrade" ? data.plan_id : null,
    upgrade_requested_plan_type:
      data.intent === "upgrade" ? PARTICIPANT_PLAN_TYPE : null,
    upgrade_requested_at:
      data.intent === "upgrade" ? new Date().toISOString() : null,
  };

  if (existingParticipant) {
    const { error: updateError } = await admin
      .from("participant_details")
      .update(participantPayload)
      .eq("user_id", user.id);

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
  } else {
    const { error: insertError } = await admin
      .from("participant_details")
      .insert(participantPayload);

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
  }

  const invoicePayload = {
    user_id: user.id,
    invoice_company_name: data.invoice_company_name,
    invoice_zip_code: data.invoice_zip_code,
    invoice_address: data.invoice_address,
    invoice_country: data.invoice_country,
    invoice_city: data.invoice_city,
    invoice_extra: data.invoice_extra ?? null,
  };

  const mapPayload = {
    user_id: user.id,
    no_address: data.no_address,
    formatted_address: data.no_address ? null : data.formatted_address,
    latitude: data.no_address ? null : data.latitude,
    longitude: data.no_address ? null : data.longitude,
    exhibition_space_preference: data.exhibition_space_preference ?? null,
  };

  const [{ data: existingInvoice }, { data: existingMap }] = await Promise.all([
    admin
      .from("invoice_data")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle(),
    admin
      .from("map_info")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  await Promise.all([
    existingInvoice
      ? admin.from("invoice_data").update(invoicePayload).eq("user_id", user.id)
      : admin.from("invoice_data").insert(invoicePayload),
    existingMap
      ? admin.from("map_info").update(mapPayload).eq("user_id", user.id)
      : admin.from("map_info").insert(mapPayload),
  ]);

  let amountDue = amountDueFromPlan(plan);
  if (data.intent !== "upgrade") {
    const applicationLimits = normalizePlanLimits(plan);
    const orderResult = await persistApplicationOrder(admin, {
      userId: user.id,
      planId: plan.plan_id,
      plan: {
        label: plan.plan_label,
        price: Number(plan.plan_price),
        currency: plan.plan_currency,
        allowsInvoice: applicationLimits.allows_invoice,
        allowedAddonIds: applicationLimits.allowed_addon_ids,
      },
      addons: data.addons,
      requiresPoOrVendor: data.requires_po_or_vendor,
      billingDetails: data.billing_details,
      intent: "new",
      mollieAccountId:
        typeof plan.mollie_account_id === "string" ? plan.mollie_account_id : null,
    });
    if (!orderResult.ok) {
      return NextResponse.json({ error: orderResult.error }, { status: 400 });
    }
    amountDue = amountDueFromOrder(plan, orderResult.order);
  }

  const notificationIntent =
    data.intent === "upgrade" ? ("upgrade" as const) : ("new" as const);

  const notificationPayload: Parameters<
    typeof sendModeratorParticipantNotification
  >[0] = {
    user_id: user.id,
    user_name: displayName,
    email: userEmail ?? "N/A",
    intent: notificationIntent,
    plan_id: data.plan_id,
    plan_type: PARTICIPANT_PLAN_TYPE,
    plan_label: plan.plan_label,
    plan_price: plan.plan_price,
    plan_currency: plan.plan_currency,
    amount_due: amountDue,
    review_url: buildParticipantReviewUrl(user.id),
    payment_regime: resolvePaymentRegime(data.requires_po_or_vendor),
    billing_details: data.billing_details ?? null,
    invoice_company_name: data.invoice_company_name,
    invoice_address: data.invoice_address,
    invoice_city: data.invoice_city,
    invoice_zip_code: data.invoice_zip_code,
    invoice_country: data.invoice_country,
    invoice_extra: data.invoice_extra ?? undefined,
    formatted_address: data.formatted_address,
    latitude: data.latitude,
    longitude: data.longitude,
    no_address: data.no_address ?? undefined,
    exhibition_space_preference: data.exhibition_space_preference,
    phone_numbers: data.phone_numbers ?? undefined,
    social_media: data.social_media as Record<string, string> | undefined,
    visible_emails: data.visible_emails ?? undefined,
    glue_communication_email: data.glue_communication_email,
    visible_websites: data.visible_websites ?? undefined,
  };

  const participantEmailPromise = userEmail
    ? sendParticipantRegistrationEmail({
        email: userEmail,
        user_name: displayName,
      })
    : Promise.resolve();

  await Promise.all([
    sendModeratorParticipantNotification(notificationPayload),
    participantEmailPromise,
    ensureVisitorDataForAuthUser(
      user.id,
      {
        email: userEmail,
        displayName,
        userName: displayName,
      },
      user.email ?? userEmail,
    ),
    revalidateParticipantVisibilityCaches(admin),
  ]);

  return NextResponse.json({ success: true, userId: user.id });
}
