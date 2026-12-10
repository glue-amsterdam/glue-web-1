import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getE2eEnv } from "./env";

export type ParticipantRow = {
  status: string | null;
  is_active: boolean;
  reactivation_status: string | null;
  reactivation_requested: boolean;
};

export type OrderRow = {
  id: string;
  payment_status: string;
  payment_regime: string;
  order_intent: string;
  total_amount: number;
  plan_price_snapshot: number;
  plan_label_snapshot: string;
  currency: string;
  mollie_payment_link_id: string | null;
  mollie_payment_link_url: string | null;
  mollie_detail: string | null;
  settlement_channel: string | null;
  mollie_account_id: string | null;
};

export type TourSnapshot = {
  tourId: string;
  currentTourStatus: string;
  tourRow: Record<string, unknown>;
  currentEventIds: string[];
  participants: Array<{
    user_id: string;
    is_active: boolean;
    was_active_last_year: boolean;
  }>;
  participantOrders: Array<{
    id: string;
    archived_at: string | null;
    payment_status: string;
  }>;
  addonOrders: Array<{
    id: string;
    archived_at: string | null;
    status: string;
    canceled_at: string | null;
  }>;
};

let adminClient: SupabaseClient | null = null;

const fetchAllRows = async <T extends Record<string, unknown>>(
  table: string,
  columns: string
): Promise<T[]> => {
  const admin = createE2eAdmin();
  const rows: T[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) {
      throw new Error(`Could not read ${table}: ${error.message}`);
    }
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < pageSize) break;
    from += pageSize;
  }

  return rows;
};

const restoreInChunks = async <T>(
  rows: T[],
  write: (row: T) => Promise<void>
) => {
  const size = 25;
  for (let index = 0; index < rows.length; index += size) {
    await Promise.all(rows.slice(index, index + size).map((row) => write(row)));
  }
};

export const createE2eAdmin = (): SupabaseClient => {
  if (adminClient) return adminClient;
  const env = getE2eEnv();
  adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
};

export const findUserIdByEmail = async (
  email: string
): Promise<string | null> => {
  const admin = createE2eAdmin();
  const { data } = await admin
    .from("visitor_data")
    .select("auth_user_id")
    .eq("email", email.toLowerCase())
    .maybeSingle();
  if (data?.auth_user_id) return String(data.auth_user_id);

  const { data: listed } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  const match = listed.users.find(
    (user) => user.email?.toLowerCase() === email.toLowerCase()
  );
  return match?.id ?? null;
};

export const countVisitorRowsByEmail = async (email: string): Promise<number> => {
  const admin = createE2eAdmin();
  const { count, error } = await admin
    .from("visitor_data")
    .select("id", { count: "exact", head: true })
    .eq("email", email.toLowerCase());
  if (error) {
    throw new Error(`Could not count visitor rows: ${error.message}`);
  }
  return count ?? 0;
};

export const countAuthUsersByEmail = async (email: string): Promise<number> => {
  const env = getE2eEnv();
  const url = new URL(`${env.supabaseUrl}/auth/v1/admin/users`);
  url.searchParams.set("page", "1");
  url.searchParams.set("per_page", "50");
  url.searchParams.set("filter", email.toLowerCase());

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
      apikey: env.supabaseServiceRoleKey,
    },
  });
  if (!response.ok) {
    throw new Error(`Could not list auth users: ${response.status}`);
  }

  const payload = (await response.json()) as { users?: { email?: string }[] };
  const normalized = email.toLowerCase();
  return (payload.users ?? []).filter(
    (user) => user.email?.toLowerCase() === normalized,
  ).length;
};

export const confirmUserEmail = async (userId: string) => {
  const admin = createE2eAdmin();
  await admin.auth.admin.updateUserById(userId, { email_confirm: true });
};

export const getParticipantRow = async (
  userId: string
): Promise<ParticipantRow | null> => {
  const admin = createE2eAdmin();
  const { data } = await admin
    .from("participant_details")
    .select("status, is_active, reactivation_status, reactivation_requested")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  return {
    status: data.status ?? null,
    is_active: Boolean(data.is_active),
    reactivation_status: data.reactivation_status ?? null,
    reactivation_requested: Boolean(data.reactivation_requested),
  };
};

export const getLatestOrder = async (
  userId: string
): Promise<OrderRow | null> => {
  const admin = createE2eAdmin();
  const { data } = await admin
    .from("participant_orders")
    .select(
      "id, payment_status, payment_regime, order_intent, total_amount, plan_price_snapshot, plan_label_snapshot, currency, mollie_payment_link_id, mollie_payment_link_url, mollie_detail, settlement_channel, mollie_account_id"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return {
    id: String(data.id),
    payment_status: String(data.payment_status),
    payment_regime: String(data.payment_regime),
    order_intent: String(data.order_intent),
    total_amount: Number(data.total_amount),
    plan_price_snapshot: Number(data.plan_price_snapshot),
    plan_label_snapshot: String(data.plan_label_snapshot),
    currency: String(data.currency ?? "EUR"),
    mollie_payment_link_id: data.mollie_payment_link_id
      ? String(data.mollie_payment_link_id)
      : null,
    mollie_payment_link_url: data.mollie_payment_link_url
      ? String(data.mollie_payment_link_url)
      : null,
    mollie_detail: data.mollie_detail ? String(data.mollie_detail) : null,
    settlement_channel: data.settlement_channel
      ? String(data.settlement_channel)
      : null,
    mollie_account_id: data.mollie_account_id
      ? String(data.mollie_account_id)
      : null,
  };
};

export const getOrderArchive = async (orderId: string) => {
  const admin = createE2eAdmin();
  const { data, error } = await admin
    .from("participant_orders")
    .select("id, payment_status, archived_at")
    .eq("id", orderId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: String(data.id),
    payment_status: String(data.payment_status),
    archived_at: data.archived_at ? String(data.archived_at) : null,
  };
};

export const listAddonPurchaseLabels = async (userId: string) => {
  const admin = createE2eAdmin();
  const { data, error } = await admin
    .from("participant_addon_purchases")
    .select("label")
    .eq("user_id", userId);
  if (error) {
    throw new Error(`Could not list add-on purchases: ${error.message}`);
  }
  return (data ?? []).map((row) => String(row.label));
};

export const seedPaidAddonPurchase = async (userId: string, label: string) => {
  const admin = createE2eAdmin();
  const { data: addon, error: addonError } = await admin
    .from("participation_addons")
    .select("id")
    .limit(1)
    .maybeSingle();
  if (addonError || !addon) {
    throw new Error(
      `Could not seed add-on purchase: ${addonError?.message ?? "no add-on catalog row"}`
    );
  }

  const { data: order, error } = await admin
    .from("addon_orders")
    .insert({
      user_id: userId,
      currency: "EUR",
      total_amount: 10,
      status: "paid",
      paid_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !order) {
    throw new Error(`Could not seed add-on order: ${error?.message}`);
  }

  const { error: lineError } = await admin.from("addon_order_lines").insert({
    order_id: order.id,
    addon_id: addon.id,
    label_snapshot: label,
    price_snapshot: 10,
    quantity: 1,
  });
  if (lineError) {
    throw new Error(`Could not seed add-on line: ${lineError.message}`);
  }

  return String(order.id);
};

export const clearAddonOrderArchive = async (orderId: string) => {
  const admin = createE2eAdmin();
  const { error } = await admin
    .from("addon_orders")
    .update({ archived_at: null })
    .eq("id", orderId);
  if (error) {
    throw new Error(`Could not clear add-on archive: ${error.message}`);
  }
};

export const snapshotTour = async (): Promise<TourSnapshot> => {
  const admin = createE2eAdmin();
  const [
    { data: tour, error: tourError },
    { data: participants },
    { data: currentEvents },
  ] = await Promise.all([
    admin.from("tour_status").select("*").single(),
    admin
      .from("participant_details")
      .select("user_id, is_active, was_active_last_year")
      .eq("status", "accepted"),
    admin.from("events").select("id").eq("is_last_year_event", false),
  ]);

  if (tourError || !tour) {
    throw new Error(
      `Could not snapshot tour_status: ${tourError?.message ?? "missing row"}`
    );
  }

  const [participantOrders, addonOrders] = await Promise.all([
    fetchAllRows<{
      id: string;
      archived_at: string | null;
      payment_status: string;
    }>("participant_orders", "id, archived_at, payment_status"),
    fetchAllRows<{
      id: string;
      archived_at: string | null;
      status: string;
      canceled_at: string | null;
    }>("addon_orders", "id, archived_at, status, canceled_at"),
  ]);

  return {
    tourId: String(tour.id),
    currentTourStatus: String(tour.current_tour_status),
    tourRow: tour as Record<string, unknown>,
    currentEventIds: (currentEvents ?? []).map((row) => String(row.id)),
    participants: (participants ?? []).map((row) => ({
      user_id: String(row.user_id),
      is_active: Boolean(row.is_active),
      was_active_last_year: Boolean(row.was_active_last_year),
    })),
    participantOrders: participantOrders.map((row) => ({
      id: String(row.id),
      archived_at: row.archived_at ? String(row.archived_at) : null,
      payment_status: String(row.payment_status),
    })),
    addonOrders: addonOrders.map((row) => ({
      id: String(row.id),
      archived_at: row.archived_at ? String(row.archived_at) : null,
      status: String(row.status),
      canceled_at: row.canceled_at ? String(row.canceled_at) : null,
    })),
  };
};

export const applyE2eCarryover = async (options: {
  includeUserIds: string[];
  excludeUserIds: string[];
}) => {
  const admin = createE2eAdmin();
  await Promise.all([
    ...options.excludeUserIds.map((userId) =>
      admin
        .from("participant_details")
        .update({ is_active: false, was_active_last_year: true })
        .eq("user_id", userId)
    ),
    ...options.includeUserIds.map((userId) =>
      admin
        .from("participant_details")
        .update({ is_active: true, was_active_last_year: true })
        .eq("user_id", userId)
    ),
  ]);
};

export const setTourStatus = async (status: string) => {
  const admin = createE2eAdmin();
  const { data: tour, error } = await admin
    .from("tour_status")
    .select("id")
    .single();
  if (error || !tour) {
    throw new Error(
      `Could not update tour_status: ${error?.message ?? "missing row"}`
    );
  }

  const { error: updateError } = await admin
    .from("tour_status")
    .update({ current_tour_status: status })
    .eq("id", tour.id);
  if (updateError) {
    throw new Error(`Could not set tour_status to ${status}: ${updateError.message}`);
  }
};

export const restoreTour = async (snapshot: TourSnapshot) => {
  const admin = createE2eAdmin();
  const { id: _id, ...tourFields } = snapshot.tourRow;
  await admin.from("tour_status").update(tourFields).eq("id", snapshot.tourId);

  if (snapshot.currentEventIds.length > 0) {
    await admin
      .from("events")
      .update({ is_last_year_event: false })
      .in("id", snapshot.currentEventIds);
  }

  await Promise.all(
    snapshot.participants.map((participant) =>
      admin
        .from("participant_details")
        .update({
          is_active: participant.is_active,
          was_active_last_year: participant.was_active_last_year,
        })
        .eq("user_id", participant.user_id)
    )
  );

  await restoreInChunks(snapshot.participantOrders, async (row) => {
    const { error } = await admin
      .from("participant_orders")
      .update({
        archived_at: row.archived_at,
        payment_status: row.payment_status,
      })
      .eq("id", row.id);
    if (error) {
      throw new Error(`Could not restore participant order: ${error.message}`);
    }
  });

  await restoreInChunks(snapshot.addonOrders, async (row) => {
    const { error } = await admin
      .from("addon_orders")
      .update({
        archived_at: row.archived_at,
        status: row.status,
        canceled_at: row.canceled_at,
      })
      .eq("id", row.id);
    if (error) {
      throw new Error(`Could not restore add-on order: ${error.message}`);
    }
  });
};

export const deleteE2eUser = async (userId: string) => {
  const admin = createE2eAdmin();
  const { data: orders } = await admin
    .from("participant_orders")
    .select("id")
    .eq("user_id", userId);
  const orderIds = (orders ?? []).map((order) => order.id);

  const { data: addonOrders } = await admin
    .from("addon_orders")
    .select("id")
    .eq("user_id", userId);
  const addonOrderIds = (addonOrders ?? []).map((order) => order.id);
  if (addonOrderIds.length > 0) {
    await admin.from("addon_order_lines").delete().in("order_id", addonOrderIds);
    await admin.from("addon_orders").delete().eq("user_id", userId);
  }

  if (orderIds.length > 0) {
    await admin
      .from("participant_order_addons")
      .delete()
      .in("order_id", orderIds);
    await admin
      .from("participant_billing_details")
      .delete()
      .in("order_id", orderIds);
    await admin.from("participant_orders").delete().eq("user_id", userId);
  }

  await Promise.all([
    admin.from("invoice_data").delete().eq("user_id", userId),
    admin.from("map_info").delete().eq("user_id", userId),
    admin.from("participant_details").delete().eq("user_id", userId),
    admin.from("visitor_data").delete().eq("auth_user_id", userId),
    admin.from("user_permissions").delete().eq("user_id", userId),
  ]);

  await admin.auth.admin.deleteUser(userId);
};
