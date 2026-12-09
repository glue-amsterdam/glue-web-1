import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { config } from "@/config";
import { sendModeratorAddonPurchaseNotification } from "@/lib/email";
import { isMollieAccountId } from "@/lib/mollie/accounts";
import { readMolliePayment, readMolliePaymentLink } from "@/lib/mollie/client";
import { processMollieWebhook } from "@/lib/payments/process-mollie-webhook";
import { sendPaymentEmail } from "@/lib/payments/send-payment-email";
import { createSupabasePaymentStore } from "@/lib/payments/supabase-payment-store";
import { revalidateParticipantVisibilityCaches } from "@/lib/participants/revalidate-participant-visibility-caches";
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
    const outcome = await processMollieWebhook(
      createSupabasePaymentStore(admin),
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
    await sendPaymentEmail(outcome.email);
    await sendPaymentEmail(outcome.adminAlert);
    if (outcome.modAddonNotice) {
      await sendModeratorAddonPurchaseNotification(outcome.modAddonNotice);
    }
    if (outcome.activated && outcome.userId) {
      await revalidateParticipantVisibilityCaches(admin);
      revalidatePath(`/dashboard/${outcome.userId}/payment`);
      revalidatePath(`/dashboard/${outcome.userId}/participant-details`);
    }
    return new NextResponse("ok", { status: 200 });
  } catch (error) {
    console.error("mollie webhook:", error);
    return new NextResponse("retry", { status: 500 });
  }
}
