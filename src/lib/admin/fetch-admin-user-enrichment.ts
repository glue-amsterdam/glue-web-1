import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAdminPaymentSignals } from "@/lib/admin/fetch-admin-payment-signals";
import type {
  AdminAddonSignal,
  AdminPaymentSignal,
} from "@/lib/admin/summarize-admin-payment-signals";

export type ParticipantDetailRow = {
  user_id: string;
  slug: string;
  status: string;
  is_active: boolean;
  category: string;
  reactivation_requested: boolean;
  reactivation_status: string | null;
  display_name: string | null;
};

export type VisitorDataRow = {
  id: string;
  auth_user_id: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  display_name: string | null;
  birth_date: string | null;
  area_id: string | null;
  created_at: string | null;
};

export type AdminUserEnrichment = {
  participantByUserId: Map<string, ParticipantDetailRow>;
  visitorByUserId: Map<string, VisitorDataRow>;
  areaNameById: Map<string, string>;
  modByUserId: Map<string, boolean>;
  stickyParticipantIds: Set<string>;
  paymentByUserId: Map<string, AdminPaymentSignal>;
  addonsByUserId: Map<string, AdminAddonSignal>;
};

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const IN_CHUNK_SIZE = 200;

export const fetchAdminUserEnrichment = async (
  admin: SupabaseClient,
  authUserIds: string[]
): Promise<AdminUserEnrichment> => {
  const participantByUserId = new Map<string, ParticipantDetailRow>();
  const visitorByUserId = new Map<string, VisitorDataRow>();
  const areaNameById = new Map<string, string>();
  const modByUserId = new Map<string, boolean>();
  const stickyParticipantIds = new Set<string>();

  if (authUserIds.length === 0) {
    return {
      participantByUserId,
      visitorByUserId,
      areaNameById,
      modByUserId,
      stickyParticipantIds,
      paymentByUserId: new Map(),
      addonsByUserId: new Map(),
    };
  }

  const paymentSignalsPromise = fetchAdminPaymentSignals(admin, authUserIds);

  const idChunks = chunk(authUserIds, IN_CHUNK_SIZE);

  for (const ids of idChunks) {
    const [participantsResult, visitorsResult, permissionsResult, stickyResult] =
      await Promise.all([
        admin
          .from("participant_details")
          .select(
            [
              "user_id",
              "slug",
              "status",
              "is_active",
              "category",
              "reactivation_requested",
              "reactivation_status",
              "display_name",
            ].join(", ")
          )
          .in("user_id", ids),
        admin
          .from("visitor_data")
          .select(
            "id, auth_user_id, email, first_name, last_name, full_name, display_name, birth_date, area_id, created_at"
          )
          .in("auth_user_id", ids),
        admin
          .from("user_permissions")
          .select("user_id, is_mod")
          .in("user_id", ids),
        admin
          .from("sticky_group_participants")
          .select("participant_user_id")
          .in("participant_user_id", ids),
      ]);

    if (participantsResult.error) {
      throw new Error(
        `Failed to fetch participant details: ${participantsResult.error.message}`
      );
    }
    if (visitorsResult.error) {
      throw new Error(
        `Failed to fetch visitor data: ${visitorsResult.error.message}`
      );
    }
    if (permissionsResult.error) {
      throw new Error(
        `Failed to fetch user permissions: ${permissionsResult.error.message}`
      );
    }

    for (const row of (participantsResult.data ??
      []) as unknown as ParticipantDetailRow[]) {
      participantByUserId.set(row.user_id, row);
    }
    for (const row of (visitorsResult.data ??
      []) as unknown as VisitorDataRow[]) {
      if (row.auth_user_id) {
        visitorByUserId.set(row.auth_user_id, row);
      }
    }
    for (const row of permissionsResult.data ?? []) {
      modByUserId.set(row.user_id, row.is_mod === true);
    }
    for (const row of stickyResult.data ?? []) {
      stickyParticipantIds.add(row.participant_user_id);
    }
  }

  const areaIds = [
    ...new Set(
      [...visitorByUserId.values()]
        .map((visitor) => visitor.area_id?.trim())
        .filter((areaId): areaId is string => Boolean(areaId))
    ),
  ];

  if (areaIds.length > 0) {
    for (const areaIdChunk of chunk(areaIds, IN_CHUNK_SIZE)) {
      const areasResult = await admin
        .from("visitor_areas")
        .select("id, name")
        .in("id", areaIdChunk);

      if (areasResult.error) {
        throw new Error(
          `Failed to fetch visitor areas: ${areasResult.error.message}`
        );
      }

      for (const row of areasResult.data ?? []) {
        areaNameById.set(row.id, row.name);
      }
    }
  }

  const paymentSignals = await paymentSignalsPromise;

  return {
    participantByUserId,
    visitorByUserId,
    areaNameById,
    modByUserId,
    stickyParticipantIds,
    paymentByUserId: paymentSignals.paymentByUserId,
    addonsByUserId: paymentSignals.addonsByUserId,
  };
};
