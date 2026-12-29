"use client";

import { useFormContext } from "react-hook-form";
import type {
  ParticipantDetails,
  ParticipantDetailsInput,
} from "@/schemas/participantDetailsSchemas";
import { ModeratorSettings } from "@/app/dashboard/[userId]/participant-details/moderator-settings";
import { ParticipantSection } from "@/app/dashboard/[userId]/participant-details/participant-section";
import { ConfirmationDialog } from "@/app/dashboard/[userId]/participant-details/confirmation-dialog";
import { DeclineDialog } from "@/app/dashboard/[userId]/participant-details/decline-dialog";
import { ReactivationDialog } from "@/app/dashboard/[userId]/participant-details/reactivation-dialog";
import { PaymentModerationCard } from "@/app/dashboard/[userId]/participant-details/payment-moderation-card";
import { useModeratorActions } from "@/app/dashboard/[userId]/participant-details/use-moderator-actions";
import type { PaymentView } from "@/lib/payments/get-participant-payment-view";
import type { InvoiceData } from "@/schemas/invoiceSchemas";

type ModeratorPanelProps = {
  targetUserId: string;
  participantDetails: ParticipantDetails | null;
  hasExistingRecord: boolean;
  payment: PaymentView | null;
  invoiceData: InvoiceData | null;
};

export function ModeratorPanel({
  targetUserId,
  participantDetails,
  hasExistingRecord,
  payment,
  invoiceData,
}: ModeratorPanelProps) {
  const form = useFormContext<
    ParticipantDetailsInput,
    unknown,
    ParticipantDetails
  >();
  const status = form.watch("status");
  const isActive = form.watch("is_active");

  const {
    isModeratorSubmitting,
    isDialogOpen,
    isAcceptanceSubmitting,
    isDeclineDialogOpen,
    isDeclineSubmitting,
    isReactivationDialogOpen,
    setIsReactivationDialogOpen,
    handleModeratorSave,
    handleConfirmReactivation,
    handleCancelReactivation,
    handleStartAcceptance,
    handleStartDecline,
    handleConfirmDecline,
    handleConfirmSendEmail,
    handleAcceptWithoutEmail,
    handleCancelSendEmail,
    handleAcceptanceDialogOpenChange,
    handleDeclineDialogOpenChange,
    handleDeclineReactivation,
    handleReconsiderRequest,
    renderReactivationDetails,
  } = useModeratorActions({
    form,
    targetUserId,
    participantDetails,
    hasExistingRecord,
  });

  return (
    <>
      <ParticipantSection title="Moderation">
        <div className="space-y-6">
          <PaymentModerationCard
            targetUserId={targetUserId}
            payment={payment}
            invoiceData={invoiceData}
          />

          {status === "pending" && (
            <div
              className="rounded-md border border-yellow-300 bg-yellow-50 p-4 text-yellow-800"
              role="alert"
            >
              <p className="font-bold">Pending Approval</p>
              <p className="text-sm">
                This participant is waiting for approval.
              </p>
            </div>
          )}

          {status === "accepted" && !isActive && (
            <div
              className="rounded-md border border-red-300 bg-red-50 p-4 text-red-800"
              role="alert"
            >
              <p className="font-bold">Not in current tour</p>
              <p className="text-sm">
                This participant is approved but not participating in this
                year&apos;s Design Route.
              </p>
            </div>
          )}
          <ModeratorSettings
            targetUserId={targetUserId}
            onApproveReactivation={() => setIsReactivationDialogOpen(true)}
            onDeclineReactivation={handleDeclineReactivation}
            onReconsiderRequest={handleReconsiderRequest}
            renderReactivationDetails={renderReactivationDetails}
            onAccept={handleStartAcceptance}
            onDecline={handleStartDecline}
            onSave={form.handleSubmit(handleModeratorSave)}
            isSubmitting={isModeratorSubmitting}
          />
        </div>
      </ParticipantSection>

      <ConfirmationDialog
        isOpen={isDialogOpen}
        isSubmitting={isAcceptanceSubmitting}
        onOpenChange={handleAcceptanceDialogOpenChange}
        onConfirmSendEmail={handleConfirmSendEmail}
        onAcceptWithoutEmail={handleAcceptWithoutEmail}
        onCancel={handleCancelSendEmail}
        payment={payment}
        paymentRegime={payment?.regime}
        invoiceEmail={payment?.billing?.invoice_email}
      />
      <DeclineDialog
        isOpen={isDeclineDialogOpen}
        isSubmitting={isDeclineSubmitting}
        onOpenChange={handleDeclineDialogOpenChange}
        onConfirm={handleConfirmDecline}
      />
      <ReactivationDialog
        isOpen={isReactivationDialogOpen}
        onClose={() => setIsReactivationDialogOpen(false)}
        onConfirm={handleConfirmReactivation}
        onCancel={handleCancelReactivation}
      />
    </>
  );
}
