"use server";

import { revalidatePath } from "next/cache";
import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
import { startTourRenewal } from "@/lib/payments/start-tour-renewal";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { createClient } from "@/utils/supabase/server";

export const startTourRenewalAction = async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Unauthorized" };

  const admin = await createAdminClient();
  const result = await startTourRenewal(
    createSupabasePaymentStore(admin),
    createMolliePaymentLinkCreator(),
    { userId: user.id }
  );
  if (result.ok) {
    revalidatePath(`/dashboard/${user.id}/payment`);
  }
  return result;
};
