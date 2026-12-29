"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import LoadingSpinner from "@/app/components/LoadingSpinner";
import { SettleExternalDialog } from "@/app/dashboard/[userId]/participant-details/settle-external-dialog";
import type { PaymentView } from "@/lib/payments/get-participant-payment-view";
import type { InvoiceData } from "@/schemas/invoiceSchemas";
import { useToast } from "@/hooks/use-toast";

type PaymentModerationCardProps = {
  targetUserId: string;
  payment: PaymentView | null;
  invoiceData: InvoiceData | null;
};

const REGIME_LABELS: Record<string, string> = {
  direct: "Payment link after approval",
  invoice_first: "Invoice first",
};

const STATUS_LABELS: Record<string, string> = {
  awaiting_approval: "Awaiting approval",
  awaiting_invoice: "Awaiting invoice",
  awaiting_payment: "Awaiting payment",
  paid: "Paid",
  waived: "Waived",
  canceled: "Canceled",
};

const formatMoney = (currency: string | null, amount: number | null | undefined) => {
  const value = Number.isFinite(amount) ? Number(amount).toFixed(2) : "0.00";
  return `${currency ?? "EUR"} ${value}`;
};

const DetailRow = ({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) => {
  if (!value?.trim()) return null;

  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-[10rem_1fr] sm:gap-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </dt>
      <dd className="break-all text-sm text-gray-900">{value}</dd>
    </div>
  );
};

const hasText = (value: string | null | undefined) => Boolean(value?.trim());

const hasCompanyInvoiceDetails = (invoiceData: InvoiceData | null) =>
  Boolean(
    invoiceData &&
      [
        invoiceData.invoice_company_name,
        invoiceData.invoice_address,
        invoiceData.invoice_zip_code,
        invoiceData.invoice_city,
        invoiceData.invoice_country,
        invoiceData.invoice_extra,
      ].some(hasText)
  );

export const PaymentModerationCard = ({
  targetUserId,
  payment,
  invoiceData,
}: PaymentModerationCardProps) => {
  const [pending, setPending] = useState(false);
  const [settleDialogOpen, setSettleDialogOpen] = useState(false);
  const [detail, setDetail] = useState(payment?.mollieDetail ?? "");
  const { toast } = useToast();
  const router = useRouter();

  useEffect(() => {
    setDetail(payment?.mollieDetail ?? "");
  }, [payment?.mollieDetail]);

  if (!payment) return null;

  const regimeLabel =
    REGIME_LABELS[payment.regime ?? ""] ?? payment.regime ?? "Unknown";
  const statusLabel =
    STATUS_LABELS[payment.status ?? ""] ?? payment.status ?? "Unknown";
  const isInvoiceFirst = payment.regime === "invoice_first";
  const isExternal = payment.settlementChannel === "external";
  const canEditInvoiceNumber =
    isInvoiceFirst &&
    !isExternal &&
    payment.status === "awaiting_payment" &&
    !payment.molliePaymentId;
  const showInvoiceNumber =
    isInvoiceFirst &&
    !isExternal &&
    payment.status !== "awaiting_approval";
  const showCompanyInvoiceDetails = hasCompanyInvoiceDetails(invoiceData);
  const showBillingDetails = showCompanyInvoiceDetails || Boolean(payment.billing);

  const handleSaveInvoiceNumber = async () => {
    setPending(true);
    try {
      const response = await fetch(
        `/api/participants/${targetUserId}/payment-detail`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mollieDetail: detail }),
        }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof body.error === "string"
            ? body.error
            : "Could not save the invoice number"
        );
      }
      toast({
        title: "Invoice number saved",
        description: detail.trim()
          ? "The Mollie payment description now starts with this invoice number."
          : "The Mollie payment description no longer includes an invoice number.",
      });
      router.refresh();
    } catch (error) {
      toast({
        title: "Could not save the invoice number",
        description: error instanceof Error ? error.message : "Try again",
        variant: "destructive",
      });
    } finally {
      setPending(false);
    }
  };

  const run = async (
    path: "enable-payment" | "resend-payment-link" | "settle-external",
    success: { title: string; description: string },
    failureTitle: string
  ) => {
    setPending(true);
    try {
      const response = await fetch(
        `/api/participants/${targetUserId}/${path}`,
        { method: "POST" }
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof body.error === "string" ? body.error : "Request failed"
        );
      }
      toast(success);
      router.refresh();
    } catch (error) {
      toast({
        title: failureTitle,
        description: error instanceof Error ? error.message : "Try again",
        variant: "destructive",
      });
    } finally {
      setPending(false);
    }
  };

  const handleOpenSettleDialog = () => {
    setSettleDialogOpen(true);
  };

  const handleSettleDialogOpenChange = (open: boolean) => {
    if (pending) return;
    setSettleDialogOpen(open);
  };

  const handleConfirmSettleExternal = async () => {
    if (pending) return;
    await run(
      "settle-external",
      {
        title: "Outside payment recorded",
        description:
          "The participant is now active. No Mollie link was created.",
      },
      "Could not record the outside payment"
    );
    setSettleDialogOpen(false);
  };

  return (
    <div
      className="space-y-4 rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-900"
      data-testid="payment-moderation-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold">Payment</p>
          <p className="mt-1 text-xs text-gray-500">
            Order breakdown and billing details for invoicing
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded border border-gray-300 bg-gray-50 px-2 py-1 text-xs font-medium">
            {regimeLabel}
          </span>
          <span
            className="rounded border border-gray-300 bg-gray-50 px-2 py-1 text-xs font-medium"
            data-testid="payment-moderation-status"
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {isInvoiceFirst && isExternal && payment.status === "awaiting_invoice" ? (
        <div
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
          role="status"
        >
          <p className="font-medium"></p>
          <p className="mt-1 text-xs leading-relaxed">
            This participant stays inactive until you confirm the payment was
            arranged.
          </p>
        </div>
      ) : null}

      {isInvoiceFirst && !isExternal && payment.status === "awaiting_invoice" ? (
        <div
          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
          role="status"
        >
          <p className="font-medium">Invoice required before payment link</p>
          <p className="mt-1 text-xs leading-relaxed">
            This participant asked to be invoiced first. Prepare the invoice
            with the details below. The Mollie payment link is only sent after
            you confirm the invoice was sent.
          </p>
        </div>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
          Amount due
        </p>
        <dl className="space-y-2 border border-gray-100 bg-gray-50 p-3">
          <div className="flex items-baseline justify-between gap-4">
            <dt>{payment.planLabel ?? "Plan"}</dt>
            <dd className="tabular-nums">
              {formatMoney(payment.currency, payment.planAmount)}
            </dd>
          </div>
          {payment.addons.map((addon) => (
            <div
              key={addon.id || addon.label}
              className="flex items-baseline justify-between gap-4"
            >
              <dt>
                {addon.label}
                {addon.quantity > 1 ? ` × ${addon.quantity}` : ""}
              </dt>
              <dd className="tabular-nums">
                {formatMoney(payment.currency, addon.price * addon.quantity)}
              </dd>
            </div>
          ))}
          {payment.discountPercent > 0 ? (
            <div className="flex items-baseline justify-between gap-4 text-gray-600">
              <dt>
                Discount {payment.discountPercent}% on {payment.discountScope}
              </dt>
              <dd />
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-4 border-t border-gray-200 pt-2 font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">
              {formatMoney(payment.currency, payment.totalAmount)}
            </dd>
          </div>
        </dl>
      </div>

      {showBillingDetails ? (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            Billing details
          </p>
          <dl className="space-y-3 border border-gray-100 p-3">
            {showCompanyInvoiceDetails ? (
              <>
                <DetailRow
                  label="Company"
                  value={invoiceData?.invoice_company_name}
                />
                <DetailRow
                  label="Address"
                  value={invoiceData?.invoice_address}
                />
                <DetailRow
                  label="Zip code"
                  value={invoiceData?.invoice_zip_code}
                />
                <DetailRow label="City" value={invoiceData?.invoice_city} />
                <DetailRow
                  label="Country"
                  value={invoiceData?.invoice_country}
                />
                <DetailRow
                  label="Additional info"
                  value={invoiceData?.invoice_extra}
                />
              </>
            ) : null}
            {payment.billing ? (
              <>
                <DetailRow
                  label="AP contact"
                  value={payment.billing.accounts_payable_name}
                />
                <DetailRow
                  label="Invoice email"
                  value={payment.billing.invoice_email}
                />
                <DetailRow label="VAT number" value={payment.billing.vat_number} />
                <DetailRow label="KVK number" value={payment.billing.kvk_number} />
                <DetailRow label="PO number" value={payment.billing.po_number} />
                <DetailRow
                  label="Vendor number"
                  value={payment.billing.vendor_number}
                />
                <DetailRow
                  label="Internal ref"
                  value={payment.billing.internal_reference}
                />
              </>
            ) : null}
          </dl>
        </div>
      ) : (
        <p className="text-xs text-gray-500">
          No billing details on file
          {isInvoiceFirst
            ? " — invoice-first applications should include them."
            : "."}
        </p>
      )}

      {showInvoiceNumber && canEditInvoiceNumber ? (
        <div className="space-y-2">
          <label htmlFor="payment-mollie-detail" className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Invoice number for Exact
          </label>
          <input
            id="payment-mollie-detail"
            value={detail}
            data-testid="payment-mollie-detail"
            aria-describedby="payment-mollie-detail-hint"
            className="mt-1 w-full border border-gray-300 px-2 py-1.5 text-sm"
            onChange={(event) => setDetail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              void handleSaveInvoiceNumber();
            }}
          />
          <p id="payment-mollie-detail-hint" className="text-xs text-gray-500">
            Optional. Exact matches this number when it is on the Mollie
            description. You can leave it empty or correct it until the
            participant pays.
          </p>
          <button
            type="button"
            className="border border-black px-3 py-1.5 text-sm cursor-pointer hover:scale-95"
            data-testid="save-mollie-detail"
            disabled={pending}
            onClick={() => void handleSaveInvoiceNumber()}
          >
            Save invoice number
          </button>
        </div>
      ) : null}

      {showInvoiceNumber && !canEditInvoiceNumber ? (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            Invoice number for Exact
          </p>
          <p
            className="border border-gray-100 p-3 text-sm text-gray-900"
            data-testid="payment-mollie-detail-readonly"
          >
            {payment.mollieDetail?.trim() || "Not set"}
          </p>
        </div>
      ) : null}

      {payment.status === "awaiting_invoice" ||
      (payment.status === "awaiting_payment" && payment.paymentUrl) ? (
        <div aria-busy={pending}>
          {pending ? (
            <div role="status" aria-live="polite" aria-label="Updating payment">
              <LoadingSpinner />
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {payment.status === "awaiting_invoice" && isExternal ? (
                <button
                  type="button"
                  className="border border-black px-3 py-1.5 text-sm cursor-pointer hover:scale-95"
                  aria-label="Mark the outside payment as received"
                  data-testid="settle-external-payment"
                  onClick={handleOpenSettleDialog}
                >
                  Payment arranged outside
                </button>
              ) : null}
              {payment.status === "awaiting_invoice" && !isExternal ? (
                <button
                  type="button"
                  className="border border-black px-3 py-1.5 text-sm cursor-pointer hover:scale-95"
                  aria-label="Mark invoice as sent and enable payment link"
                  data-testid="enable-payment-link"
                  onClick={() =>
                    void run(
                      "enable-payment",
                      {
                        title: "Payment link sent",
                        description:
                          "Invoice marked as sent and the Mollie payment link was emailed to the participant.",
                      },
                      "Could not enable payment link"
                    )
                  }
                >
                  Invoice sent — enable payment link
                </button>
              ) : null}
              {payment.status === "awaiting_payment" && payment.paymentUrl ? (
                <button
                  type="button"
                  className="border border-black px-3 py-1.5 text-sm cursor-pointer hover:scale-95"
                  aria-label="Resend payment link email"
                  onClick={() =>
                    void run(
                      "resend-payment-link",
                      {
                        title: "Payment link resent",
                        description:
                          "The payment link email was sent again to the participant.",
                      },
                      "Could not resend payment link"
                    )
                  }
                >
                  Resend payment link
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <SettleExternalDialog
        isOpen={settleDialogOpen}
        isSubmitting={pending}
        onOpenChange={handleSettleDialogOpenChange}
        onConfirm={() => void handleConfirmSettleExternal()}
      />
    </div>
  );
};
