"use client";

import { useState, type ReactNode } from "react";
import { format } from "date-fns";
import type { AdminUserAddonLine, AdminUserDetail } from "@/types/admin-user";
import {
  addonSourceLabel,
  paymentRegimeLabel,
  paymentStatusLabel,
} from "@/app/dashboard/[userId]/users-admin/payment-labels";
import { PlatformModToggle } from "@/app/dashboard/[userId]/users-admin/platform-mod-toggle";
import { useEventsDays } from "@/context/MainContext";
import { useSanitizedHTML } from "@/hooks/useSanitizedHTML";

type Props = {
  detail: AdminUserDetail;
  onModStatusChange?: (isMod: boolean) => void;
};

const DetailRow = ({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) => (
  <div className="grid grid-cols-[120px_1fr] gap-2 py-1 text-sm border-b border-gray-100 last:border-0">
    <dt className="text-gray-500">{label}</dt>
    <dd className="text-gray-900 break-all">{value}</dd>
  </div>
);

const formatMoney = (currency: string, amount: number): string => {
  const value = Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
  return `${currency} ${value}`;
};

const addonStatusClassName = (status: AdminUserAddonLine["status"]): string => {
  if (status === "paid") return "bg-green-100 text-green-800";
  return "bg-orange-100 text-orange-800";
};

const groupAddonOrders = (lines: AdminUserAddonLine[]): AdminUserAddonLine[][] => {
  const groups = new Map<string, AdminUserAddonLine[]>();
  for (const line of lines) {
    const key = `${line.source}:${line.orderId}`;
    const group = groups.get(key) ?? [];
    group.push(line);
    groups.set(key, group);
  }
  return [...groups.values()];
};

const CopyIdButton = ({ value, label }: { value: string; label: string }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => {
        void handleCopy();
      }}
      aria-label={label}
      className="shrink-0 text-xs underline"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
};

const IdRow = ({
  label,
  value,
}: {
  label: string;
  value: string | null;
}) => {
  if (!value) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <dt className="text-gray-500">{label}</dt>
      <dd className="min-w-0 flex-1 break-all font-mono text-gray-900">
        {value}
      </dd>
      <CopyIdButton value={value} label={`Copy ${label}`} />
    </div>
  );
};

const AddonOrderCard = ({ lines }: { lines: AdminUserAddonLine[] }) => {
  const first = lines[0];
  if (!first) return null;

  const lineTotal = lines.reduce(
    (sum, line) => sum + line.unitPrice * line.quantity,
    0
  );

  return (
    <li className="rounded border border-gray-200 bg-white px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-wide text-gray-500">
          {addonSourceLabel(first.source)}
        </p>
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-xs ${addonStatusClassName(first.status)}`}
        >
          {first.status}
        </span>
      </div>
      <dl className="mt-2 space-y-1">
        <IdRow label="Order" value={first.orderId} />
        <IdRow label="Mollie payment" value={first.molliePaymentId} />
        <IdRow label="Mollie link" value={first.molliePaymentLinkId} />
      </dl>
      <ul className="mt-2 divide-y divide-gray-100 border-t border-gray-100">
        {lines.map((line) => (
          <li
            key={line.lineId}
            className="flex items-baseline justify-between gap-3 py-1.5 text-sm"
          >
            <span>
              {line.label}{" "}
              <span className="text-gray-500">× {line.quantity}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              {formatMoney(line.currency, line.unitPrice * line.quantity)}
            </span>
          </li>
        ))}
      </ul>
      <p className="border-t border-gray-100 pt-1.5 text-right text-sm tabular-nums">
        {formatMoney(first.currency, lineTotal)}
      </p>
    </li>
  );
};

const formatCreatedAt = (createdAt: string | null): string => {
  if (!createdAt) return "—";
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "—";
  return format(date, "dd MMM yyyy, HH:mm");
};

const ParticipantDescription = ({ html }: { html: string }) => {
  const sanitized = useSanitizedHTML(html);
  return (
    <div
      className="text-sm prose prose-sm max-w-none"
      dangerouslySetInnerHTML={{ __html: sanitized }}
    />
  );
};

export default function UserDetailAccordion({
  detail,
  onModStatusChange,
}: Props) {
  const eventDays = useEventsDays();
  const participant = detail.participantDetails;

  const getDayLabel = (dayId: string) => {
    const day = eventDays.find((d) => d.dayId === dayId);
    return day ? day.label : dayId;
  };

  const addonOrders = groupAddonOrders(detail.addonPurchases ?? []);

  return (
    <div className="px-3 pb-3 pt-1 bg-gray-50 border-t border-gray-200">
      {detail.payment && (
        <section className="mb-3" aria-label="Payment">
          <h2 className="text-sm font-medium text-gray-900 mb-1">Payment</h2>
          <dl>
            <DetailRow label="Plan" value={detail.payment.planLabel || "—"} />
            <DetailRow
              label="Regime"
              value={paymentRegimeLabel(detail.payment.regime)}
            />
            <DetailRow
              label="Status"
              value={paymentStatusLabel(detail.payment.status)}
            />
            <DetailRow
              label="Total"
              value={formatMoney(
                detail.payment.currency,
                detail.payment.totalAmount
              )}
            />
          </dl>
        </section>
      )}

      {addonOrders.length > 0 && (
        <section className="mb-3" aria-label="Add-ons">
          <h2 className="text-sm font-medium text-gray-900 mb-2">Add-ons</h2>
          <ul className="space-y-2">
            {addonOrders.map((lines) => (
              <AddonOrderCard
                key={`${lines[0]?.source}-${lines[0]?.orderId}`}
                lines={lines}
              />
            ))}
          </ul>
        </section>
      )}

      <dl className="space-y-0">
        <DetailRow label="User ID" value={detail.userId} />
        <DetailRow label="Type" value={detail.entityType} />
        <PlatformModToggle
          targetUserId={detail.userId}
          isMod
          onModStatusChange={onModStatusChange}
        />
        {detail.email && <DetailRow label="Email" value={detail.email} />}
        <DetailRow label="Created" value={formatCreatedAt(detail.createdAt)} />

        {participant && (
          <>
            <DetailRow label="Status" value={participant.status ?? "—"} />
            <DetailRow
              label="Active"
              value={participant.is_active ? "Yes" : "No"}
            />
            <DetailRow label="Slug" value={`/${participant.slug}`} />
            {participant.short_description && (
              <DetailRow
                label="Short desc."
                value={participant.short_description}
              />
            )}
            {participant.description && (
              <div className="py-2 border-b border-gray-100">
                <dt className="text-sm text-gray-500 mb-1">Description</dt>
                <dd>
                  <ParticipantDescription html={participant.description} />
                </dd>
              </div>
            )}
            {participant.reactivation_requested && (
              <DetailRow
                label="Reactivation"
                value={participant.reactivation_status ?? "requested"}
              />
            )}
            {participant.phone_numbers &&
              participant.phone_numbers.length > 0 && (
                <DetailRow
                  label="Phones"
                  value={participant.phone_numbers.join(", ")}
                />
              )}
            {participant.visible_emails &&
              participant.visible_emails.length > 0 && (
                <DetailRow
                  label="Emails"
                  value={participant.visible_emails.join(", ")}
                />
              )}
          </>
        )}

        {detail.visitorData && (
          <>
            <DetailRow
              label="First name"
              value={detail.visitorData.first_name ?? "—"}
            />
            <DetailRow
              label="Last name"
              value={detail.visitorData.last_name ?? "—"}
            />
            <DetailRow
              label="Age range"
              value={detail.visitorData.birth_date ?? "—"}
            />
          </>
        )}

        {detail.invoiceData && (
          <>
            <DetailRow
              label="Company"
              value={detail.invoiceData.invoice_company_name}
            />
            <DetailRow
              label="Address"
              value={`${detail.invoiceData.invoice_address}, ${detail.invoiceData.invoice_city}, ${detail.invoiceData.invoice_country}`}
            />
          </>
        )}

        {detail.visitingHours && detail.visitingHours.length > 0 && (
          <div className="py-2">
            <dt className="text-sm text-gray-500 mb-1">Visiting hours</dt>
            <dd className="space-y-1 text-sm">
              {detail.visitingHours.map((vh, i) => (
                <div key={i}>
                  <span className="font-medium">{getDayLabel(vh.day_id)}:</span>{" "}
                  {vh.hours.length > 0
                    ? vh.hours
                      .map((h) => `${h.open}–${h.close}`)
                      .join(", ")
                    : "—"}
                </div>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
