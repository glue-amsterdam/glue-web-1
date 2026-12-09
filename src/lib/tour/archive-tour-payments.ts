import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";
import type { SupabaseClient } from "@supabase/supabase-js";

const CHUNK_SIZE = 200;

export type TourOrderKind = "participant" | "addon";

export type TourOrderSnapshot = {
  id: string;
  kind: TourOrderKind;
  status: string;
  molliePaymentLinkId: string | null;
  mollieAccountId: string | null;
};

export type TourOrderArchiveUpdate = {
  id: string;
  kind: TourOrderKind;
  archivedAt: string;
  status?: "canceled";
  canceledAt?: string;
};

export type TourPaymentArchivePlan = {
  linkArchives: Array<{ paymentLinkId: string; accountId: string | null }>;
  updates: TourOrderArchiveUpdate[];
};

export type ArchiveTourPaymentsOptions = {
  createdAtOrBefore?: string;
};

export const isWithinArchiveCutoff = (
  createdAt: string,
  createdAtOrBefore?: string
) => {
  if (!createdAtOrBefore) return true;
  return new Date(createdAt).getTime() <= new Date(createdAtOrBefore).getTime();
};

const isOpenParticipantStatus = (status: string) =>
  OPEN_PAYMENT_STATUSES.includes(
    status as (typeof OPEN_PAYMENT_STATUSES)[number]
  );

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

export const planTourPaymentArchive = (
  orders: TourOrderSnapshot[],
  archivedAt: string
): TourPaymentArchivePlan => {
  const linkArchives: TourPaymentArchivePlan["linkArchives"] = [];
  const updates: TourOrderArchiveUpdate[] = [];

  for (const order of orders) {
    const open =
      order.kind === "participant"
        ? isOpenParticipantStatus(order.status)
        : order.status === "awaiting_payment";

    if (open && order.molliePaymentLinkId) {
      linkArchives.push({
        paymentLinkId: order.molliePaymentLinkId,
        accountId: order.mollieAccountId,
      });
    }

    if (open) {
      updates.push({
        id: order.id,
        kind: order.kind,
        archivedAt,
        status: "canceled",
        ...(order.kind === "addon" ? { canceledAt: archivedAt } : {}),
      });
      continue;
    }

    updates.push({
      id: order.id,
      kind: order.kind,
      archivedAt,
    });
  }

  return { linkArchives, updates };
};

const fetchPages = async <T>(
  load: (
    from: number,
    to: number
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> => {
  const rows: T[] = [];
  let from = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await load(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return rows;
};

const applyUpdates = async (
  admin: SupabaseClient,
  updates: TourOrderArchiveUpdate[]
) => {
  const participantCancels = updates.filter(
    (update) => update.kind === "participant" && update.status === "canceled"
  );
  const participantArchives = updates.filter(
    (update) => update.kind === "participant" && update.status !== "canceled"
  );
  const addonCancels = updates.filter(
    (update) => update.kind === "addon" && update.status === "canceled"
  );
  const addonArchives = updates.filter(
    (update) => update.kind === "addon" && update.status !== "canceled"
  );

  for (const ids of chunk(
    participantCancels.map((update) => update.id),
    CHUNK_SIZE
  )) {
    const archivedAt = participantCancels[0]?.archivedAt;
    const { error } = await admin
      .from("participant_orders")
      .update({ payment_status: "canceled", archived_at: archivedAt })
      .in("id", ids)
      .is("archived_at", null);
    if (error) throw error;
  }

  for (const ids of chunk(
    participantArchives.map((update) => update.id),
    CHUNK_SIZE
  )) {
    const archivedAt = participantArchives[0]?.archivedAt;
    const { error } = await admin
      .from("participant_orders")
      .update({ archived_at: archivedAt })
      .in("id", ids)
      .is("archived_at", null);
    if (error) throw error;
  }

  for (const ids of chunk(
    addonCancels.map((update) => update.id),
    CHUNK_SIZE
  )) {
    const archivedAt = addonCancels[0]?.archivedAt;
    const { error } = await admin
      .from("addon_orders")
      .update({
        status: "canceled",
        canceled_at: archivedAt,
        archived_at: archivedAt,
      })
      .in("id", ids)
      .is("archived_at", null);
    if (error) throw error;
  }

  for (const ids of chunk(
    addonArchives.map((update) => update.id),
    CHUNK_SIZE
  )) {
    const archivedAt = addonArchives[0]?.archivedAt;
    const { error } = await admin
      .from("addon_orders")
      .update({ archived_at: archivedAt })
      .in("id", ids)
      .is("archived_at", null);
    if (error) throw error;
  }
};

export const archiveTourPayments = async (
  admin: SupabaseClient,
  archiveLink: (
    paymentLinkId: string,
    accountId: string | null
  ) => Promise<void>,
  options?: ArchiveTourPaymentsOptions
) => {
  const createdAtOrBefore = options?.createdAtOrBefore;

  const [participantOrders, addonOrders] = await Promise.all([
    fetchPages<{
      id: string;
      created_at: string;
      payment_status: string;
      mollie_payment_link_id: string | null;
      mollie_account_id: string | null;
    }>(async (from, to) => {
      const result = await admin
        .from("participant_orders")
        .select(
          "id, created_at, payment_status, mollie_payment_link_id, mollie_account_id"
        )
        .is("archived_at", null)
        .order("id", { ascending: true })
        .range(from, to);
      return {
        data: result.data,
        error: result.error,
      };
    }),
    fetchPages<{
      id: string;
      created_at: string;
      status: string;
      mollie_payment_link_id: string | null;
      mollie_account_id: string | null;
    }>(async (from, to) => {
      const result = await admin
        .from("addon_orders")
        .select(
          "id, created_at, status, mollie_payment_link_id, mollie_account_id"
        )
        .is("archived_at", null)
        .order("id", { ascending: true })
        .range(from, to);
      return {
        data: result.data,
        error: result.error,
      };
    }),
  ]);

  const snapshots: TourOrderSnapshot[] = [
    ...(participantOrders ?? [])
      .filter((row) =>
        isWithinArchiveCutoff(String(row.created_at), createdAtOrBefore)
      )
      .map((row) => ({
        id: String(row.id),
        kind: "participant" as const,
        status: String(row.payment_status),
        molliePaymentLinkId: row.mollie_payment_link_id
          ? String(row.mollie_payment_link_id)
          : null,
        mollieAccountId: row.mollie_account_id
          ? String(row.mollie_account_id)
          : null,
      })),
    ...(addonOrders ?? [])
      .filter((row) =>
        isWithinArchiveCutoff(String(row.created_at), createdAtOrBefore)
      )
      .map((row) => ({
        id: String(row.id),
        kind: "addon" as const,
        status: String(row.status),
        molliePaymentLinkId: row.mollie_payment_link_id
          ? String(row.mollie_payment_link_id)
          : null,
        mollieAccountId: row.mollie_account_id
          ? String(row.mollie_account_id)
          : null,
      })),
  ];

  const archivedAt = new Date().toISOString();
  const plan = planTourPaymentArchive(snapshots, archivedAt);

  for (const link of plan.linkArchives) {
    try {
      await archiveLink(link.paymentLinkId, link.accountId);
    } catch (error) {
      console.error("archive tour payment link:", error);
    }
  }

  await applyUpdates(admin, plan.updates);
  return {
    participantOrders: snapshots.filter((order) => order.kind === "participant")
      .length,
    addonOrders: snapshots.filter((order) => order.kind === "addon").length,
  };
};
