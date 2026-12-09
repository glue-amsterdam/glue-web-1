"use client";

import { useFormContext } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
type PlanLimitsForm = {
  allows_invoice: boolean;
  allowed_addon_ids: string[];
};

export type PlanAddonChoice = {
  id: string;
  label: string;
  isEnabled: boolean;
};

type PlanLimitsFieldsProps = {
  addons: PlanAddonChoice[];
};

export const PlanLimitsFields = ({ addons }: PlanLimitsFieldsProps) => {
  const { watch, setValue } = useFormContext<PlanLimitsForm>();
  const allowsInvoice = watch("allows_invoice");
  const selectedIds = watch("allowed_addon_ids") ?? [];

  const handleInvoiceChange = (checked: boolean | "indeterminate") => {
    setValue("allows_invoice", checked === true, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleToggleAddon = (addonId: string) => {
    const next = selectedIds.includes(addonId)
      ? selectedIds.filter((id) => id !== addonId)
      : [...selectedIds, addonId];
    setValue("allowed_addon_ids", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Checkbox
          id="allows_invoice"
          checked={allowsInvoice}
          onCheckedChange={handleInvoiceChange}
        />
        <Label htmlFor="allows_invoice">Allow invoice payment</Label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Allowed add-ons</legend>
        <p className="text-sm text-muted-foreground">
          Checked add-ons can be selected during registration and bought later
          in the dashboard.
        </p>
        {addons.length === 0 ? (
          <p className="text-sm text-muted-foreground">No add-ons exist yet.</p>
        ) : (
          <ul className="space-y-2">
            {addons.map((addon) => {
              const inputId = `plan-addon-${addon.id}`;
              return (
                <li key={addon.id}>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={inputId}
                      checked={selectedIds.includes(addon.id)}
                      onCheckedChange={() => handleToggleAddon(addon.id)}
                    />
                    <Label htmlFor={inputId}>
                      {addon.label}
                      {addon.isEnabled ? "" : " (disabled)"}
                    </Label>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>
    </div>
  );
};
