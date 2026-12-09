"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Loader2,
  ShoppingBag,
  Ticket,
  X,
} from "lucide-react";
import { cancelAddonOrderAsAdmin } from "@/app/actions/addon-orders";
import { markAddonLineFulfilled } from "@/app/actions/addons";
import {
  ADDON_PURCHASE_STATUSES,
  type AddonPurchaseListStatus,
  type AddonPurchasePageItem,
  type AddonPurchasesPageResponse,
} from "@/lib/addons/list-addon-purchases-page";
import type { AddonPurchaseStatus } from "@/lib/addons/addon-purchase";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<AddonPurchaseListStatus, string> = {
  all: "All",
  pending: "Unpaid",
  paid: "Paid",
  canceled: "Canceled",
};

const STATUS_DOT: Record<AddonPurchaseStatus, string> = {
  pending: "bg-yellow-400",
  paid: "bg-green-600",
  canceled: "bg-red-500",
};

const STATUS_NAME: Record<AddonPurchaseStatus, string> = {
  pending: "Unpaid",
  paid: "Paid",
  canceled: "Canceled",
};

const filterButtonClass = (active: boolean) =>
  cn(
    "cursor-pointer rounded-full border px-2.5 py-1 text-xs",
    active
      ? "border-black bg-black text-white"
      : "border-gray-300 bg-white text-black"
  );

const pageButtonClass = (active: boolean, disabled: boolean) =>
  cn(
    "inline-flex min-w-8 cursor-pointer items-center justify-center rounded-full border px-2 py-1 text-xs",
    active
      ? "border-black bg-black text-white"
      : "border-gray-300 bg-white text-black",
    disabled && "cursor-not-allowed opacity-50"
  );

const iconButtonClass =
  "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-white text-black disabled:cursor-not-allowed disabled:opacity-50";

const purchaseGridClass =
  "md:grid-cols-[minmax(11rem,18rem)_minmax(0,1fr)_1.75rem_5.25rem_7.75rem] md:gap-x-4";

const formatDate = (value: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return format(date, sameYear ? "d MMM" : "d MMM yyyy");
};

const purchaseKey = (purchase: AddonPurchasePageItem) =>
  `${purchase.source}-${purchase.lineId}`;

const getVisiblePageNumbers = (
  currentPage: number,
  totalPages: number
): number[] => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, totalPages, currentPage]);
  for (const offset of [-2, -1, 1, 2]) {
    const pageNumber = currentPage + offset;
    if (pageNumber > 1 && pageNumber < totalPages) {
      pages.add(pageNumber);
    }
  }

  return [...pages].sort((left, right) => left - right);
};

const StatusDot = ({ status }: { status: AddonPurchaseStatus }) => (
  <span
    className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[status])}
    title={STATUS_NAME[status]}
    aria-label={STATUS_NAME[status]}
    role="img"
  />
);

const SourceMark = ({
  source,
}: {
  source: AddonPurchasePageItem["source"];
}) => {
  const isTicket = source === "application";
  const Icon = isTicket ? Ticket : ShoppingBag;
  const label = isTicket ? "Ticket" : "Dashboard";

  return (
    <span
      className="hidden text-black/45 md:col-start-3 md:row-start-1 md:inline-flex md:justify-self-center"
      title={label}
      aria-label={label}
      role="img"
    >
      <Icon className="size-3.5" aria-hidden />
    </span>
  );
};

type PurchaseRowProps = {
  purchase: AddonPurchasePageItem;
  actionsDisabled: boolean;
  isSavingDelivery: boolean;
  isCanceling: boolean;
  onMarkDelivered: (purchase: AddonPurchasePageItem) => void;
  onCancelOrder: (purchase: AddonPurchasePageItem) => void;
};

const PurchaseRow = ({
  purchase,
  actionsDisabled,
  isSavingDelivery,
  isCanceling,
  onMarkDelivered,
  onCancelOrder,
}: PurchaseRowProps) => {
  const participantName = purchase.displayName || purchase.userId;
  const boughtOn = formatDate(purchase.purchasedAt);
  const deliveredOn = formatDate(purchase.fulfilledAt);
  const canCancel =
    purchase.source === "addon_order" && purchase.status === "pending";

  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-b border-black/10 py-3",
        purchaseGridClass
      )}
    >
      <p className="flex min-w-0 items-center gap-2 font-medium md:col-start-1 md:row-start-1">
        <StatusDot status={purchase.status} />
        <span className="truncate">{participantName}</span>
      </p>
      <p className="col-start-1 flex min-w-0 items-center gap-2 text-sm text-black/70 md:col-start-2 md:row-start-1">
        <span className="truncate">{purchase.label}</span>
        {purchase.quantity > 1 ? (
          <span className="shrink-0 tabular-nums text-black">
            ×{purchase.quantity}
          </span>
        ) : null}
      </p>
      <SourceMark source={purchase.source} />
      {boughtOn ? (
        <time
          className="hidden text-xs tabular-nums text-black/50 md:col-start-4 md:row-start-1 md:block"
          dateTime={purchase.purchasedAt}
        >
          {boughtOn}
        </time>
      ) : (
        <span className="hidden md:col-start-4 md:row-start-1 md:block" />
      )}
      <div className="col-start-2 row-start-1 row-span-2 flex items-center justify-end gap-1.5 self-center md:col-start-5 md:row-span-1 md:row-start-1 md:w-full md:justify-start">
        {purchase.status === "paid" ? (
          <button
            type="button"
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-50",
              purchase.fulfilledAt ? "text-green-700" : "text-black"
            )}
            disabled={actionsDisabled}
            aria-label={
              purchase.fulfilledAt
                ? `Delivered ${deliveredOn}. Mark ${purchase.label} for ${participantName} not delivered`
                : `Mark ${purchase.label} for ${participantName} delivered`
            }
            title={purchase.fulfilledAt ? deliveredOn : "Mark delivered"}
            onClick={() => onMarkDelivered(purchase)}
          >
            <span
              className={cn(
                "inline-flex size-8 shrink-0 items-center justify-center rounded-full",
                purchase.fulfilledAt
                  ? ""
                  : "border border-gray-300 bg-white"
              )}
            >
              {isSavingDelivery ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : purchase.fulfilledAt ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <Circle className="size-4" aria-hidden />
              )}
            </span>
            {purchase.fulfilledAt ? (
              <time
                className="text-xs tabular-nums whitespace-nowrap"
                dateTime={purchase.fulfilledAt}
              >
                {deliveredOn}
              </time>
            ) : null}
          </button>
        ) : null}
        {canCancel ? (
          <button
            type="button"
            className={cn(iconButtonClass, "text-red-700")}
            disabled={actionsDisabled}
            aria-label={`Cancel unpaid order for ${purchase.label}`}
            title="Cancel"
            onClick={() => onCancelOrder(purchase)}
          >
            {isCanceling ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <X className="size-3.5" aria-hidden />
            )}
          </button>
        ) : null}
      </div>
    </li>
  );
};

export const AddonPurchasesModClient = () => {
  const requestIdRef = useRef(0);
  const [status, setStatus] = useState<AddonPurchaseListStatus>("all");
  const [unfulfilledOnly, setUnfulfilledOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AddonPurchasePageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  const fetchPage = async (
    nextPage: number,
    nextStatus: AddonPurchaseListStatus,
    nextUnfulfilled: boolean
  ) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setLoadError(null);

    try {
      const params = new URLSearchParams({ page: String(nextPage) });
      if (nextStatus !== "all") params.set("status", nextStatus);
      if (nextUnfulfilled) params.set("unfulfilled", "1");

      const response = await fetch(
        `/api/dashboard/addon-purchases?${params.toString()}`
      );
      if (!response.ok) {
        throw new Error("Failed to load purchases");
      }

      const data = (await response.json()) as AddonPurchasesPageResponse;
      if (requestId !== requestIdRef.current) return;

      if (data.totalPages > 0 && nextPage > data.totalPages) {
        void fetchPage(data.totalPages, nextStatus, nextUnfulfilled);
        return;
      }

      setItems(data.items);
      setPage(data.page);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch {
      if (requestId !== requestIdRef.current) return;
      setLoadError("Failed to load purchases");
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    void fetchPage(1, status, unfulfilledOnly);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch when filters change
  }, [status, unfulfilledOnly]);

  const handleStatusChange = (nextStatus: AddonPurchaseListStatus) => {
    if (nextStatus === status) return;
    setItems([]);
    setIsLoading(true);
    setStatus(nextStatus);
  };

  const handleToggleUnfulfilled = () => {
    setItems([]);
    setIsLoading(true);
    setUnfulfilledOnly((current) => !current);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || nextPage === page || isLoading) return;
    if (totalPages > 0 && nextPage > totalPages) return;
    void fetchPage(nextPage, status, unfulfilledOnly);
  };

  const handleMarkDelivered = async (purchase: AddonPurchasePageItem) => {
    const key = purchaseKey(purchase);
    setPendingKey(key);
    setActionError(null);
    const result = await markAddonLineFulfilled({
      source: purchase.source,
      lineId: purchase.lineId,
      fulfilled: !purchase.fulfilledAt,
    });
    setPendingKey(null);
    if (!result.ok) {
      setActionError(result.error);
      return;
    }
    void fetchPage(page, status, unfulfilledOnly);
  };

  const handleCancelOrder = async (purchase: AddonPurchasePageItem) => {
    const key = `cancel-${purchase.orderId}`;
    setPendingKey(key);
    setActionError(null);
    const result = await cancelAddonOrderAsAdmin(purchase.orderId);
    setPendingKey(null);
    if (!result.ok) {
      setActionError(result.error);
      return;
    }
    void fetchPage(page, status, unfulfilledOnly);
  };

  const visiblePages = getVisiblePageNumbers(page, totalPages);
  const actionsDisabled = isLoading || pendingKey !== null;

  return (
    <div className="min-w-0 px-4 pb-8 mini-padding md:px-[30px]">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h1 className="title-text">Add-on purchases</h1>
        <p className="text-sm tabular-nums text-black/50" aria-live="polite">
          {isLoading ? <Loader2 className="size-4 animate-spin" aria-label="Loading" /> : total}
        </p>
      </div>

      <div
        className="mb-2 flex flex-wrap gap-2"
        role="group"
        aria-label="Purchase filters"
      >
        {ADDON_PURCHASE_STATUSES.map((item) => (
          <button
            key={item}
            type="button"
            className={filterButtonClass(item === status)}
            aria-pressed={item === status}
            onClick={() => handleStatusChange(item)}
          >
            {STATUS_LABELS[item]}
          </button>
        ))}
        <button
          type="button"
          className={filterButtonClass(unfulfilledOnly)}
          aria-pressed={unfulfilledOnly}
          onClick={handleToggleUnfulfilled}
        >
          To deliver
        </button>
      </div>

      {loadError ? (
        <p className="mb-4 text-sm text-red-700" role="alert">
          {loadError}
        </p>
      ) : null}
      {actionError ? (
        <p className="mb-4 text-sm text-red-700" role="alert">
          {actionError}
        </p>
      ) : null}

      {!isLoading && !loadError && items.length === 0 ? (
        <p className="py-6 text-sm text-black/50">No purchases.</p>
      ) : null}

      {items.length > 0 ? (
        <div>
          <div
            className={cn(
              "hidden border-b border-black/10 pb-2 text-xs text-black/45 md:grid",
              purchaseGridClass
            )}
          >
            <span className="pl-4">Participant</span>
            <span>Add-on</span>
            <span className="sr-only">Source</span>
            <span>Bought</span>
            <span>Actions</span>
          </div>
          <ul>
            {items.map((purchase) => {
              const rowKey = purchaseKey(purchase);
              return (
                <PurchaseRow
                  key={rowKey}
                  purchase={purchase}
                  actionsDisabled={actionsDisabled}
                  isSavingDelivery={pendingKey === rowKey}
                  isCanceling={pendingKey === `cancel-${purchase.orderId}`}
                  onMarkDelivered={(item) => void handleMarkDelivered(item)}
                  onCancelOrder={(item) => void handleCancelOrder(item)}
                />
              );
            })}
          </ul>
        </div>
      ) : null}

      {totalPages > 1 ? (
        <nav
          className="mt-4 flex flex-wrap items-center gap-2"
          aria-label="Add-on purchases pagination"
        >
          <button
            type="button"
            onClick={() => handlePageChange(page - 1)}
            disabled={page <= 1 || isLoading}
            className={pageButtonClass(false, page <= 1 || isLoading)}
            aria-label="Previous page"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          {visiblePages.map((pageNumber, index) => {
            const previous = visiblePages[index - 1];
            const showEllipsis =
              previous !== undefined && pageNumber - previous > 1;
            return (
              <span key={pageNumber} className="flex items-center gap-2">
                {showEllipsis ? (
                  <span className="text-xs text-black/40" aria-hidden>
                    …
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => handlePageChange(pageNumber)}
                  disabled={isLoading}
                  className={pageButtonClass(pageNumber === page, isLoading)}
                  aria-label={`Page ${pageNumber}`}
                  aria-current={pageNumber === page ? "page" : undefined}
                >
                  {pageNumber}
                </button>
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => handlePageChange(page + 1)}
            disabled={page >= totalPages || isLoading}
            className={pageButtonClass(false, page >= totalPages || isLoading)}
            aria-label="Next page"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </nav>
      ) : null}
    </div>
  );
};
