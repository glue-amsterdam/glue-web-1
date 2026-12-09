"use client";

import ParticipantRequestPendingBanner from "@/app/dashboard/[userId]/pending-approval";
import {
  dashboardSegmentFromPathname,
  isDashboardRouteAllowed,
  isMolliePaymentReturnHold,
} from "@/lib/payments/resolve-participant-access";
import type { ParticipantAccess } from "@/lib/payments/resolve-participant-access";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

type DashboardPendingGateProps = {
  isPendingLimitedAccess: boolean;
  access: ParticipantAccess;
  settlementChannel?: "mollie" | "external" | null;
  displayName: string;
  targetUserId: string;
  children: React.ReactNode;
};

const PAYMENT_CONFIRM_POLL_MS = 2500;

const DashboardPendingGate = ({
  isPendingLimitedAccess,
  access,
  settlementChannel = null,
  displayName,
  targetUserId,
  children,
}: DashboardPendingGateProps) => {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();

  const segment = dashboardSegmentFromPathname(pathname, targetUserId);
  const returnParam = searchParams.get("return");
  const paymentReturnHold = isMolliePaymentReturnHold({
    segment,
    access,
    returnParam,
  });
  const isAllowedRoute =
    isDashboardRouteAllowed(segment, access) || paymentReturnHold;
  const paymentFallbackPath = `/dashboard/${targetUserId}/payment`;

  useEffect(() => {
    if (isPendingLimitedAccess && !isAllowedRoute) {
      router.replace(paymentFallbackPath);
    }
  }, [isPendingLimitedAccess, isAllowedRoute, router, paymentFallbackPath]);

  useEffect(() => {
    if (!paymentReturnHold) return;

    const intervalId = window.setInterval(() => {
      router.refresh();
    }, PAYMENT_CONFIRM_POLL_MS);

    return () => window.clearInterval(intervalId);
  }, [paymentReturnHold, router]);

  if (isPendingLimitedAccess && !isAllowedRoute) {
    return null;
  }

  if (paymentReturnHold) {
    return (
      <div className="mini-padding px-6">
        <ParticipantRequestPendingBanner
          userName={displayName}
          access={access}
          settlementChannel={settlementChannel}
          confirmingPayment
        />
      </div>
    );
  }

  if (isPendingLimitedAccess) {
    return (
      <div className="mini-padding px-6">
        <ParticipantRequestPendingBanner
          userName={displayName}
          access={access}
          settlementChannel={settlementChannel}
        />
        {children}
      </div>
    );
  }

  return <>{children}</>;
};

export default DashboardPendingGate;
