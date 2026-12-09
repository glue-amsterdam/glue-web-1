import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";

const OPEN_PAYMENT_STATUS_SET = new Set<string>(OPEN_PAYMENT_STATUSES);

export type AdminUserAttentionInput = {
  participantStatus?: string;
  participantReactivationRequested?: boolean;
  participantReactivationStatus?: string | null;
  paymentStatus?: string | null;
  addonsPendingCount?: number;
  isAuthOnly: boolean;
};

export const resolveAdminUserActivityRank = (
  candidate: AdminUserAttentionInput
): number => {
  if (candidate.participantStatus === "pending") return 0;
  if (
    candidate.participantReactivationRequested &&
    candidate.participantReactivationStatus === "pending"
  ) {
    return 1;
  }
  if (
    candidate.paymentStatus &&
    OPEN_PAYMENT_STATUS_SET.has(candidate.paymentStatus)
  ) {
    return 2;
  }
  if ((candidate.addonsPendingCount ?? 0) > 0) return 3;
  if (!candidate.isAuthOnly) return 4;
  return 5;
};
