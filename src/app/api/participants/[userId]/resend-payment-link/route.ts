import { resendParticipantPaymentLink } from "@/lib/payments/approve-participant";
import { sendPaymentEmail } from "@/lib/payments/send-payment-email";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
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
    const email = await resendParticipantPaymentLink(
      createSupabasePaymentStore(await createAdminClient()),
      { userId }
    );
    await sendPaymentEmail(email);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not resend the link" },
      { status: 400 }
    );
  }
}
