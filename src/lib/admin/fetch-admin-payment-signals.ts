import type { SupabaseClient } from "@supabase/supabase-js";
import {
  summarizeAdminPaymentSignals,
  type AdminAddonSignalRow,
  type AdminOrderSignalRow,
  type AdminPaymentSignals,
} from "@/lib/admin/summarize-admin-payment-signals";

const PAGE_SIZE = 1000;
const IN_CHUNK_SIZE = 200;

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const emptySignals = (): AdminPaymentSignals => ({
  paymentByUserId: new Map(),
  addonsByUserId: new Map(),
});

const fetchPages = async <T>(
  fetchPage: (
    from: number,
    to: number
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> => {
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return rows;
};

const fetchOrders = async (
  admin: SupabaseClient,
  userIds?: string[]
): Promise<AdminOrderSignalRow[]> => {
  const load = (ids?: string[]) =>
    fetchPages<AdminOrderSignalRow>(async (from, to) => {
      let query = admin
        .from("participant_orders")
        .select(
          "id, user_id, payment_status, payment_regime, plan_label_snapshot, total_amount, currency, created_at"
        )
        .is("archived_at", null)
        .order("id", { ascending: true });
      if (ids) query = query.in("user_id", ids);
      const result = await query.range(from, to);
      return {
        data: (result.data ?? null) as AdminOrderSignalRow[] | null,
        error: result.error,
      };
    });

  if (!userIds) return load();

  const rows: AdminOrderSignalRow[] = [];
  for (const ids of chunk(userIds, IN_CHUNK_SIZE)) {
    rows.push(...(await load(ids)));
  }
  return rows;
};

const fetchAddonRows = async (
  admin: SupabaseClient,
  userIds?: string[]
): Promise<AdminAddonSignalRow[]> => {
  const load = (ids?: string[]) =>
    fetchPages<AdminAddonSignalRow>(async (from, to) => {
      let query = admin
        .from("participant_addon_purchases")
        .select("line_id, user_id, status")
        .order("line_id", { ascending: true });
      if (ids) query = query.in("user_id", ids);
      const result = await query.range(from, to);
      return {
        data: (result.data ?? null) as AdminAddonSignalRow[] | null,
        error: result.error,
      };
    });

  if (!userIds) return load();

  const rows: AdminAddonSignalRow[] = [];
  for (const ids of chunk(userIds, IN_CHUNK_SIZE)) {
    rows.push(...(await load(ids)));
  }
  return rows;
};

export const fetchAdminPaymentSignals = async (
  admin: SupabaseClient,
  userIds?: string[]
): Promise<AdminPaymentSignals> => {
  if (userIds && userIds.length === 0) return emptySignals();

  const [orders, addonRows] = await Promise.all([
    fetchOrders(admin, userIds),
    fetchAddonRows(admin, userIds),
  ]);

  return summarizeAdminPaymentSignals(orders, addonRows);
};
