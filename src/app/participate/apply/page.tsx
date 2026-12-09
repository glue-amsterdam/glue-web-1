import { redirect } from "next/navigation";
import { ParticipationWizard } from "@/app/participate/apply/participation-wizard";
import { participateApplyMetadata } from "@/lib/metadata";
import { parseEmailParam } from "@/lib/auth/post-auth-redirect";
import { getParticipationEligibility } from "@/lib/participate/get-participation-eligibility";
import { getParticipationFormContext } from "@/lib/participate/get-participation-form-context";
import { getPlanByIdForApply } from "@/lib/participate/get-plan-by-id";
import { createPublicSupabaseClient } from "@/utils/supabase/public";
import { getCachedTerms } from "@/lib/terms/get-cached-terms";
import { toMediaUrl } from "@/lib/media/media-url";
import type { Metadata } from "next";

export const metadata: Metadata = participateApplyMetadata;

type PageProps = {
  searchParams: Promise<{
    planId?: string;
    intent?: string;
    email?: string;
  }>;
};

export default async function ParticipateApplyPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const planId = params.planId?.trim();
  const emailSearchParams = new URLSearchParams();
  if (params.email) {
    emailSearchParams.set("email", params.email);
  }
  const prefilledEmail = parseEmailParam(emailSearchParams);

  if (!planId) {
    redirect("/participate#plans-selection-section");
  }

  const eligibility = await getParticipationEligibility(params.intent);

  if (!eligibility.canApply) {
    redirect(eligibility.dashboardHref ?? eligibility.participateBackHref);
  }

  const plan = await getPlanByIdForApply(planId);
  if (!plan) {
    redirect(eligibility.participateBackHref);
  }

  const [termsBlock, formContext, addonResult] = await Promise.all([
    getCachedTerms(),
    getParticipationFormContext(eligibility.resolvedIntent),
    createPublicSupabaseClient()
      .from("participation_addons")
      .select("id, label, description, price, currency, max_quantity, image_url")
      .eq("is_enabled", true)
      .order("order_by"),
  ]);
  const allowedAddonIds = new Set(plan.allowed_addon_ids);
  const addons = addonResult.error
    ? []
    : (addonResult.data ?? [])
        .filter((addon) => allowedAddonIds.has(String(addon.id)))
        .map((addon) => ({
          id: String(addon.id),
          label: String(addon.label),
          description: String(addon.description ?? ""),
          price: Number(addon.price),
          currency: String(addon.currency ?? "EUR"),
          max_quantity:
            addon.max_quantity == null ? null : Number(addon.max_quantity),
          image_url: addon.image_url
            ? toMediaUrl(String(addon.image_url)) ?? null
            : null,
        }));

  if (
    eligibility.resolvedIntent === "reactivation" &&
    !formContext.isAuthenticated
  ) {
    redirect(eligibility.participateBackHref);
  }

  return (
    <main id="participate-apply-page">
      <ParticipationWizard
        plan={plan}
        formContext={formContext}
        participateBackHref={eligibility.participateBackHref}
        termsContent={termsBlock.content}
        prefilledEmail={prefilledEmail}
        addons={addons}
      />
    </main>
  );
}
