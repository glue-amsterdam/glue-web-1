"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cancelAddonOrderAction } from "@/app/actions/addon-orders";
import { MolliePayButton } from "@/components/payments/mollie-pay-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  AddonPurchase,
  AddonPurchaseStatus,
} from "@/lib/addons/addon-purchase";

type AddonPurchasesListProps = {
  purchases: AddonPurchase[];
  userId: string;
  canManage: boolean;
};

const formatWhen = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const formatMoney = (currency: string, amount: number) =>
  `${currency} ${amount.toFixed(2)}`;

const purchaseKey = (purchase: AddonPurchase) =>
  `${purchase.source}-${purchase.lineId}`;

const statusLabel: Record<AddonPurchaseStatus, string> = {
  pending: "Unpaid",
  paid: "Paid",
  canceled: "Canceled",
};

const statusClassName: Record<AddonPurchaseStatus, string> = {
  pending: "border border-yellow-300 bg-yellow-50 text-yellow-800",
  paid: "bg-green-100 text-green-800",
  canceled: "bg-red-100 text-red-800",
};

const StatusPill = ({ status }: { status: AddonPurchaseStatus }) => (
  <span
    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusClassName[status]}`}
  >
    {statusLabel[status]}
  </span>
);

export const AddonPurchasesList = ({
  purchases,
  userId,
  canManage,
}: AddonPurchasesListProps) => {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const selectedPurchase =
    purchases.find((purchase) => purchaseKey(purchase) === selectedKey) ??
    null;

  const handleOpenPurchase = (purchase: AddonPurchase) => {
    setSelectedKey(purchaseKey(purchase));
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (!open) setSelectedKey(null);
  };

  const handleCancel = async (orderId: string) => {
    setError(null);
    setPendingOrderId(orderId);
    try {
      const result = await cancelAddonOrderAction(orderId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSelectedKey(null);
      router.refresh();
    } catch {
      setError("Could not cancel this order.");
    } finally {
      setPendingOrderId(null);
    }
  };

  if (purchases.length === 0) {
    return <p>You have not bought any add-ons yet.</p>;
  }

  const lineTotal = selectedPurchase
    ? selectedPurchase.unitPrice * selectedPurchase.quantity
    : 0;
  const canPayDashboard =
    selectedPurchase !== null &&
    canManage &&
    selectedPurchase.source === "addon_order" &&
    selectedPurchase.status === "pending" &&
    Boolean(selectedPurchase.paymentUrl);
  const canCancel =
    selectedPurchase !== null &&
    canManage &&
    selectedPurchase.source === "addon_order" &&
    selectedPurchase.status === "pending";
  const canPayWithParticipation =
    selectedPurchase !== null &&
    selectedPurchase.source === "application" &&
    selectedPurchase.status === "pending";

  return (
    <div className="space-y-3">
      {error && !selectedPurchase ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="space-y-3">
        {purchases.map((purchase) => (
          <li key={purchaseKey(purchase)} data-testid="addon-purchase">
            <button
              type="button"
              className="flex w-full cursor-pointer items-center justify-between gap-3 border border-black p-3 text-left"
              aria-haspopup="dialog"
              aria-label={`${purchase.label}, ${statusLabel[purchase.status]}`}
              onClick={() => handleOpenPurchase(purchase)}
            >
              <span className="font-medium">
                {purchase.label}
                {purchase.quantity > 1 ? (
                  <span className="ml-2 tabular-nums font-normal">
                    × {purchase.quantity}
                  </span>
                ) : null}
              </span>
              <StatusPill status={purchase.status} />
            </button>
          </li>
        ))}
      </ul>

      <Dialog open={selectedPurchase !== null} onOpenChange={handleDialogOpenChange}>
        {selectedPurchase ? (
          <DialogContent className="max-w-sm text-black">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between gap-3 pr-6">
                <span>{selectedPurchase.label}</span>
                <StatusPill status={selectedPurchase.status} />
              </DialogTitle>
              <DialogDescription>
                {selectedPurchase.quantity} ×{" "}
                {formatMoney(
                  selectedPurchase.currency,
                  selectedPurchase.unitPrice
                )}
              </DialogDescription>
            </DialogHeader>

            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt>Quantity</dt>
                <dd className="tabular-nums">{selectedPurchase.quantity}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Unit price</dt>
                <dd className="tabular-nums">
                  {formatMoney(
                    selectedPurchase.currency,
                    selectedPurchase.unitPrice
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Total</dt>
                <dd className="tabular-nums">
                  {formatMoney(selectedPurchase.currency, lineTotal)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Bought</dt>
                <dd>{formatWhen(selectedPurchase.purchasedAt)}</dd>
              </div>
              {selectedPurchase.paidAt ? (
                <div className="flex justify-between gap-3">
                  <dt>Paid</dt>
                  <dd>{formatWhen(selectedPurchase.paidAt)}</dd>
                </div>
              ) : null}
              {selectedPurchase.fulfilledAt ? (
                <div className="flex justify-between gap-3">
                  <dt>Delivered</dt>
                  <dd>{formatWhen(selectedPurchase.fulfilledAt)}</dd>
                </div>
              ) : null}
            </dl>

            {error ? (
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
            ) : null}

            {canPayWithParticipation ? (
              <Link
                href={`/dashboard/${userId}/payment`}
                className="inline-block text-sm underline"
                tabIndex={0}
                aria-label={`Pay for ${selectedPurchase.label} with your participation`}
              >
                Pay with your participation
              </Link>
            ) : null}
            {canPayDashboard && selectedPurchase.paymentUrl ? (
              <MolliePayButton href={selectedPurchase.paymentUrl} />
            ) : null}
            {canCancel ? (
              <button
                type="button"
                className="cursor-pointer text-left text-sm underline"
                disabled={pendingOrderId === selectedPurchase.orderId}
                onClick={() => void handleCancel(selectedPurchase.orderId)}
                aria-label={`Cancel unpaid order for ${selectedPurchase.label}`}
              >
                Cancel
              </button>
            ) : null}
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
};
