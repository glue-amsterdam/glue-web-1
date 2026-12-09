import { PaymentBfcacheRefresh } from "@/components/payments/checkout-return-refresh";
import { MolliePayButton } from "@/components/payments/mollie-pay-button";
import { StartTourRenewalButton } from "@/components/payments/start-tour-renewal-button";
import { getDashboardAuth } from "@/lib/dashboard/get-dashboard-auth";
import { getParticipantPaymentView } from "@/lib/payments/get-participant-payment-view";
import Link from "next/link";

const statusCopy = (
  status: string | null,
  settlementChannel: string | null
): string => {
  if (status === "paid" && settlementChannel === "external") {
    return "Your profile is unlocked.";
  }
  if (status === "awaiting_invoice" && settlementChannel === "external") {
    return "Payment will be confirmed";
  }
  const copy: Record<string, string> = {
    awaiting_approval: "Your application is in review.",
    awaiting_invoice:
      "We are preparing your invoice. Payment opens after it is sent.",
    awaiting_payment: "Your payment is ready.",
    paid: "Payment received. Your participant dashboard is unlocked.",
    waived: "No payment is due for this tour.",
    canceled: "This payment was canceled.",
  };
  return copy[status ?? ""] ?? "Payment status unavailable.";
};

export default async function ParticipantPaymentPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const auth = await getDashboardAuth(userId);
  const payment = await getParticipantPaymentView(auth.loggedInUserId);
  const canRenew =
    !payment &&
    auth.loggedInUserId === userId &&
    auth.isParticipant &&
    auth.participantStatus === "accepted" &&
    auth.is_active;

  return (
    <div className="mini-padding px-6 space-y-4 text-black flex flex-col items-center text-center">
      <PaymentBfcacheRefresh
        isAwaitingPayment={payment?.status === "awaiting_payment"}
      />
      <h1 className="title-text">Payment</h1>
      {!payment ? (
        <div className="space-y-3">
          <p>There is no payment for this tour yet.</p>
          {canRenew ? (
            <StartTourRenewalButton />
          ) : (
            <p>
              <Link href="/participate" className="underline">
                Apply to participate
              </Link>
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p data-testid="payment-status">
            {statusCopy(payment.status, payment.settlementChannel)}
          </p>
          <ul className="space-y-1">
            <li data-testid="payment-plan">
              {payment.planLabel}: {payment.currency}{" "}
              {payment.planAmount?.toFixed(2)}
            </li>
            {payment.addons.map((addon) => (
              <li key={addon.id || addon.label} data-testid="payment-addon">
                {addon.label}
                {addon.quantity > 1 ? ` × ${addon.quantity}` : ""} —{" "}
                {payment.currency}{" "}
                {(addon.price * addon.quantity).toFixed(2)}
              </li>
            ))}
            <li data-testid="payment-total">
              Total: {payment.currency} {payment.totalAmount?.toFixed(2)}
            </li>
          </ul>
          {payment.status === "awaiting_payment" && payment.paymentUrl ? (
            <MolliePayButton href={payment.paymentUrl} />
          ) : null}
        </div>
      )}
    </div>
  );
}
