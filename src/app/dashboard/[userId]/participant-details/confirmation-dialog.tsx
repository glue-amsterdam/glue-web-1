"use client";

import { useEffect, useState, type MouseEvent } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  applyOrderDiscount,
  type DiscountScope,
} from "@/lib/payments/apply-order-discount";
import type { PaymentView } from "@/lib/payments/get-participant-payment-view";
import { cn } from "@/lib/utils";

export type AcceptanceChoice = {
  settlement: "mollie" | "external" | null;
  discountPercent: number;
  discountScope: DiscountScope;
  mollieDetail: string;
};

interface ConfirmationDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmSendEmail: (choice: AcceptanceChoice) => void;
  onAcceptWithoutEmail: (choice: AcceptanceChoice) => void;
  onCancel: () => void;
  isSubmitting?: boolean;
  payment?: PaymentView | null;
  paymentRegime?: string | null;
  invoiceEmail?: string | null;
}

const formatMoney = (currency: string, amount: number) =>
  `${currency} ${amount.toFixed(2)}`;

const parsePercent = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
  return parsed;
};

export function ConfirmationDialog({
  isOpen,
  onOpenChange,
  onConfirmSendEmail,
  onAcceptWithoutEmail,
  onCancel,
  isSubmitting = false,
  payment,
  paymentRegime,
  invoiceEmail,
}: ConfirmationDialogProps) {
  const isInvoiceFirst = (payment?.regime ?? paymentRegime) === "invoice_first";
  const currency = payment?.currency ?? "EUR";
  const [channel, setChannel] = useState<"mollie" | "external" | null>(null);
  const [percentText, setPercentText] = useState("0");
  const [scope, setScope] = useState<DiscountScope>("none");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setChannel(null);
    setPercentText("0");
    setScope("none");
    setDetail("");
    setError(null);
  }, [isOpen]);

  const showMollieOptions = !isInvoiceFirst || channel === "mollie";
  const percent = parsePercent(percentText);
  const preview =
    payment && showMollieOptions && percent !== null
      ? applyOrderDiscount({
          planPrice: payment.planAmount ?? 0,
          planListPrice: payment.planListPrice,
          addons: payment.addons.map((addon) => ({
            id: addon.id,
            price: addon.price,
            listPrice: addon.listPrice,
            quantity: addon.quantity,
          })),
          percent,
          scope: percent > 0 ? scope : "none",
        })
      : null;

  const buildChoice = (): AcceptanceChoice | null => {
    if (isInvoiceFirst && !channel) {
      setError("Choose how this participant will pay");
      return null;
    }
    if (percent === null) {
      setError("Discount percent must be between 0 and 100");
      return null;
    }
    if (showMollieOptions && percent > 0 && scope === "none") {
      setError("Choose where the discount applies");
      return null;
    }
    setError(null);
    return {
      settlement: isInvoiceFirst ? channel : null,
      discountPercent: showMollieOptions ? percent : 0,
      discountScope: showMollieOptions && percent > 0 ? scope : "none",
      mollieDetail:
        isInvoiceFirst && channel === "mollie" ? detail.trim() : "",
    };
  };

  const handleSendEmail = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const choice = buildChoice();
    if (!choice) return;
    onConfirmSendEmail(choice);
  };

  const handleAcceptWithoutEmail = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    const choice = buildChoice();
    if (!choice) return;
    onAcceptWithoutEmail(choice);
  };

  const emailLocked = isInvoiceFirst && !channel;

  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent aria-busy={isSubmitting} className="text-black">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isInvoiceFirst
              ? "Accept participant — invoice first"
              : "Accept participant?"}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-4 text-sm text-muted-foreground">
              {isInvoiceFirst ? (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-gray-900">
                    How will they pay?
                  </legend>
                  <label className="flex items-start gap-2 text-gray-800">
                    <input
                      type="radio"
                      name="settlement-channel"
                      className="mt-1"
                      checked={channel === "mollie"}
                      data-testid="settlement-mollie"
                      onChange={() => setChannel("mollie")}
                    />
                    <span>Send Mollie payment link</span>
                  </label>
                  <label className="flex items-start gap-2 text-gray-800">
                    <input
                      type="radio"
                      name="settlement-channel"
                      className="mt-1"
                      checked={channel === "external"}
                      data-testid="settlement-external"
                      onChange={() => setChannel("external")}
                    />
                    <span>Arrange payment outside Mollie</span>
                  </label>
                </fieldset>
              ) : (
                <p>
                  Choose how to proceed. Sending the email notifies the
                  participant and includes the Mollie payment link. You can
                  also accept without email, or cancel and leave the
                  application unchanged.
                </p>
              )}

              {channel === "external" ? (
                <p>
                  No Mollie link is created. The participant stays inactive
                  until you mark the outside payment as received
                  {invoiceEmail ? (
                    <>
                      . Billing contact: <strong>{invoiceEmail}</strong>
                    </>
                  ) : null}
                  .
                </p>
              ) : null}

              {showMollieOptions ? (
                <div className="space-y-3 text-gray-900">
                  <div className="space-y-1">
                    <Label htmlFor="discount-percent">Discount %</Label>
                    <Input
                      id="discount-percent"
                      inputMode="decimal"
                      value={percentText}
                      aria-describedby="discount-percent-hint"
                      onChange={(event) => setPercentText(event.target.value)}
                    />
                    <p id="discount-percent-hint" className="text-xs text-gray-500">
                      Leave at 0 to charge the list price.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="discount-scope">Apply discount to</Label>
                    <select
                      id="discount-scope"
                      className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                      value={scope}
                      onChange={(event) =>
                        setScope(event.target.value as DiscountScope)
                      }
                    >
                      <option value="none">No discount</option>
                      <option value="plan">Package</option>
                      <option value="addons">Add-ons</option>
                      <option value="both">Package and add-ons</option>
                    </select>
                  </div>
                  {preview ? (
                    <dl className="space-y-1 border border-gray-200 bg-gray-50 p-3 text-gray-900">
                      <div className="flex justify-between gap-3">
                        <dt>{payment?.planLabel ?? "Package"}</dt>
                        <dd className="tabular-nums">
                          {formatMoney(currency, preview.planPrice)}
                        </dd>
                      </div>
                      {preview.addons.map((addon) => {
                        const source = payment?.addons.find(
                          (line) => line.id === addon.id
                        );
                        const lineTotal = addon.price * addon.quantity;
                        return (
                          <div
                            key={addon.id}
                            className="flex justify-between gap-3"
                          >
                            <dt>
                              {source?.label ?? "Add-on"}
                              {addon.quantity > 1 ? ` × ${addon.quantity}` : ""}
                            </dt>
                            <dd className="tabular-nums">
                              {formatMoney(currency, lineTotal)}
                            </dd>
                          </div>
                        );
                      })}
                      <div className="flex justify-between gap-3 border-t border-gray-200 pt-1 font-semibold">
                        <dt>Total</dt>
                        <dd className="tabular-nums">
                          {formatMoney(currency, preview.totalAmount)}
                        </dd>
                      </div>
                    </dl>
                  ) : null}
                </div>
              ) : null}

              {isInvoiceFirst && channel === "mollie" ? (
                <div className="space-y-1 text-gray-900">
                  <Label htmlFor="mollie-detail">
                    Invoice number{" "}
                    <span className="font-normal text-gray-500">(optional)</span>
                  </Label>
                  <Input
                    id="mollie-detail"
                    value={detail}
                    data-testid="mollie-detail"
                    aria-describedby="mollie-detail-hint"
                    onChange={(event) => setDetail(event.target.value)}
                  />
                  <p id="mollie-detail-hint" className="text-xs text-gray-500">
                    Exact matches this number when it is at the start of the
                    Mollie payment description. Leave it blank if you do not
                    have it yet. You can add it later, before the participant
                    pays.
                  </p>
                </div>
              ) : null}

              {isSubmitting ? (
                <p className="text-sm text-gray-700" role="status">
                  Saving this decision...
                </p>
              ) : null}

              {error ? (
                <p className="text-sm text-red-700" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <AlertDialogAction
            onClick={handleSendEmail}
            disabled={emailLocked || isSubmitting}
          >
            Send email
          </AlertDialogAction>
          <AlertDialogAction
            onClick={handleAcceptWithoutEmail}
            disabled={emailLocked || isSubmitting}
            className={cn(
              buttonVariants({ variant: "outline" }),
              "bg-background text-gray-500"
            )}
          >
            Accept without email
          </AlertDialogAction>
          <AlertDialogCancel onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
