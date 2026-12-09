import type { PaymentStatus } from "@/schemas/paymentSchemas";
import {
  isOpenPaymentStatus,
} from "@/lib/payments/payment-status-transitions";

export type ParticipantAccess =
  | "full"
  | "pending_review"
  | "awaiting_invoice"
  | "awaiting_payment"
  | "inactive"
  | "declined";

export const LIMITED_DASHBOARD_SEGMENTS = ["visitor-data", "payment"] as const;

export const resolveParticipantAccess = ({
  participantStatus,
  isActive,
  latestOrderStatus,
  isMod,
}: {
  participantStatus: string | null;
  isActive: boolean;
  latestOrderStatus: PaymentStatus | null;
  isMod: boolean;
}): ParticipantAccess => {
  if (isMod) return "full";
  if (participantStatus === "declined") return "declined";
  if (participantStatus !== "accepted") return "pending_review";

  if (!isActive) {
    if (latestOrderStatus && isOpenPaymentStatus(latestOrderStatus)) {
      return accessForOpenStatus(latestOrderStatus);
    }
    return "inactive";
  }

  if (latestOrderStatus === "paid" || latestOrderStatus === "waived") {
    return "full";
  }

  if (latestOrderStatus && isOpenPaymentStatus(latestOrderStatus)) {
    return accessForOpenStatus(latestOrderStatus);
  }

  return "awaiting_payment";
};

const accessForOpenStatus = (status: PaymentStatus): ParticipantAccess => {
  if (status === "awaiting_invoice") return "awaiting_invoice";
  if (status === "awaiting_payment") return "awaiting_payment";
  return "pending_review";
};

export const isDashboardRouteAllowed = (
  segment: string,
  access: ParticipantAccess
): boolean => {
  if (access === "full") return true;
  return (LIMITED_DASHBOARD_SEGMENTS as readonly string[]).includes(segment);
};

/** Mollie redirect lands on participant-details before the webhook may mark paid. */
export const isMolliePaymentReturnHold = ({
  segment,
  access,
  returnParam,
}: {
  segment: string;
  access: ParticipantAccess;
  returnParam: string | null;
}): boolean =>
  returnParam === "1" &&
  segment === "participant-details" &&
  (access === "awaiting_payment" || access === "awaiting_invoice");

export const profileWriteError = (access: ParticipantAccess): string | null => {
  if (access === "full") return null;
  if (access === "awaiting_invoice") {
    return "Payment is waiting for the invoice";
  }
  if (access === "awaiting_payment") {
    return "Complete your payment before editing your profile";
  }
  if (access === "inactive") {
    return "Inactive participants cannot modify profile data";
  }
  return "Pending participants cannot modify profile data";
};

export const dashboardSegmentFromPathname = (
  pathname: string,
  userId: string
): string => {
  const prefix = `/dashboard/${userId}/`;
  if (!pathname.startsWith(prefix)) return "";
  return pathname.slice(prefix.length).split("/")[0] ?? "";
};
