import { enableParticipantPayment } from "@/lib/payments/approve-participant";
import { sendPaymentEmail } from "@/lib/payments/send-payment-email";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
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
  try {
    const result = await enableParticipantPayment(
      createSupabasePaymentStore(await createAdminClient()),
      createMolliePaymentLinkCreator(),
      { userId }
    );
    await sendPaymentEmail(result.email);
    return NextResponse.json({
      success: true,
      paymentUrl: result.order.mollie_payment_link_url,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not enable payment" },
      { status: 400 }
    );
  }
}
