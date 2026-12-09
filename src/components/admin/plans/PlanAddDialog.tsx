"use client";

import { useState } from "react";
import { useForm, useFieldArray, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  PlanAdminInputSchema,
  type PlanAdminInput,
} from "@/schemas/plansSchema";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Minus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { SaveChangesButton } from "@/app/admin/components/save-changes-button";
import { MollieAccountField } from "@/components/admin/plans/mollie-account-field";
import {
  PlanLimitsFields,
  type PlanAddonChoice,
} from "@/components/admin/plans/plan-limits-fields";
import type { MollieAccountOption } from "@/lib/mollie/accounts";

interface PlanAddDialogProps {
  mollieAccounts: MollieAccountOption[];
  addons: PlanAddonChoice[];
  onSave: (newPlan: PlanAdminInput) => void;
  onClose: () => void;
}

export default function PlanAddDialog({
  mollieAccounts,
  addons,
  onSave,
  onClose,
}: PlanAddDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const methods = useForm<PlanAdminInput>({
    resolver: zodResolver(PlanAdminInputSchema),
    defaultValues: {
      plan_label: "",
      plan_price: 0,
      plan_currency: "EUR",
      currency_logo: "€",
      plan_description: "",
      plan_items: [{ label: "" }],
      is_participant_enabled: true,
      plan_max_images: 3,
      max_events: 6,
      allows_invoice: true,
      allowed_addon_ids: [],
      mollie_account_id: null,
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    control,
  } = methods;

  const { fields, append, remove } = useFieldArray({
    control,
    name: "plan_items",
  });

  const onSubmit = async (data: PlanAdminInput) => {
    setIsSubmitting(true);
    try {
      await onSave(data);
      toast({
        title: "Plan created",
        description: `${data.plan_label} plan has been successfully created.`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description:
          error instanceof Error
            ? error.message
            : "Failed to create the plan. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="max-w-[90%] max-h-[90%] overflow-y-scroll text-black">
        <DialogHeader>
          <DialogTitle>Add New Participant Plan</DialogTitle>
        </DialogHeader>
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="plan_label">Plan Label</Label>
              <Input id="plan_label" {...register("plan_label")} />
              {errors.plan_label && (
                <p className="text-red-500">{errors.plan_label.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="plan_price">Plan Price</Label>
              <Input
                id="plan_price"
                type="number"
                min={0}
                step="any"
                {...register("plan_price", { valueAsNumber: true })}
              />
              {errors.plan_price && (
                <p className="text-red-500">{errors.plan_price.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="plan_currency">Plan Currency</Label>
              <Input id="plan_currency" {...register("plan_currency")} />
              {errors.plan_currency && (
                <p className="text-red-500">{errors.plan_currency.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="currency_logo">Currency Logo</Label>
              <Input id="currency_logo" {...register("currency_logo")} />
              {errors.currency_logo && (
                <p className="text-red-500">{errors.currency_logo.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="plan_description">Plan Description</Label>
              <Textarea
                id="plan_description"
                {...register("plan_description")}
              />
              {errors.plan_description && (
                <p className="text-red-500">
                  {errors.plan_description.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="plan_max_images">Max profile images</Label>
              <Input
                id="plan_max_images"
                type="number"
                min={0}
                {...register("plan_max_images", { valueAsNumber: true })}
              />
              {errors.plan_max_images && (
                <p className="text-red-500">
                  {errors.plan_max_images.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="max_events">Max events</Label>
              <Input
                id="max_events"
                type="number"
                min={0}
                {...register("max_events", { valueAsNumber: true })}
              />
              {errors.max_events && (
                <p className="text-red-500">{errors.max_events.message}</p>
              )}
            </div>
            <div>
              <MollieAccountField options={mollieAccounts} />
            </div>
            <PlanLimitsFields addons={addons} />
            <div>
              <Label>Plan Items</Label>
              {fields.map((field, index) => (
                <div
                  key={field.id}
                  className="flex items-center space-x-2 mt-2"
                >
                  <Input
                    {...register(`plan_items.${index}.label` as const)}
                    defaultValue={field.label}
                    placeholder="Item description"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => remove(index)}
                    aria-label="Remove item"
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {errors.plan_items && (
                <p className="text-red-500">{errors.plan_items.message}</p>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => append({ label: "" })}
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Item
              </Button>
            </div>
            <SaveChangesButton
              isSubmitting={isSubmitting}
              watchFields={[
                "plan_label",
                "plan_price",
                "plan_currency",
                "currency_logo",
                "plan_description",
                "plan_items",
                "plan_max_images",
                "max_events",
                "mollie_account_id",
                "allows_invoice",
                "allowed_addon_ids",
              ]}
              className="w-full"
            />
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
