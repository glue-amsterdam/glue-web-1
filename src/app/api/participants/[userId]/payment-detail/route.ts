import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
import { setMolliePaymentDetail } from "@/lib/payments/approve-participant";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
import { requirePlatformMod } from "@/lib/permissions/require-platform-mod";
import { paymentDetailRequestSchema } from "@/schemas/paymentSchemas";
import { createAdminClient } from "@/utils/supabase/adminClient";
import { NextResponse } from "next/server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const mod = await requirePlatformMod();
  if (!mod.ok) return mod.response;

  const { userId } = await params;
  const parsed = paymentDetailRequestSchema.safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invoice number is too long" },
      { status: 400 }
    );
  }

  try {
    const order = await setMolliePaymentDetail(
      createSupabasePaymentStore(await createAdminClient()),
      createMolliePaymentLinkCreator(),
      { userId, mollieDetail: parsed.data.mollieDetail }
    );
    return NextResponse.json({
      success: true,
      mollieDetail: order.mollie_detail,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not save the invoice number",
      },
      { status: 400 }
    );
  }
}
