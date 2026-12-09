"use client";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MollieAccountOption } from "@/lib/mollie/accounts";
import { useFormContext } from "react-hook-form";

type MollieAccountFieldProps = {
  options: MollieAccountOption[];
};

export const MollieAccountField = ({ options }: MollieAccountFieldProps) => {
  const { setValue, watch, formState } = useFormContext<{
    mollie_account_id: string | null;
  }>();
  const current = watch("mollie_account_id");
  const known = options.some((option) => option.id === current);

  const handleValueChange = (value: string) => {
    setValue("mollie_account_id", value, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  if (options.length === 0) {
    return (
      <div>
        <Label htmlFor="mollie_account_id">Bank destination</Label>
        <p id="mollie_account_id" className="text-sm text-muted-foreground">
          No named Mollie accounts are configured. Charges for this plan use
          MOLLIE_API_KEY.
        </p>
      </div>
    );
  }

  return (
    <div>
      <Label htmlFor="mollie_account_id">Bank destination</Label>
      <Select
        value={current ?? undefined}
        onValueChange={handleValueChange}
      >
        <SelectTrigger id="mollie_account_id" aria-label="Bank destination">
          <SelectValue placeholder="Select a bank destination" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.label}
            </SelectItem>
          ))}
          {current && !known ? (
            <SelectItem value={current}>{current}</SelectItem>
          ) : null}
        </SelectContent>
      </Select>
      {formState.errors.mollie_account_id?.message ? (
        <p className="text-red-500">
          {String(formState.errors.mollie_account_id.message)}
        </p>
      ) : null}
      {current && !known ? (
        <p className="text-sm text-muted-foreground">
          This destination is no longer configured. Choose another account
          before saving.
        </p>
      ) : null}
    </div>
  );
};
