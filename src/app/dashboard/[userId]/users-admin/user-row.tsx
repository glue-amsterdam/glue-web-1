"use client";

import type React from "react";
import Link from "next/link";
import { format } from "date-fns";
import type { AdminUserDetail, AdminUserListItem } from "@/types/admin-user";
import UserDetailAccordion from "@/app/dashboard/[userId]/users-admin/user-detail-accordion";
import LoadingSpinner from "@/app/components/LoadingSpinner";
import { getDashboardHomePath } from "@/lib/users/get-dashboard-home-path";
import { paymentStatusLabel } from "@/app/dashboard/[userId]/users-admin/payment-labels";

const rowActionClassName =
  "text-xs border border-gray-300 rounded px-2 py-1";

export type UserRowProps = {
  user: AdminUserListItem;
  isExpanded: boolean;
  isSelected: boolean;
  detail?: AdminUserDetail;
  isLoadingDetail: boolean;
  detailError?: string;
  showEntityType?: boolean;
  onToggleExpand: (userId: string) => void;
  onToggleSelect: (userId: string, checked: boolean) => void;
  onModStatusChange?: (userId: string, isMod: boolean) => void;
};

const statusChipClass =
  "inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[11px] leading-none";

const statusTextClass = (status?: string): string => {
  if (status === "accepted") return "border-green-200 bg-green-50 text-green-700";
  if (status === "declined") return "border-red-200 bg-red-50 text-red-700";
  if (status === "pending") return "border-yellow-200 bg-yellow-50 text-yellow-800";
  return "border-gray-200 bg-gray-50 text-gray-600";
};

const paymentTextClass = (status?: string | null): string => {
  if (status === "paid") return "border-green-200 bg-green-50 text-green-700";
  if (
    status === "awaiting_approval" ||
    status === "awaiting_invoice" ||
    status === "awaiting_payment"
  ) {
    return "border-orange-200 bg-orange-50 text-orange-700";
  }
  return "border-gray-200 bg-gray-50 text-gray-600";
};

const addonBadge = (
  user: AdminUserListItem
): { label: string; className: string } | null => {
  if ((user.addonsPendingCount ?? 0) > 0) {
    return {
      label: "addons pending",
      className: "border-orange-200 bg-orange-50 text-orange-700",
    };
  }
  if ((user.addonsPaidCount ?? 0) > 0) {
    return {
      label: "addons paid",
      className: "border-green-200 bg-green-50 text-green-700",
    };
  }
  return null;
};

const formatCreatedAt = (createdAt: string | null): string => {
  if (!createdAt) return "—";
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "dd MMM yyyy");
};

export const UserStatusIndicators = ({ user }: { user: AdminUserListItem }) => {
  if (user.entityType !== "participant") {
    if (user.isMod) {
      return (
        <span
          className={`${statusChipClass} border-yellow-200 bg-yellow-50 text-yellow-700`}
        >
          moderator
        </span>
      );
    }

    return <span className="text-gray-400">—</span>;
  }

  const addons = addonBadge(user);

  return (
    <div className="flex max-w-full flex-wrap items-center gap-1">
      {user.participantStatus && (
        <span className={`${statusChipClass} ${statusTextClass(user.participantStatus)}`}>
          {user.participantStatus}
        </span>
      )}
      {user.participantIsActive === false && (
        <span className={`${statusChipClass} border-red-200 bg-red-50 text-red-700`}>
          inactive
        </span>
      )}
      {user.participantIsSticky && (
        <span
          className={`${statusChipClass} border-yellow-200 bg-yellow-50 text-yellow-700`}
          title="Sticky"
        >
          sticky
        </span>
      )}
      {user.participantCategory && user.participantCategory !== "standard" && (
        <span
          className={`${statusChipClass} border-purple-200 bg-purple-50 text-purple-700`}
        >
          {user.participantCategory}
        </span>
      )}
      {user.participantReactivationRequested &&
        user.participantReactivationStatus === "pending" && (
          <span
            className={`${statusChipClass} border-orange-200 bg-orange-50 text-orange-700`}
          >
            reactivation
          </span>
        )}
      {user.paymentStatus && (
        <span className={`${statusChipClass} ${paymentTextClass(user.paymentStatus)}`}>
          {paymentStatusLabel(user.paymentStatus)}
        </span>
      )}
      {addons && (
        <span className={`${statusChipClass} ${addons.className}`}>{addons.label}</span>
      )}
    </div>
  );
};

const UserRowExpandPanel = ({
  isLoadingDetail,
  detailError,
  detail,
  onModStatusChange,
}: Pick<
  UserRowProps,
  "isLoadingDetail" | "detailError" | "detail" | "onModStatusChange"
>) => {
  return (
    <div className="bg-gray-50 px-2 py-2 md:px-3">
      {isLoadingDetail && (
        <div className="py-4 flex justify-center">
          <LoadingSpinner />
        </div>
      )}
      {detailError && !isLoadingDetail && (
        <p className="text-sm text-red-600">{detailError}</p>
      )}
      {detail && !isLoadingDetail && (
        <UserDetailAccordion
          detail={detail}
          onModStatusChange={
            onModStatusChange
              ? (isMod) => onModStatusChange(detail.userId, isMod)
              : undefined
          }
        />
      )}
    </div>
  );
};

const UserRowActions = ({
  user,
  isExpanded,
  onToggleExpand,
}: {
  user: AdminUserListItem;
  isExpanded: boolean;
  onToggleExpand: (userId: string) => void;
}) => {
  const editHref = getDashboardHomePath(user.userId, {
    isParticipant: user.entityType === "participant",
  });

  const handleExpandClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleExpand(user.userId);
  };

  return (
    <div className="flex shrink-0 items-center gap-2">
      <Link
        href={editHref}
        className={rowActionClassName}
        aria-label={`Edit ${user.displayName}`}
      >
        Edit
      </Link>
      <button
        type="button"
        onClick={handleExpandClick}
        aria-expanded={isExpanded}
        aria-label={
          isExpanded
            ? `Collapse details for ${user.displayName}`
            : `Expand details for ${user.displayName}`
        }
        className={rowActionClassName}
      >
        {isExpanded ? "Hide" : "Details"}
      </button>
    </div>
  );
};

export const UserRowMobile = ({
  user,
  isExpanded,
  isSelected,
  detail,
  isLoadingDetail,
  detailError,
  onToggleExpand,
  onToggleSelect,
  onModStatusChange,
}: UserRowProps) => {

  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    onToggleSelect(user.userId, e.target.checked);
  };

  return (
    <div className="border-b border-gray-100">
      <div className="flex items-start gap-2 px-2 py-2">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={handleCheckboxChange}
          aria-label={`Select ${user.displayName}`}
          className="mt-1 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-sm wrap-break-word">
            {user.displayName}
            {user.isMod && (
              <span className="ml-2 text-xs text-yellow-700">mod</span>
            )}
          </p>
          <p className="text-xs text-gray-500 mt-0.5">
            {formatCreatedAt(user.createdAt)}
          </p>
          {(user.entityType === "participant" || user.isMod) && (
            <div className="mt-1">
              <UserStatusIndicators user={user} />
            </div>
          )}
        </div>
        <UserRowActions
          user={user}
          isExpanded={isExpanded}
          onToggleExpand={onToggleExpand}
        />
      </div>

      {isExpanded && (
        <UserRowExpandPanel
          isLoadingDetail={isLoadingDetail}
          detailError={detailError}
          detail={detail}
          onModStatusChange={onModStatusChange}
        />
      )}
    </div>
  );
};

export const UserRowDesktop = ({
  user,
  isExpanded,
  isSelected,
  detail,
  isLoadingDetail,
  detailError,
  showEntityType = true,
  onToggleExpand,
  onToggleSelect,
  onModStatusChange,
}: UserRowProps) => {
  const handleCheckboxChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.stopPropagation();
    onToggleSelect(user.userId, e.target.checked);
  };

  return (
    <>
      <tr className="border-b border-gray-100">
        <td className="px-3 py-2 w-10">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={handleCheckboxChange}
            aria-label={`Select ${user.displayName}`}
          />
        </td>
        <td
          className="max-w-0 truncate px-3 py-2 font-medium"
          title={user.displayName}
        >
          {user.displayName}
        </td>
        {showEntityType && (
          <td className="whitespace-nowrap px-3 py-2 capitalize text-gray-700">
            {user.entityType}
          </td>
        )}
        <td className="min-w-0 overflow-hidden px-3 py-2 align-top">
          <UserStatusIndicators user={user} />
        </td>
        <td
          className="max-w-0 truncate px-3 py-2 text-gray-600"
          title={user.email ?? undefined}
        >
          {user.email ?? "—"}
        </td>
        <td className="px-3 py-2 text-gray-600 whitespace-nowrap">
          {formatCreatedAt(user.createdAt)}
        </td>
        <td className="px-3 py-2 align-top">
          <div className="flex justify-end">
            <UserRowActions
              user={user}
              isExpanded={isExpanded}
              onToggleExpand={onToggleExpand}
            />
          </div>
        </td>
      </tr>

      {isExpanded && (
        <tr className="border-b border-gray-100">
          <td colSpan={showEntityType ? 7 : 6} className="p-0">
            <UserRowExpandPanel
              isLoadingDetail={isLoadingDetail}
              detailError={detailError}
              detail={detail}
              onModStatusChange={onModStatusChange}
            />
          </td>
        </tr>
      )}
    </>
  );
};

export default UserRowDesktop;
