"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const CHECKOUT_RETURN_POLL_MS = 2500;
const CHECKOUT_RETURN_POLL_LIMIT_MS = 60_000;

const useRefreshWhile = (active: boolean) => {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;

    const startedAt = Date.now();
    const intervalId = window.setInterval(() => {
      if (Date.now() - startedAt >= CHECKOUT_RETURN_POLL_LIMIT_MS) {
        window.clearInterval(intervalId);
        return;
      }
      router.refresh();
    }, CHECKOUT_RETURN_POLL_MS);

    return () => window.clearInterval(intervalId);
  }, [active, router]);
};

const useRestoredFromBfcache = () => {
  const router = useRouter();
  const [restoredFromCache, setRestoredFromCache] = useState(false);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setRestoredFromCache(true);
      router.refresh();
    };

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [router]);

  return restoredFromCache;
};

type AddonPaymentReturnRefreshProps = {
  isPaymentReturn: boolean;
  hasPendingAddonOrder: boolean;
};

export const AddonPaymentReturnRefresh = ({
  isPaymentReturn,
  hasPendingAddonOrder,
}: AddonPaymentReturnRefreshProps) => {
  const restoredFromCache = useRestoredFromBfcache();
  useRefreshWhile(
    hasPendingAddonOrder && (isPaymentReturn || restoredFromCache)
  );

  return null;
};

type PaymentBfcacheRefreshProps = {
  isAwaitingPayment: boolean;
};

export const PaymentBfcacheRefresh = ({
  isAwaitingPayment,
}: PaymentBfcacheRefreshProps) => {
  const restoredFromCache = useRestoredFromBfcache();
  useRefreshWhile(restoredFromCache && isAwaitingPayment);

  return null;
};
