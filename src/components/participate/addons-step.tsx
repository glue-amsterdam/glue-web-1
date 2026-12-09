"use client";

import { useState } from "react";
import Image from "next/image";
import { QuantityStepper } from "@/components/addons/quantity-stepper";
import BigButton from "@/components/big-button";
import { computeOrderTotal } from "@/lib/payments/compute-order-total";

export type ParticipateAddon = {
  id: string;
  label: string;
  description: string;
  price: number;
  currency: string;
  max_quantity?: number | null;
  image_url?: string | null;
};

export type AddonSelection = {
  id: string;
  quantity: number;
};

type AddonsStepProps = {
  planPrice: number;
  planCurrency: string;
  addons: ParticipateAddon[];
  defaultSelections?: AddonSelection[];
  onSubmit: (addons: AddonSelection[]) => void;
  onBack: () => void;
};

const formatMoney = (currency: string, amount: number) =>
  `${currency} ${amount.toFixed(2)}`;

const selectionsFrom = (selections: AddonSelection[]) =>
  Object.fromEntries(selections.map((item) => [item.id, item.quantity]));

export const AddonsStep = ({
  planPrice,
  planCurrency,
  addons,
  defaultSelections = [],
  onSubmit,
  onBack,
}: AddonsStepProps) => {
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    selectionsFrom(defaultSelections)
  );
  const selected = addons.filter((addon) => quantities[addon.id] != null);
  const total = computeOrderTotal({
    planPrice,
    addons: selected.map((addon) => ({
      price: addon.price,
      quantity: quantities[addon.id] ?? 1,
    })),
  });

  const handleToggle = (addonId: string) => {
    setQuantities((current) => {
      if (current[addonId] != null) {
        const next = { ...current };
        delete next[addonId];
        return next;
      }
      return { ...current, [addonId]: 1 };
    });
  };

  const handleQuantityChange = (addonId: string, quantity: number) => {
    setQuantities((current) => ({ ...current, [addonId]: quantity }));
  };

  return (
    <form
      className="mx-auto w-full max-w-(--field-max-width) space-y-5 lg:max-w-[720px]"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(
          selected.map((addon) => ({
            id: addon.id,
            quantity: quantities[addon.id] ?? 1,
          }))
        );
      }}
    >
      {addons.length === 0 ? (
        <p className="body-text">
          No optional add-ons are available. Continue with the package price.
        </p>
      ) : (
        <ul className="flex flex-col">
          {addons.map((addon) => {
            const quantity = quantities[addon.id];
            const isSelected = quantity != null;
            return (
              <li key={addon.id} className="">
                <div className="flex items-start gap-4 py-4">
                  <label className="mt-1 flex shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggle(addon.id)}
                      aria-label={addon.label}
                      className="size-5 accent-(--primary-color)"
                    />
                  </label>
                  <span className="min-w-0 flex-1">
                    <span className="block small-title-text">{addon.label}</span>
                    <span className="mt-1 block small-title-text tabular-nums">
                      {formatMoney(addon.currency, addon.price)}
                    </span>
                    {addon.description ? (
                      <span className="mt-2 block body-text text-(--black-color)/80">
                        {addon.description}
                      </span>
                    ) : null}
                    {isSelected ? (
                      <span className="mt-3 block">
                        <QuantityStepper
                          value={quantity}
                          max={addon.max_quantity ?? null}
                          label={addon.label}
                          onChange={(next) => handleQuantityChange(addon.id, next)}
                        />
                      </span>
                    ) : null}
                  </span>
                  {addon.image_url ? (
                    <span className="relative h-24 w-32 shrink-0 overflow-hidden sm:h-32 sm:w-44">
                      <Image
                        src={addon.image_url}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="176px"
                      />
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex items-baseline justify-between border-t border-(--black-color) pt-4">
        <span className="body-text">Total</span>
        <span className="small-title-text tabular-nums">
          {formatMoney(planCurrency, total.totalAmount)}
        </span>
      </div>
      <div className="flex items-end justify-between">
        <button type="button" onClick={onBack} className="cursor-pointer body-text">
          Back
        </button>
        <BigButton as="submit" label="next step" mode="navbar" />
      </div>
    </form>
  );
};
