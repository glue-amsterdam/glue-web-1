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

type DeclineDialogProps = {
  isOpen: boolean;
  isSubmitting: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export const DeclineDialog = ({
  isOpen,
  isSubmitting,
  onOpenChange,
  onConfirm,
}: DeclineDialogProps) => {
  const handleConfirm = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    onConfirm();
  };

  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent aria-busy={isSubmitting} className="text-black">
        <AlertDialogHeader>
          <AlertDialogTitle>Decline participant?</AlertDialogTitle>
          <AlertDialogDescription>
            This cancels open payment orders. Closing this dialog leaves the
            application unchanged.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {isSubmitting ? (
          <p className="text-sm text-gray-700" role="status">
            Saving this decision...
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleConfirm} disabled={isSubmitting}>
            {isSubmitting ? "Declining..." : "Decline"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
