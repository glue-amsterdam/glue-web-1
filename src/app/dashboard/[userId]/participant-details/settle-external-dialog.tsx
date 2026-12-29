"use client";

import type { MouseEvent } from "react";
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

type SettleExternalDialogProps = {
  isOpen: boolean;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export const SettleExternalDialog = ({
  isOpen,
  isSubmitting,
  onOpenChange,
  onConfirm,
}: SettleExternalDialogProps) => {
  const handleConfirm = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    onConfirm();
  };

  const handleOpenChange = (open: boolean) => {
    if (isSubmitting) return;
    onOpenChange(open);
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
      <AlertDialogContent aria-busy={isSubmitting} className="text-black">
        <AlertDialogHeader>
          <AlertDialogTitle>Record outside payment?</AlertDialogTitle>
          <AlertDialogDescription>
            This marks the payment as received, activates the participant, and
            sends a confirmation email. This cannot be undone from this screen.
            Cancel leaves the application unchanged.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {isSubmitting ? (
          <p className="text-sm text-gray-700" role="status">
            Saving this decision...
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={handleConfirm}
            disabled={isSubmitting}
            data-testid="settle-external-payment-confirm"
          >
            {isSubmitting ? "Recording..." : "Record payment"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
