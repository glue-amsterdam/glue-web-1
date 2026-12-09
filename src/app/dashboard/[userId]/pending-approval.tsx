import type { ParticipantAccess } from "@/lib/payments/resolve-participant-access";

type ParticipantRequestPendingBannerProps = {
  userName?: string;
  access?: ParticipantAccess;
  settlementChannel?: "mollie" | "external" | null;
  confirmingPayment?: boolean;
};

const copyForAccess = (
  access: ParticipantAccess | undefined,
  confirmingPayment: boolean,
  settlementChannel: "mollie" | "external" | null
): string => {
  if (
    confirmingPayment &&
    (access === "awaiting_payment" || access === "awaiting_invoice")
  ) {
    return "We are confirming your payment. This page updates once Mollie reports it.";
  }
  if (access === "awaiting_payment") {
    return "Your application is approved. Complete the payment to unlock your participant dashboard.";
  }
  if (access === "awaiting_invoice" && settlementChannel === "external") {
    return "Your application is approved. Payment will be confirmed once it has been arranged outside Mollie.";
  }
  if (access === "awaiting_invoice") {
    return "Your application is approved. We are preparing your invoice. Payment opens once it has been sent.";
  }
  if (access === "inactive") {
    return "This year's tour is closed for your profile. Request participation again when applications open.";
  }
  return "We're reviewing your application. A moderator will approve it soon. You can complete your visitor profile in the meantime.";
};

const ParticipantRequestPendingBanner = ({
  userName,
  access,
  settlementChannel = null,
  confirmingPayment = false,
}: ParticipantRequestPendingBannerProps) => {
  return (
    <div
      className="rounded-md border border-yellow-300 bg-yellow-50 p-4 text-yellow-800 mini-padding mb-4"
      role={confirmingPayment ? "status" : "alert"}
      data-testid="participant-access-banner"
    >
      <p className="font-bold">
        {confirmingPayment &&
        (access === "awaiting_payment" || access === "awaiting_invoice")
          ? "Confirming payment"
          : "Participant access is limited"}
      </p>
      <p className="text-sm">
        {userName ? `Hello ${userName}, ` : ""}
        {copyForAccess(access, confirmingPayment, settlementChannel)}
      </p>
    </div>
  );
};

export default ParticipantRequestPendingBanner;
