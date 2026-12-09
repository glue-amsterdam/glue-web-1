import { createMolliePaymentLinkCreator } from "@/lib/mollie/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  archiveTourPayments,
  type ArchiveTourPaymentsOptions,
} from "@/lib/tour/archive-tour-payments";

export const archiveCurrentTourPayments = (
  admin: SupabaseClient,
  options?: ArchiveTourPaymentsOptions
) => {
  const links = createMolliePaymentLinkCreator();
  return archiveTourPayments(
    admin,
    async (paymentLinkId, accountId) => {
      if (!links.archive) return;
      await links.archive(paymentLinkId, accountId);
    },
    options
  );
};
