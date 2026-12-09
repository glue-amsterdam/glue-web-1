"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAddonOrderStore, readParticipantPlanLimits } from "@/lib/addons/addon-order-store";
import { cancelAddonOrder } from "@/lib/addons/cancel-addon-order";
import { createAddonOrder } from "@/lib/addons/create-addon-order";
import {
  listAddonPurchases,
  ownedAddonQuantities,
} from "@/lib/addons/addon-purchase";
import type { AddonLineInput } from "@/lib/addons/validate-addon-lines";
import { createAddonOrderPaymentLink } from "@/lib/mollie/client";
import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
import { requirePlatformModerator } from "@/lib/permissions/require-platform-mod";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/adminClient";

const currentUserId = async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
};

export const createAddonOrderAction = async (lines: AddonLineInput[]) => {
  const userId = await currentUserId();
  if (!userId) return { ok: false as const, error: "Unauthorized" };

  const admin = await createAdminClient();
  const [planLimits, purchases] = await Promise.all([
    readParticipantPlanLimits(admin, userId),
    listAddonPurchases(admin, userId),
  ]);
  const result = await createAddonOrder(
    createSupabaseAddonOrderStore(admin),
    createAddonOrderPaymentLink,
    {
      userId,
      lines,
      ownedByAddonId: ownedAddonQuantities(purchases),
      mollieAccountId: planLimits.mollieAccountId,
      allowedAddonIds: planLimits.allowedAddonIds,
    }
  );
  return result;
};

export const cancelAddonOrderAction = async (orderId: string) => {
  const userId = await currentUserId();
  if (!userId) return { ok: false as const, error: "Unauthorized" };

  const admin = await createAdminClient();
  const archiveLink = async (paymentLinkId: string, accountId: string | null) => {
    await createMolliePaymentLinkCreator().archive?.(paymentLinkId, accountId);
  };
  const result = await cancelAddonOrder(
    createSupabaseAddonOrderStore(admin),
    archiveLink,
    { orderId, actorUserId: userId }
  );
  if (result.ok) {
    revalidatePath(`/dashboard/${userId}/add-ons`);
  }
  return result;
};

export const cancelAddonOrderAsAdmin = async (orderId: string) => {
  if (!orderId) return { ok: false as const, error: "Invalid order" };

  const auth = await requirePlatformModerator();
  if (!auth.ok) return auth;

  const { data: order, error: lookupError } = await auth.admin
    .from("addon_orders")
    .select("user_id")
    .eq("id", orderId)
    .maybeSingle();
  if (lookupError) return { ok: false as const, error: lookupError.message };

  const archiveLink = async (paymentLinkId: string, accountId: string | null) => {
    await createMolliePaymentLinkCreator().archive?.(paymentLinkId, accountId);
  };
  const result = await cancelAddonOrder(
    createSupabaseAddonOrderStore(auth.admin),
    archiveLink,
    { orderId, actorUserId: null }
  );
  if (result.ok && order?.user_id) {
    revalidatePath(`/dashboard/${String(order.user_id)}/add-ons`);
  }
  return result;
};

export const getMyAddonPurchases = async () => {
  const userId = await currentUserId();
  if (!userId) return [];
  const admin = await createAdminClient();
  return listAddonPurchases(admin, userId);
};
