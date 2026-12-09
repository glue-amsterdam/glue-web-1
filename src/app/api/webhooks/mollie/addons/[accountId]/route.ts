import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { config } from "@/config";
import { createSupabaseAddonOrderStore } from "@/lib/addons/addon-order-store";
import { processAddonWebhook } from "@/lib/addons/process-addon-webhook";
import { sendModeratorAddonPurchaseNotification } from "@/lib/email";
import { isMollieAccountId } from "@/lib/mollie/accounts";
import { readMolliePayment, readMolliePaymentLink } from "@/lib/mollie/client";
import { sendPaymentEmail } from "@/lib/payments/send-payment-email";
import { createAdminClient } from "@/utils/supabase/adminClient";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ accountId: string }> }
) {
  const { accountId } = await params;
  if (!isMollieAccountId(accountId)) {
    return new NextResponse("ok", { status: 200 });
  }

  const body = await request.text();
  const paymentId = new URLSearchParams(body).get("id") ?? "";
  if (!paymentId.startsWith("tr_") && !paymentId.startsWith("pl_")) {
    return new NextResponse("ok", { status: 200 });
  }

  try {
    const admin = await createAdminClient();
    const outcome = await processAddonWebhook(
      createSupabaseAddonOrderStore(admin),
      {
        getPayment: (id) => readMolliePayment(id, accountId),
        getPaymentLink: (id) => readMolliePaymentLink(id, accountId),
      },
      {
        paymentId,
        accountId,
        baseUrl: config.baseUrl,
        adminEmails: (config.adminEmails ?? "")
          .split(",")
          .map((email) => email.trim())
          .filter(Boolean),
      }
    );
    await sendPaymentEmail(outcome.participantEmail);
    await sendPaymentEmail(outcome.refundAlert);
    if (outcome.modNotice) {
      await sendModeratorAddonPurchaseNotification(outcome.modNotice);
    }
    if (outcome.userId) {
      revalidatePath(`/dashboard/${outcome.userId}/add-ons`);
    }
    return new NextResponse("ok", { status: 200 });
  } catch (error) {
    console.error("mollie addon webhook:", error);
    return new NextResponse("retry", { status: 500 });
  }
}
