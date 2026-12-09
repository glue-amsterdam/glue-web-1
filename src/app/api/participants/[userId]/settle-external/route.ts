import { config } from "@/config";
import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
import { markExternalPaymentSettled } from "@/lib/payments/approve-participant";
import { sendPaymentEmail } from "@/lib/payments/send-payment-email";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
import { revalidateParticipantVisibilityCaches } from "@/lib/participants/revalidate-participant-visibility-caches";
import { requirePlatformMod } from "@/lib/permissions/require-platform-mod";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { NextResponse } from "next/server";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const mod = await requirePlatformMod();
  if (!mod.ok) return mod.response;

  const { userId } = await params;
  const admin = await createAdminClient();

  try {
    const result = await markExternalPaymentSettled(
      createSupabasePaymentStore(admin),
      createMolliePaymentLinkCreator(),
      { userId, baseUrl: config.baseUrl }
    );
    await sendPaymentEmail(result.email);
    if (result.activated) {
      await revalidateParticipantVisibilityCaches(admin);
    }
    return NextResponse.json({
      success: true,
      paymentStatus: result.order.payment_status,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not mark the outside payment",
      },
      { status: 400 }
    );
  }
}
