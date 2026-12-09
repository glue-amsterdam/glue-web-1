"use server";

import { revalidatePath } from "next/cache";
import { resolveAddonDeleteMode } from "@/lib/payments/resolve-addon-delete-mode";
import {
  addonAdminInputSchema,
  type AddonAdminInput,
  type ParticipationAddon,
} from "@/schemas/paymentSchemas";
import { getAdminSupabaseOrRedirect } from "@/lib/admin/get-admin-supabase";
import { deleteStoredMediaUrls } from "@/lib/admin/delete-stored-media-url";
import { resolveSharedPlanCurrency } from "@/lib/addons/resolve-plan-currency";
import { requirePlatformModerator } from "@/lib/permissions/require-platform-mod";

const mapAddon = (row: {
  id: string;
  label: string;
  description: string | null;
  price: number | string;
  currency: string;
  is_enabled: boolean;
  order_by: number;
  max_quantity?: number | null;
  image_url?: string | null;
}): ParticipationAddon => ({
  id: row.id,
  label: row.label,
  description: row.description ?? "",
  price: Number(row.price),
  currency: row.currency,
  is_enabled: row.is_enabled,
  order_by: row.order_by,
  max_quantity: row.max_quantity == null ? null : Number(row.max_quantity),
  image_url: row.image_url ?? null,
});

export const getPlanCurrency = async (): Promise<string> => {
  const supabase = await getAdminSupabaseOrRedirect();
  const { data, error } = await supabase.from("plans").select("plan_currency");
  if (error) throw new Error(error.message);
  return resolveSharedPlanCurrency(
    (data ?? []).map((plan) => plan.plan_currency)
  );
};

const withPlanCurrency = async (input: AddonAdminInput) => {
  const parsed = addonAdminInputSchema.parse(input);
  return { ...parsed, currency: await getPlanCurrency() };
};

export const getAddons = async (): Promise<ParticipationAddon[]> => {
  const supabase = await getAdminSupabaseOrRedirect();
  const { data, error } = await supabase
    .from("participation_addons")
    .select(
      "id, label, description, price, currency, is_enabled, order_by, max_quantity, image_url"
    )
    .order("order_by");
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapAddon);
};

export const createAddon = async (
  input: AddonAdminInput
): Promise<ParticipationAddon> => {
  const parsed = await withPlanCurrency(input);
  const supabase = await getAdminSupabaseOrRedirect();
  const { data: last } = await supabase
    .from("participation_addons")
    .select("order_by")
    .order("order_by", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("participation_addons")
    .insert({
      ...parsed,
      image_url: parsed.image_url ?? null,
      order_by: (last?.order_by ?? 0) + 1,
    })
    .select(
      "id, label, description, price, currency, is_enabled, order_by, max_quantity, image_url"
    )
    .single();
  if (error) throw new Error(error.message);
  return mapAddon(data);
};

export const updateAddon = async (id: string, input: AddonAdminInput) => {
  const parsed = await withPlanCurrency(input);
  const supabase = await getAdminSupabaseOrRedirect();
  const { error } = await supabase
    .from("participation_addons")
    .update({
      ...parsed,
      image_url: parsed.image_url ?? null,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  return { currency: parsed.currency };
};

const liveLineCount = async (
  supabase: Awaited<ReturnType<typeof getAdminSupabaseOrRedirect>>,
  addonId: string,
  lineTable: "participant_order_addons" | "addon_order_lines",
  orderTable: "participant_orders" | "addon_orders"
) => {
  const { data: lines, error } = await supabase
    .from(lineTable)
    .select("id, order_id")
    .eq("addon_id", addonId);
  if (error) throw new Error(error.message);

  const rows = lines ?? [];
  if (rows.length === 0) return { live: 0, archivedLineIds: [] as string[] };

  const orderIds = [...new Set(rows.map((row) => String(row.order_id)))];
  const { data: orders, error: ordersError } = await supabase
    .from(orderTable)
    .select("id, archived_at")
    .in("id", orderIds);
  if (ordersError) throw new Error(ordersError.message);

  const archivedOrderIds = new Set(
    (orders ?? [])
      .filter((order) => order.archived_at)
      .map((order) => String(order.id))
  );

  return {
    live: rows.filter((row) => !archivedOrderIds.has(String(row.order_id)))
      .length,
    archivedLineIds: rows
      .filter((row) => archivedOrderIds.has(String(row.order_id)))
      .map((row) => String(row.id)),
  };
};

const unlinkAddonFromPlans = async (
  supabase: Awaited<ReturnType<typeof getAdminSupabaseOrRedirect>>,
  addonId: string
) => {
  const { data: plans, error } = await supabase
    .from("plans")
    .select("plan_id, allowed_addon_ids")
    .contains("allowed_addon_ids", [addonId]);
  if (error) throw new Error(error.message);

  for (const plan of plans ?? []) {
    const allowed = Array.isArray(plan.allowed_addon_ids)
      ? plan.allowed_addon_ids.filter((id) => String(id) !== addonId)
      : [];
    const { error: updateError } = await supabase
      .from("plans")
      .update({ allowed_addon_ids: allowed })
      .eq("plan_id", plan.plan_id);
    if (updateError) throw new Error(updateError.message);
  }
};

export const deleteAddon = async (
  id: string
): Promise<{ mode: "soft" | "hard" }> => {
  const supabase = await getAdminSupabaseOrRedirect();
  const [applicationLines, shopLines] = await Promise.all([
    liveLineCount(
      supabase,
      id,
      "participant_order_addons",
      "participant_orders"
    ),
    liveLineCount(supabase, id, "addon_order_lines", "addon_orders"),
  ]);
  const hasLivePurchase = applicationLines.live + shopLines.live > 0;
  if (resolveAddonDeleteMode(hasLivePurchase) === "soft") {
    const { error } = await supabase
      .from("participation_addons")
      .update({ is_enabled: false })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return { mode: "soft" };
  }

  if (shopLines.archivedLineIds.length > 0) {
    const { error: detachError } = await supabase
      .from("addon_order_lines")
      .update({ addon_id: null })
      .in("id", shopLines.archivedLineIds);
    if (detachError) throw new Error(detachError.message);
  }

  const { data: existing } = await supabase
    .from("participation_addons")
    .select("image_url")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase
    .from("participation_addons")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);

  await unlinkAddonFromPlans(supabase, id);

  if (existing?.image_url) {
    await deleteStoredMediaUrls(supabase, [existing.image_url]);
  }
  return { mode: "hard" };
};

export const markAddonLineFulfilled = async (input: {
  source: string;
  lineId: string;
  fulfilled: boolean;
}) => {
  const source = input.source;
  const lineId = input.lineId.trim();
  const fulfilled = input.fulfilled;
  const table =
    source === "application"
      ? "participant_order_addons"
      : source === "addon_order"
        ? "addon_order_lines"
        : null;
  if (!table || !lineId) {
    return { ok: false as const, error: "Invalid line" };
  }

  const auth = await requirePlatformModerator();
  if (!auth.ok) return auth;

  const { data: purchase, error: lookupError } = await auth.admin
    .from("participant_addon_purchases")
    .select("user_id, status")
    .eq("line_id", lineId)
    .eq("source", source)
    .maybeSingle();
  if (lookupError) return { ok: false as const, error: lookupError.message };
  if (!purchase) return { ok: false as const, error: "Purchase not found" };
  if (purchase.status !== "paid") {
    return {
      ok: false as const,
      error: "Only paid purchases can be marked delivered",
    };
  }

  const { error } = await auth.admin
    .from(table)
    .update({
      fulfilled_at: fulfilled ? new Date().toISOString() : null,
      fulfilled_by: fulfilled ? auth.userId : null,
    })
    .eq("id", lineId);
  if (error) return { ok: false as const, error: error.message };

  revalidatePath(`/dashboard/${String(purchase.user_id)}/add-ons`);
  return { ok: true as const };
};
