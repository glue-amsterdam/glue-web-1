"use server";

import type { PlanAdminInput, PlanType } from "@/schemas/plansSchema";
import { revalidateParticipatePlansCache } from "@/lib/participate/revalidate-participate-plans-cache";
import { normalizePlanLimits } from "@/lib/plans/normalize-plan-limits";
import { resolvePlanMollieAccountId } from "@/lib/mollie/accounts";
import { createClient } from "@/utils/supabase/server";

const mapPlanRow = (plan: PlanType): PlanType => ({
  ...plan,
  mollie_account_id: plan.mollie_account_id ?? null,
  ...normalizePlanLimits(plan),
});

const PARTICIPANT_PLAN_TYPE = "participant" as const;

export async function getPlans(): Promise<PlanType[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("plans")
    .select("*")
    .order("created_at");

  if (error) {
    console.error("Error fetching plans:", error);
    throw new Error("Failed to fetch plans");
  }

  return (data ?? []).map((plan) => mapPlanRow(plan as PlanType));
}

export async function updatePlanOrder(
  planId: string,
  newOrder: number,
  oldOrder: number
): Promise<void> {
  const supabase = await createClient();

  const { error } = await supabase.rpc("update_plan_order", {
    p_plan_id: planId,
    p_new_order: newOrder,
    p_old_order: oldOrder,
  });

  if (error) {
    console.error("Error updating plan order:", error);
    throw new Error("Failed to update plan order");
  }

  revalidateParticipatePlansCache();
}

export async function updatePlan(
  plan: Omit<PlanType, "plan_type">
): Promise<PlanType> {
  const supabase = await createClient();

  const mollieAccountId = resolvePlanMollieAccountId(
    plan.mollie_account_id,
    "update"
  );
  const { data, error } = await supabase
    .from("plans")
    .update({
      plan_label: plan.plan_label,
      plan_price: plan.plan_price,
      plan_currency: plan.plan_currency,
      currency_logo: plan.currency_logo,
      plan_description: plan.plan_description,
      plan_items: plan.plan_items,
      is_participant_enabled: plan.is_participant_enabled,
      plan_type: PARTICIPANT_PLAN_TYPE,
      plan_max_images: plan.plan_max_images,
      max_events: plan.max_events,
      allows_invoice: plan.allows_invoice,
      allowed_addon_ids: plan.allowed_addon_ids,
      mollie_account_id: mollieAccountId,
    })
    .eq("plan_id", plan.plan_id)
    .select()
    .single();

  if (error) {
    console.error("Error updating plan:", error);
    throw new Error("Failed to update plan");
  }

  revalidateParticipatePlansCache();

  return mapPlanRow(data as PlanType);
}

export async function deletePlan(planId: string): Promise<void> {
  const supabase = await createClient();

  const { error: deleteError } = await supabase
    .from("plans")
    .delete()
    .eq("plan_id", planId);

  if (deleteError) {
    console.error("Error deleting plan:", deleteError);
    throw new Error("Failed to delete plan");
  }

  const { error: updateError } = await supabase.rpc(
    "update_plan_order_after_delete"
  );

  if (updateError) {
    console.error("Error updating plan order:", updateError);
    throw new Error("Failed to update plan order after deletion");
  }

  revalidateParticipatePlansCache();
}

export async function createPlan(newPlan: PlanAdminInput): Promise<PlanType> {
  const supabase = await createClient();
  const mollieAccountId = resolvePlanMollieAccountId(
    newPlan.mollie_account_id,
    "create"
  );

  const { data: maxOrderData, error: maxOrderError } = await supabase
    .from("plans")
    .select("order_by")
    .order("order_by", { ascending: false })
    .limit(1);

  if (maxOrderError) {
    console.error("Error getting max order:", maxOrderError);
    throw new Error("Failed to create plan");
  }

  const newOrder = (maxOrderData[0]?.order_by || 0) + 1;

  const { data, error } = await supabase
    .from("plans")
    .insert({
      ...newPlan,
      allows_invoice: newPlan.allows_invoice,
      allowed_addon_ids: newPlan.allowed_addon_ids,
      mollie_account_id: mollieAccountId,
      plan_type: PARTICIPANT_PLAN_TYPE,
      order_by: newOrder,
    })
    .select()
    .single();

  if (error) {
    console.error("Error creating plan:", error);
    throw new Error("Failed to create plan");
  }

  revalidateParticipatePlansCache();

  return mapPlanRow(data as PlanType);
}
