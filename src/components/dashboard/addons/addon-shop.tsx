"use client";

import { useState } from "react";
import Image from "next/image";
import { createAddonOrderAction } from "@/app/actions/addon-orders";
import { QuantityStepper } from "@/components/addons/quantity-stepper";
import BigButton from "@/components/big-button";
import { computeOrderTotal } from "@/lib/payments/compute-order-total";

export type ShopAddon = {
  id: string;
  label: string;
  description: string;
  price: number;
  currency: string;
  maxQuantity: number | null;
  imageUrl: string | null;
};

type AddonShopProps = {
  addons: ShopAddon[];
  ownedByAddonId?: Record<string, number>;
};

const remainingQuantity = (maxQuantity: number | null, owned: number) => {
  if (maxQuantity == null) return null;
  return Math.max(0, maxQuantity - owned);
};

const formatMoney = (currency: string, amount: number) =>
  `${currency} ${amount.toFixed(2)}`;

export const AddonShop = ({
  addons,
  ownedByAddonId = {},
}: AddonShopProps) => {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const selected = addons.filter((addon) => {
    if (quantities[addon.id] == null) return false;
    const remaining = remainingQuantity(
      addon.maxQuantity,
      ownedByAddonId[addon.id] ?? 0
    );
    return remaining !== 0;
  });
  const currency = selected[0]?.currency ?? addons[0]?.currency ?? "EUR";
  const total = computeOrderTotal({
    planPrice: 0,
    addons: selected.map((addon) => ({
      price: addon.price,
      quantity: quantities[addon.id] ?? 1,
    })),
  });

  const handleToggle = (addonId: string) => {
    const addon = addons.find((item) => item.id === addonId);
    const remaining = addon
      ? remainingQuantity(
          addon.maxQuantity,
          ownedByAddonId[addon.id] ?? 0
        )
      : 0;
    if (remaining === 0) return;

    setQuantities((current) => {
      if (current[addonId] != null) {
        const next = { ...current };
        delete next[addonId];
        return next;
      }
      return { ...current, [addonId]: 1 };
    });
  };

  const handleBuy = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await createAddonOrderAction(
        selected.map((addon) => ({
          id: addon.id,
          quantity: quantities[addon.id] ?? 1,
        }))
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.href = result.paymentUrl;
    } catch {
      setError("Could not start the payment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (addons.length === 0) {
    return <p>No add-ons are available right now.</p>;
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleBuy();
      }}
    >
      <ul className="flex flex-col">
        {addons.map((addon) => {
          const quantity = quantities[addon.id];
          const remaining = remainingQuantity(
            addon.maxQuantity,
            ownedByAddonId[addon.id] ?? 0
          );
          const isMaxReached = remaining === 0;
          const isSelected = quantity != null && !isMaxReached;
          return (
            <li key={addon.id} className="flex items-start gap-4 border-b py-4">
              <label
                className={`mt-1 flex shrink-0 ${isMaxReached ? "" : "cursor-pointer"}`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  disabled={isMaxReached}
                  onChange={() => handleToggle(addon.id)}
                  aria-label={
                    isMaxReached
                      ? `${addon.label}, Max reached`
                      : addon.label
                  }
                  className="size-5 accent-(--primary-color) disabled:cursor-not-allowed"
                />
              </label>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{addon.label}</span>
                  {isMaxReached ? (
                    <span className="inline-flex items-center rounded-full border border-yellow-300 bg-yellow-50 px-2.5 py-0.5 text-xs font-medium text-yellow-800">
                      Max reached
                    </span>
                  ) : null}
                </span>
                <span className="mt-1 block tabular-nums">
                  {formatMoney(addon.currency, addon.price)}
                </span>
                {addon.description ? (
                  <span className="mt-2 block text-sm text-black/80">
                    {addon.description}
                  </span>
                ) : null}
                {quantity != null && !isMaxReached ? (
                  <span className="mt-3 block">
                    <QuantityStepper
                      value={quantity}
                      max={remaining}
                      label={addon.label}
                      onChange={(next) =>
                        setQuantities((current) => ({
                          ...current,
                          [addon.id]: next,
                        }))
                      }
                    />
                  </span>
                ) : null}
              </span>
              {addon.imageUrl ? (
                <span className="relative h-20 w-28 shrink-0 overflow-hidden">
                  <Image
                    src={addon.imageUrl}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="112px"
                  />
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="flex items-baseline justify-between pt-4">
        <span>Total</span>
        <span className="tabular-nums">{formatMoney(currency, total.totalAmount)}</span>
      </div>
      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
      <BigButton
        as="submit"
        label={isSubmitting ? "starting payment" : "pay now"}
        mode="navbar"
        disabled={isSubmitting || selected.length === 0}
      />
    </form>
  );
};
