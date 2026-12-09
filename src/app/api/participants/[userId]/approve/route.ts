import { config } from "@/config";
import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
import { approveParticipant } from "@/lib/payments/approve-participant";
import { sendPaymentEmail } from "@/lib/payments/send-payment-email";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
import { revalidateParticipantVisibilityCaches } from "@/lib/participants/revalidate-participant-visibility-caches";
import { requirePlatformMod } from "@/lib/permissions/require-platform-mod";
import { approvalRequestSchema } from "@/schemas/paymentSchemas";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { NextResponse } from "next/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const mod = await requirePlatformMod();
  if (!mod.ok) return mod.response;

  const { userId } = await params;
  const admin = await createAdminClient();

  let sendEmail = true;
  let settlement: "mollie" | "external" | undefined;
  let discountPercent: number | undefined;
  let discountScope: string | undefined;
  let mollieDetail: string | null | undefined;
  try {
    const json = await request.json();
    const parsed = approvalRequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Check the discount, payment choice, and invoice number" },
        { status: 400 }
      );
    }
    if (typeof parsed.data.sendEmail === "boolean") {
      sendEmail = parsed.data.sendEmail;
    }
    settlement = parsed.data.settlement;
    discountPercent = parsed.data.discountPercent;
    discountScope = parsed.data.discountScope;
    mollieDetail = parsed.data.mollieDetail;
  } catch {
    // Empty or non-JSON body keeps the default (send email, no discount).
  }

  try {
    const result = await approveParticipant(
      createSupabasePaymentStore(admin),
      createMolliePaymentLinkCreator(),
      {
        userId,
        baseUrl: config.baseUrl,
        settlement,
        discountPercent,
        discountScope,
        mollieDetail,
      }
    );
    if (sendEmail) {
      await sendPaymentEmail(result.email);
    }
    if (result.activated) {
      await revalidateParticipantVisibilityCaches(admin);
    }
    return NextResponse.json({
      success: true,
      paymentStatus: result.order.payment_status,
      paymentUrl: result.order.mollie_payment_link_url,
      emailSent: sendEmail && Boolean(result.email),
    });
  } catch (error) {
    console.error("approve participant:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Approval failed" },
      { status: 400 }
    );
  }
}
