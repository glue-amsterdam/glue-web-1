import type { AdminUserListItem } from "@/types/admin-user";
import { resolveAdminUserActivityRank } from "@/lib/admin/admin-user-attention";
import { buildAdminUserListItem } from "@/lib/admin/build-admin-user-list-item";
import { fetchAdminUserEnrichment } from "@/lib/admin/fetch-admin-user-enrichment";
import { fetchAdminUserIndex } from "@/lib/admin/fetch-admin-user-index";
import {
  listAllAuthUsers,
  type AuthUserSummary,
} from "@/lib/admin/list-all-auth-users";
import { OPEN_PAYMENT_STATUSES } from "@/lib/payments/payment-status-transitions";
import { getParticipantDisplayName } from "@/lib/participants/get-participant-display-name";
import { getVisitorDisplayName } from "@/lib/visitor/display-name";
import type { SupabaseClient } from "@supabase/supabase-js";

export const ADMIN_USERS_PAGE_SIZE = 50;
export const ADMIN_USERS_MAX_PAGE_SIZE = 50;

export type AdminUsersCategory =
  | "all"
  | "participant"
  | "visitor"
  | "moderator";

export type AdminUsersSortBy = "name" | "status" | "createdAt";
export type AdminUsersCreatedAtFilter = "all" | "7d" | "30d" | "90d";
export type AdminUsersPaymentFilter =
  | "all"
  | "needs_action"
  | "awaiting_approval"
  | "awaiting_invoice"
  | "awaiting_payment"
  | "paid";
export type AdminUsersAddonFilter = "all" | "any" | "pending" | "paid";

export type AdminUsersPageQuery = {
  page: number;
  limit: number;
  search: string;
  category: AdminUsersCategory;
  createdAtFilter: AdminUsersCreatedAtFilter;
  participantStatus: string;
  stickyFilter: string;
  activeFilter: string;
  specialProgramFilter: string;
  reactivationStatusFilter: string;
  paymentFilter: AdminUsersPaymentFilter;
  addonFilter: AdminUsersAddonFilter;
  sortBy: AdminUsersSortBy;
  sortOrder: "asc" | "desc";
};

export type AdminUsersPageResponse = {
  items: AdminUserListItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type IndexCandidate = {
  userId: string;
  activityRank: number;
  entityType: "participant" | "visitor";
  isMod: boolean;
  displayName: string;
  email: string | null;
  createdAt: string | null;
  participantSlug?: string;
  participantStatus?: string;
  participantIsSticky?: boolean;
  participantIsActive?: boolean;
  participantCategory?: string;
  participantReactivationRequested?: boolean;
  participantReactivationStatus?: string | null;
  paymentStatus?: string | null;
  addonsPendingCount?: number;
  addonsPaidCount?: number;
  hasVisitorData?: boolean;
  isAuthOnly: boolean;
};

const STATUS_ORDER: Record<string, number> = {
  pending: 0,
  accepted: 1,
  declined: 2,
};

const OPEN_PAYMENT_STATUS_SET = new Set<string>(OPEN_PAYMENT_STATUSES);

const PAYMENT_FILTERS: AdminUsersPaymentFilter[] = [
  "all",
  "needs_action",
  "awaiting_approval",
  "awaiting_invoice",
  "awaiting_payment",
  "paid",
];

const ADDON_FILTERS: AdminUsersAddonFilter[] = [
  "all",
  "any",
  "pending",
  "paid",
];

const CREATED_AT_FILTER_DAYS: Record<
  Exclude<AdminUsersCreatedAtFilter, "all">,
  number
> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const getCreatedAtCutoff = (
  filter: AdminUsersCreatedAtFilter
): number | null => {
  if (filter === "all") return null;
  return Date.now() - CREATED_AT_FILTER_DAYS[filter] * MS_PER_DAY;
};

const getCreatedAtTimestamp = (createdAt: string | null): number | null => {
  if (!createdAt) return null;
  const timestamp = new Date(createdAt).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
};

const hasParticipantFilterActive = (query: AdminUsersPageQuery): boolean =>
  query.participantStatus !== "all" ||
  query.stickyFilter !== "all" ||
  query.activeFilter !== "all" ||
  query.specialProgramFilter !== "all" ||
  query.reactivationStatusFilter !== "all" ||
  query.paymentFilter !== "all" ||
  query.addonFilter !== "all";

const matchesPaymentFilter = (
  status: string | null | undefined,
  filter: AdminUsersPaymentFilter
): boolean => {
  if (filter === "all") return true;
  if (!status) return false;
  if (filter === "needs_action") return OPEN_PAYMENT_STATUS_SET.has(status);
  return status === filter;
};

const matchesAddonFilter = (
  pendingCount: number,
  paidCount: number,
  filter: AdminUsersAddonFilter
): boolean => {
  if (filter === "all") return true;
  if (filter === "any") return pendingCount + paidCount > 0;
  if (filter === "pending") return pendingCount > 0;
  return paidCount > 0 && pendingCount === 0;
};

const needsAuthOnlyUniverse = (query: AdminUsersPageQuery): boolean => {
  if (query.category === "participant") return false;
  if (hasParticipantFilterActive(query)) return false;
  return true;
};

export const DEFAULT_ADMIN_USERS_PAGE_QUERY: AdminUsersPageQuery = {
  page: 1,
  limit: ADMIN_USERS_PAGE_SIZE,
  search: "",
  category: "participant",
  createdAtFilter: "all",
  participantStatus: "all",
  stickyFilter: "all",
  activeFilter: "all",
  specialProgramFilter: "all",
  reactivationStatusFilter: "all",
  paymentFilter: "all",
  addonFilter: "all",
  sortBy: "createdAt",
  sortOrder: "desc",
};

export const clampAdminUsersPageQuery = (
  partial: Partial<AdminUsersPageQuery>
): AdminUsersPageQuery => {
  const page = Math.max(1, Math.floor(partial.page ?? 1) || 1);
  const rawLimit = Math.floor(partial.limit ?? ADMIN_USERS_PAGE_SIZE) || ADMIN_USERS_PAGE_SIZE;
  const limit = Math.min(
    ADMIN_USERS_MAX_PAGE_SIZE,
    Math.max(1, rawLimit)
  );

  const category = partial.category ?? "participant";
  const sortBy = partial.sortBy ?? "createdAt";
  const sortOrder = partial.sortOrder ?? "desc";
  const createdAtFilter = partial.createdAtFilter ?? "all";
  const paymentFilter = partial.paymentFilter ?? "all";
  const addonFilter = partial.addonFilter ?? "all";

  return {
    page,
    limit,
    search: (partial.search ?? "").trim(),
    category:
      category === "participant" ||
      category === "visitor" ||
      category === "moderator"
        ? category
        : "all",
    createdAtFilter:
      createdAtFilter === "7d" ||
      createdAtFilter === "30d" ||
      createdAtFilter === "90d"
        ? createdAtFilter
        : "all",
    participantStatus: partial.participantStatus ?? "all",
    stickyFilter: partial.stickyFilter ?? "all",
    activeFilter: partial.activeFilter ?? "all",
    specialProgramFilter: partial.specialProgramFilter ?? "all",
    reactivationStatusFilter: partial.reactivationStatusFilter ?? "all",
    paymentFilter: PAYMENT_FILTERS.includes(paymentFilter)
      ? paymentFilter
      : "all",
    addonFilter: ADDON_FILTERS.includes(addonFilter) ? addonFilter : "all",
    sortBy:
      sortBy === "status" || sortBy === "createdAt" ? sortBy : "name",
    sortOrder: sortOrder === "desc" ? "desc" : "asc",
  };
};

const matchesCandidate = (
  candidate: IndexCandidate,
  query: AdminUsersPageQuery,
  createdAtCutoff: number | null
): boolean => {
  if (query.category === "participant" && candidate.entityType !== "participant") {
    return false;
  }
  if (query.category === "visitor" && candidate.entityType !== "visitor") {
    return false;
  }
  if (query.category === "moderator" && !candidate.isMod) {
    return false;
  }

  if (hasParticipantFilterActive(query) && candidate.entityType !== "participant") {
    return false;
  }

  if (createdAtCutoff !== null) {
    const createdAtTimestamp = getCreatedAtTimestamp(candidate.createdAt);
    if (createdAtTimestamp === null || createdAtTimestamp < createdAtCutoff) {
      return false;
    }
  }

  if (query.search) {
    const searchLower = query.search.toLowerCase();
    const matchesName = candidate.displayName.toLowerCase().includes(searchLower);
    const matchesEmail = candidate.email?.toLowerCase().includes(searchLower);
    const matchesId = candidate.userId.toLowerCase().includes(searchLower);
    const matchesSlug = candidate.participantSlug
      ?.toLowerCase()
      .includes(searchLower);

    if (!matchesName && !matchesEmail && !matchesId && !matchesSlug) {
      return false;
    }
  }

  if (candidate.entityType === "participant") {
    if (
      query.participantStatus !== "all" &&
      candidate.participantStatus !== query.participantStatus
    ) {
      return false;
    }
    if (query.stickyFilter === "sticky" && !candidate.participantIsSticky) {
      return false;
    }
    if (query.stickyFilter === "not_sticky" && candidate.participantIsSticky) {
      return false;
    }
    if (query.activeFilter === "active" && !candidate.participantIsActive) {
      return false;
    }
    if (query.activeFilter === "inactive" && candidate.participantIsActive) {
      return false;
    }
    if (
      query.specialProgramFilter === "yes" &&
      candidate.participantCategory === "standard"
    ) {
      return false;
    }
    if (
      query.specialProgramFilter === "no" &&
      candidate.participantCategory !== "standard"
    ) {
      return false;
    }
    if (
      query.reactivationStatusFilter !== "all" &&
      candidate.participantReactivationStatus !== query.reactivationStatusFilter
    ) {
      return false;
    }
    if (
      !matchesPaymentFilter(candidate.paymentStatus, query.paymentFilter)
    ) {
      return false;
    }
    if (
      !matchesAddonFilter(
        candidate.addonsPendingCount ?? 0,
        candidate.addonsPaidCount ?? 0,
        query.addonFilter
      )
    ) {
      return false;
    }
  }

  return true;
};

const compareDisplayName = (a: IndexCandidate, b: IndexCandidate): number =>
  a.displayName.localeCompare(b.displayName, undefined, {
    sensitivity: "base",
  });

const compareCreatedAt = (a: IndexCandidate, b: IndexCandidate): number => {
  const aTimestamp = getCreatedAtTimestamp(a.createdAt);
  const bTimestamp = getCreatedAtTimestamp(b.createdAt);

  if (aTimestamp === null && bTimestamp === null) return 0;
  if (aTimestamp === null) return 1;
  if (bTimestamp === null) return -1;
  return aTimestamp - bTimestamp;
};

const compareCandidates = (
  a: IndexCandidate,
  b: IndexCandidate,
  query: AdminUsersPageQuery
): number => {
  if (query.sortBy === "createdAt") {
    const dateCmp = compareCreatedAt(a, b);
    if (dateCmp !== 0) {
      const aMissing = getCreatedAtTimestamp(a.createdAt) === null;
      const bMissing = getCreatedAtTimestamp(b.createdAt) === null;
      if (aMissing || bMissing) return dateCmp;
      return query.sortOrder === "asc" ? dateCmp : -dateCmp;
    }
    if (a.activityRank !== b.activityRank) {
      return a.activityRank - b.activityRank;
    }
    const nameCmp = compareDisplayName(a, b);
    if (nameCmp !== 0) return nameCmp;
    return a.userId.localeCompare(b.userId);
  }

  if (a.activityRank !== b.activityRank) {
    return a.activityRank - b.activityRank;
  }

  let cmp = 0;

  if (query.sortBy === "status" && query.category === "participant") {
    const aOrder = STATUS_ORDER[a.participantStatus ?? ""] ?? 99;
    const bOrder = STATUS_ORDER[b.participantStatus ?? ""] ?? 99;
    cmp = aOrder - bOrder;
    if (cmp === 0) {
      cmp = compareDisplayName(a, b);
    }
  } else {
    cmp = compareDisplayName(a, b);
  }

  if (cmp === 0) {
    cmp = a.userId.localeCompare(b.userId);
  }

  return query.sortOrder === "asc" ? cmp : -cmp;
};

const buildRegisteredCandidates = (
  index: Awaited<ReturnType<typeof fetchAdminUserIndex>>,
  authById: Map<string, AuthUserSummary>
): IndexCandidate[] => {
  const visitorByUserId = new Map<string, (typeof index.visitors)[number]>();
  for (const visitor of index.visitors) {
    if (visitor.auth_user_id) {
      visitorByUserId.set(visitor.auth_user_id, visitor);
    }
  }

  const participantByUserId = new Map(
    index.participants.map((participant) => [participant.user_id, participant])
  );

  const registeredIds = new Set<string>([
    ...participantByUserId.keys(),
    ...visitorByUserId.keys(),
  ]);

  const candidates: IndexCandidate[] = [];

  for (const userId of registeredIds) {
    const participant = participantByUserId.get(userId);
    const visitor = visitorByUserId.get(userId);
    const auth = authById.get(userId);
    const entityType = participant ? "participant" : "visitor";

    const fromParticipant = participant
      ? getParticipantDisplayName({ display_name: participant.display_name })
      : "";
    const fromVisitor = visitor ? getVisitorDisplayName(visitor) : "";
    const displayName =
      (fromParticipant && fromParticipant !== "Unknown User"
        ? fromParticipant
        : "") ||
      fromVisitor ||
      auth?.email?.trim() ||
      "Unnamed User";

    const email =
      visitor?.email?.trim() || auth?.email?.trim() || null;

    const createdAt = auth?.created_at ?? visitor?.created_at ?? null;

    const candidate: IndexCandidate = {
      userId,
      activityRank: 4,
      entityType,
      isMod: index.modUserIds.has(userId),
      displayName,
      email,
      createdAt,
      isAuthOnly: false,
      hasVisitorData: Boolean(visitor),
    };

    if (participant) {
      candidate.participantSlug = participant.slug;
      candidate.participantStatus = participant.status;
      candidate.participantIsSticky = index.stickyParticipantIds.has(userId);
      candidate.participantIsActive = participant.is_active;
      candidate.participantCategory = participant.category;
      candidate.participantReactivationRequested =
        participant.reactivation_requested;
      candidate.participantReactivationStatus =
        participant.reactivation_status;
      const payment = index.paymentByUserId.get(userId);
      const addons = index.addonsByUserId.get(userId);
      candidate.paymentStatus = payment?.paymentStatus ?? null;
      candidate.addonsPendingCount = addons?.pendingCount ?? 0;
      candidate.addonsPaidCount = addons?.paidCount ?? 0;
    }

    candidate.activityRank = resolveAdminUserActivityRank(candidate);
    candidates.push(candidate);
  }

  return candidates;
};

const buildAuthOnlyCandidates = (
  authUsers: AuthUserSummary[],
  registeredIds: Set<string>,
  modUserIds: Set<string>
): IndexCandidate[] => {
  const candidates: IndexCandidate[] = [];

  for (const authUser of authUsers) {
    if (registeredIds.has(authUser.id)) continue;

    const email = authUser.email?.trim() || null;
    candidates.push({
      userId: authUser.id,
      activityRank: resolveAdminUserActivityRank({ isAuthOnly: true }),
      entityType: "visitor",
      isMod: modUserIds.has(authUser.id),
      displayName: email || "Unnamed User",
      email,
      createdAt: authUser.created_at ?? null,
      isAuthOnly: true,
    });
  }

  return candidates;
};

const fetchAuthSummariesForIds = async (
  admin: SupabaseClient,
  userIds: string[],
  authById: Map<string, AuthUserSummary>
): Promise<AuthUserSummary[]> => {
  const summaries: AuthUserSummary[] = [];

  await Promise.all(
    userIds.map(async (userId) => {
      const cached = authById.get(userId);
      if (cached) {
        summaries.push(cached);
        return;
      }

      const { data, error } = await admin.auth.admin.getUserById(userId);
      if (error || !data.user) {
        summaries.push({
          id: userId,
          email: null,
          created_at: "",
        });
        return;
      }

      const summary: AuthUserSummary = {
        id: data.user.id,
        email: data.user.email ?? null,
        created_at: data.user.created_at,
      };
      authById.set(userId, summary);
      summaries.push(summary);
    })
  );

  return summaries;
};

export const getAdminUsersPage = async (
  admin: SupabaseClient,
  partialQuery: Partial<AdminUsersPageQuery> = {}
): Promise<AdminUsersPageResponse> => {
  const query = clampAdminUsersPageQuery(partialQuery);
  const createdAtCutoff = getCreatedAtCutoff(query.createdAtFilter);

  const includeAuthOnly = needsAuthOnlyUniverse(query);

  const [index, authUsers] = await Promise.all([
    fetchAdminUserIndex(admin),
    includeAuthOnly ? listAllAuthUsers(admin) : Promise.resolve([] as AuthUserSummary[]),
  ]);

  const authById = new Map(authUsers.map((user) => [user.id, user]));

  const registeredCandidates = buildRegisteredCandidates(index, authById);
  const registeredIds = new Set(registeredCandidates.map((c) => c.userId));

  const authOnlyCandidates = includeAuthOnly
    ? buildAuthOnlyCandidates(authUsers, registeredIds, index.modUserIds)
    : [];

  const filtered = [...registeredCandidates, ...authOnlyCandidates].filter(
    (candidate) => matchesCandidate(candidate, query, createdAtCutoff)
  );

  filtered.sort((a, b) => compareCandidates(a, b, query));

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const page = Math.min(query.page, totalPages);
  const start = (page - 1) * query.limit;
  const pageCandidates = filtered.slice(start, start + query.limit);
  const pageIds = pageCandidates.map((candidate) => candidate.userId);

  if (pageIds.length === 0) {
    return {
      items: [],
      page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : totalPages,
    };
  }

  const [authSummaries, enrichment] = await Promise.all([
    fetchAuthSummariesForIds(admin, pageIds, authById),
    fetchAdminUserEnrichment(admin, pageIds),
  ]);

  const authSummaryById = new Map(
    authSummaries.map((summary) => [summary.id, summary])
  );

  const items = pageIds.map((userId) => {
    const authSummary = authSummaryById.get(userId) ?? {
      id: userId,
      email: null,
      created_at: "",
    };
    return buildAdminUserListItem(authSummary, enrichment);
  });

  return {
    items,
    page,
    limit: query.limit,
    total,
    totalPages: total === 0 ? 0 : totalPages,
  };
};

export const buildAdminUsersPageSearchParams = (
  query: Partial<AdminUsersPageQuery>
): URLSearchParams => {
  const clamped = clampAdminUsersPageQuery(query);
  const params = new URLSearchParams();
  params.set("page", String(clamped.page));
  params.set("limit", String(clamped.limit));
  if (clamped.search) params.set("search", clamped.search);
  if (clamped.category !== "participant") {
    params.set("category", clamped.category);
  }
  if (clamped.createdAtFilter !== "all") {
    params.set("createdAt", clamped.createdAtFilter);
  }
  if (clamped.participantStatus !== "all") {
    params.set("participantStatus", clamped.participantStatus);
  }
  if (clamped.stickyFilter !== "all") {
    params.set("sticky", clamped.stickyFilter);
  }
  if (clamped.activeFilter !== "all") {
    params.set("active", clamped.activeFilter);
  }
  if (clamped.specialProgramFilter !== "all") {
    params.set("special", clamped.specialProgramFilter);
  }
  if (clamped.reactivationStatusFilter !== "all") {
    params.set("reactivation", clamped.reactivationStatusFilter);
  }
  if (clamped.paymentFilter !== "all") {
    params.set("payment", clamped.paymentFilter);
  }
  if (clamped.addonFilter !== "all") {
    params.set("addons", clamped.addonFilter);
  }
  if (clamped.sortBy !== "createdAt") params.set("sortBy", clamped.sortBy);
  if (clamped.sortOrder !== "desc") params.set("sortOrder", clamped.sortOrder);
  return params;
};

export const parseAdminUsersPageSearchParams = (
  searchParams: URLSearchParams
): AdminUsersPageQuery =>
  clampAdminUsersPageQuery({
    page: Number(searchParams.get("page") ?? "1"),
    limit: Number(searchParams.get("limit") ?? String(ADMIN_USERS_PAGE_SIZE)),
    search: searchParams.get("search") ?? "",
    category:
      (searchParams.get("category") as AdminUsersCategory) ?? "participant",
    createdAtFilter:
      (searchParams.get("createdAt") as AdminUsersCreatedAtFilter) ?? "all",
    participantStatus: searchParams.get("participantStatus") ?? "all",
    stickyFilter: searchParams.get("sticky") ?? "all",
    activeFilter: searchParams.get("active") ?? "all",
    specialProgramFilter: searchParams.get("special") ?? "all",
    reactivationStatusFilter: searchParams.get("reactivation") ?? "all",
    paymentFilter:
      (searchParams.get("payment") as AdminUsersPaymentFilter) ?? "all",
    addonFilter: (searchParams.get("addons") as AdminUsersAddonFilter) ?? "all",
    sortBy: (searchParams.get("sortBy") as AdminUsersSortBy) ?? "createdAt",
    sortOrder: (searchParams.get("sortOrder") as "asc" | "desc") ?? "desc",
  });
