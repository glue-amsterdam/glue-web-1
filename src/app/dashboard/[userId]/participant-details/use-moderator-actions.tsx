"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { UseFormReturn } from "react-hook-form";
import { MapPin, FileText } from "lucide-react";
import type { AcceptanceChoice } from "@/app/dashboard/[userId]/participant-details/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  type ParticipantDetails,
  type ParticipantDetailsInput,
  participantDetailsSchema,
} from "@/schemas/participantDetailsSchemas";
import {
  createSubmitHandler,
  resetWatchedFieldsDirtyState,
} from "@/utils/form-helpers";
import type { z } from "zod";
import { mapInfoSchema } from "@/schemas/mapInfoSchemas";

type MapInfoType = z.infer<typeof mapInfoSchema>;

type UseModeratorActionsParams = {
  form: UseFormReturn<ParticipantDetailsInput, unknown, ParticipantDetails>;
  targetUserId: string;
  participantDetails: ParticipantDetails | null;
  hasExistingRecord: boolean;
};

export const MODERATOR_WATCH_FIELDS = [
  "status",
  "category",
  "is_active",
  "display_number",
  "show_hub_number",
  "preferred_hub_id",
  "reactivation_requested",
  "reactivation_status",
  "reactivation_notes",
] as const;

export const useModeratorActions = ({
  form,
  targetUserId,
  participantDetails,
  hasExistingRecord,
}: UseModeratorActionsParams) => {
  const [isModeratorSubmitting, setIsModeratorSubmitting] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAcceptanceSubmitting, setIsAcceptanceSubmitting] = useState(false);
  const [isDeclineDialogOpen, setIsDeclineDialogOpen] = useState(false);
  const [isDeclineSubmitting, setIsDeclineSubmitting] = useState(false);
  const [isReactivationDialogOpen, setIsReactivationDialogOpen] =
    useState(false);
  const [mapInfo, setMapInfo] = useState<MapInfoType | null>(null);
  const persistedStatusRef = useRef(participantDetails?.status ?? "pending");
  const acceptanceInFlightRef = useRef(false);
  const acceptanceSettledRef = useRef(false);
  const declineInFlightRef = useRef(false);
  const moderatorDirtyFields = form.formState.dirtyFields;
  const hasCompanionModeratorChanges = MODERATOR_WATCH_FIELDS.some(
    (field) => field !== "status" && Boolean(moderatorDirtyFields[field])
  );
  const { toast } = useToast();
  const router = useRouter();

  const resetModeratorDirtyState = () => {
    resetWatchedFieldsDirtyState(form, MODERATOR_WATCH_FIELDS);
  };

  const getParsedFormValues = (
    overrides: Partial<ParticipantDetailsInput> = {}
  ): ParticipantDetails =>
    participantDetailsSchema.parse({
      ...form.getValues(),
      user_id: targetUserId,
      ...overrides,
    });

  const saveParticipantDetails = async (values: ParticipantDetails) => {
    const response = await fetch(
      `/api/users/participants/${targetUserId}/details`,
      {
        method: hasExistingRecord ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      }
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: unknown;
      };
      throw new Error(
        typeof body.error === "string"
          ? body.error
          : "Failed to update moderation settings"
      );
    }
  };

  const onSubmit = createSubmitHandler<ParticipantDetails>(
    `/api/users/participants/${targetUserId}/details`,
    async () => {
      resetModeratorDirtyState();
      toast({
        title: "Success",
        description: "Moderation settings updated successfully.",
      });
      router.refresh();
    },
    (error) => {
      toast({
        title: "Error",
        description:
          "Failed to update moderation settings. Please try again. " + error,
        variant: "destructive",
      });
    },
    hasExistingRecord ? "PUT" : "POST"
  );

  const getValidMapInfo = (
    currentMapInfo: MapInfoType | null,
    formValues: ParticipantDetails
  ): MapInfoType => {
    if (currentMapInfo) {
      return {
        formatted_address: currentMapInfo.formatted_address ?? null,
        latitude: currentMapInfo.latitude ?? null,
        longitude: currentMapInfo.longitude ?? null,
        no_address: currentMapInfo.no_address ?? true,
      };
    }
    const notes = formValues.reactivation_notes;
    if (
      notes &&
      (notes.formatted_address || notes.latitude || notes.longitude)
    ) {
      return {
        formatted_address: notes.formatted_address ?? null,
        latitude: notes.latitude ?? null,
        longitude: notes.longitude ?? null,
        no_address: notes.no_address ?? true,
      };
    }
    return {
      formatted_address: null,
      latitude: null,
      longitude: null,
      no_address: true,
    };
  };

  const upsertParticipantDetailsAndMapInfo = async (
    details: ParticipantDetails,
    currentMapInfo: MapInfoType | null
  ) => {
    const response = await fetch(
      `/api/users/participants/${targetUserId}/upsert-details-map-info`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participantDetails: { ...details, user_id: targetUserId },
          mapInfo: currentMapInfo,
        }),
      }
    );
    if (!response.ok) {
      throw new Error("Error updating participant and map info");
    }
    return response.json();
  };

  const sendReactivationApprovedEmail = async () => {
    try {
      const response = await fetch(`/api/participants/${targetUserId}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ userId: targetUserId }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(
          typeof body.error === "string"
            ? body.error
            : "Failed to send reactivation approval email"
        );
      }

      toast({
        title: "Email Sent",
        description: "Reactivation approval email sent successfully.",
      });
    } catch (error) {
      console.error("Error sending email:", error);
      toast({
        title: "Email Error",
        description:
          error instanceof Error
            ? error.message
            : "Failed to send reactivation approval email.",
        variant: "destructive",
      });
    }
  };

  const approveParticipantAcceptance = async ({
    sendEmail,
    choice,
  }: {
    sendEmail: boolean;
    choice: AcceptanceChoice;
  }) => {
    try {
      const response = await fetch(`/api/participants/${targetUserId}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sendEmail,
          settlement: choice.settlement ?? undefined,
          discountPercent: choice.discountPercent,
          discountScope: choice.discountScope,
          mollieDetail: choice.mollieDetail,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(
          typeof body.error === "string"
            ? body.error
            : sendEmail
              ? "Failed to send email notification"
              : "Failed to approve participant"
        );
      }

      toast({
        title: sendEmail ? "Email Sent" : "Participant Accepted",
        description: sendEmail
          ? "Participant acceptance email sent successfully."
          : "Participant accepted without sending an email.",
      });
      return true;
    } catch (error) {
      console.error("Error approving participant:", error);
      toast({
        title: sendEmail ? "Email Error" : "Approval Error",
        description:
          error instanceof Error
            ? error.message
            : sendEmail
              ? "Failed to send participant acceptance email."
              : "Failed to approve participant.",
        variant: "destructive",
      });
      return false;
    }
  };

  const handleModeratorSave = async (values: ParticipantDetails) => {
    setIsModeratorSubmitting(true);
    const isReactivationApproval =
      values.is_active &&
      participantDetails?.reactivation_requested &&
      !participantDetails?.is_active;

    if (
      values.status === "accepted" &&
      persistedStatusRef.current !== "accepted"
    ) {
      acceptanceSettledRef.current = false;
      setIsDialogOpen(true);
    } else {
      await onSubmit({ ...values, user_id: targetUserId });
      if (isReactivationApproval) {
        await sendReactivationApprovedEmail();
        form.setValue("reactivation_requested", false);
        form.setValue("reactivation_status", "approved");
        await onSubmit({
          ...values,
          user_id: targetUserId,
          reactivation_requested: false,
          reactivation_status: "approved",
        });
      }
    }
    setIsModeratorSubmitting(false);
  };

  const handleConfirmReactivation = async () => {
    form.setValue("is_active", true);
    form.setValue("reactivation_requested", false);
    form.setValue("reactivation_status", "approved");
    await upsertParticipantDetailsAndMapInfo(
      getParsedFormValues({
        is_active: true,
        reactivation_requested: false,
        reactivation_status: "approved",
      }),
      getValidMapInfo(mapInfo, getParsedFormValues())
    );
    await sendReactivationApprovedEmail();
    resetModeratorDirtyState();
    setMapInfo(null);
    setIsReactivationDialogOpen(false);
    router.refresh();
  };

  const handleCancelReactivation = async () => {
    form.setValue("is_active", true);
    form.setValue("reactivation_requested", false);
    form.setValue("reactivation_status", "approved");
    await upsertParticipantDetailsAndMapInfo(
      getParsedFormValues({
        is_active: true,
        reactivation_requested: false,
        reactivation_status: "approved",
      }),
      getValidMapInfo(mapInfo, getParsedFormValues())
    );
    resetModeratorDirtyState();
    setMapInfo(null);
    setIsReactivationDialogOpen(false);
    router.refresh();
  };

  const handleAcceptanceDialogOpenChange = (open: boolean) => {
    if (open) {
      setIsDialogOpen(true);
      return;
    }
    if (acceptanceInFlightRef.current) return;
    if (!acceptanceSettledRef.current) {
      form.resetField("status");
    }
    acceptanceSettledRef.current = false;
    setIsDialogOpen(false);
  };

  const runAcceptance = async (
    sendEmail: boolean,
    choice: AcceptanceChoice
  ) => {
    if (acceptanceInFlightRef.current) return;
    acceptanceInFlightRef.current = true;
    setIsAcceptanceSubmitting(true);
    try {
      if (hasCompanionModeratorChanges) {
        await saveParticipantDetails(
          getParsedFormValues({ status: persistedStatusRef.current })
        );
        resetWatchedFieldsDirtyState(
          form,
          MODERATOR_WATCH_FIELDS.filter((field) => field !== "status")
        );
      }
      const approved = await approveParticipantAcceptance({
        sendEmail,
        choice,
      });
      if (!approved) return;
      persistedStatusRef.current = "accepted";
      acceptanceSettledRef.current = true;
      form.resetField("status", { defaultValue: "accepted" });
      setIsDialogOpen(false);
      router.refresh();
    } catch (error) {
      console.error("Error saving acceptance:", error);
      toast({
        title: "Error",
        description:
          error instanceof Error
            ? error.message
            : "Failed to update moderation settings. Please try again.",
        variant: "destructive",
      });
    } finally {
      acceptanceInFlightRef.current = false;
      setIsAcceptanceSubmitting(false);
    }
  };

  const handleStartAcceptance = () => {
    if (form.getValues("status") === "accepted") return;
    acceptanceSettledRef.current = false;
    setIsDialogOpen(true);
  };

  const handleConfirmSendEmail = async (choice: AcceptanceChoice) => {
    await runAcceptance(true, choice);
  };

  const handleAcceptWithoutEmail = async (choice: AcceptanceChoice) => {
    await runAcceptance(false, choice);
  };

  const handleCancelSendEmail = () => {
    handleAcceptanceDialogOpenChange(false);
  };

  const handleDeclineDialogOpenChange = (open: boolean) => {
    if (open) {
      setIsDeclineDialogOpen(true);
      return;
    }
    if (declineInFlightRef.current) return;
    setIsDeclineDialogOpen(false);
  };

  const handleStartDecline = () => {
    if (form.getValues("status") === "declined") return;
    setIsDeclineDialogOpen(true);
  };

  const handleConfirmDecline = async () => {
    if (declineInFlightRef.current) return;
    declineInFlightRef.current = true;
    setIsDeclineSubmitting(true);
    try {
      await saveParticipantDetails(
        getParsedFormValues({ status: "declined" })
      );
      persistedStatusRef.current = "declined";
      form.resetField("status", { defaultValue: "declined" });
      resetWatchedFieldsDirtyState(
        form,
        MODERATOR_WATCH_FIELDS.filter((field) => field !== "status")
      );
      toast({
        title: "Application declined",
        description: "The participant application has been declined.",
      });
      setIsDeclineDialogOpen(false);
      router.refresh();
    } catch (error) {
      console.error("Error declining participant:", error);
      toast({
        title: "Error",
        description:
          error instanceof Error
            ? error.message
            : "Failed to decline the application. Please try again.",
        variant: "destructive",
      });
    } finally {
      declineInFlightRef.current = false;
      setIsDeclineSubmitting(false);
    }
  };

  const handleDeclineReactivation = async () => {
    setIsModeratorSubmitting(true);
    try {
      form.setValue("reactivation_status", "declined");
      await onSubmit(
        getParsedFormValues({ reactivation_status: "declined" })
      );

      const response = await fetch(`/api/send-decline-reactivation`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ userId: targetUserId }),
      });

      if (!response.ok) {
        throw new Error("Failed to decline reactivation request");
      }

      toast({
        title: "Reactivation Declined",
        description: "The reactivation request has been declined.",
      });
      router.refresh();
    } catch (error) {
      console.error("Error declining reactivation:", error);
      toast({
        title: "Error",
        description:
          "Failed to decline reactivation request. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsModeratorSubmitting(false);
    }
  };

  const handleReconsiderRequest = () => {
    form.setValue("reactivation_status", "pending");
    onSubmit(getParsedFormValues({ reactivation_status: "pending" }));
  };

  const renderReactivationDetails = () => {
    if (!form.watch("reactivation_notes")) return null;

    const reactivationNotes = form.watch("reactivation_notes");

    return (
      <>
        {reactivationNotes?.plan_label && (
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-gray-500" />
            <span className="text-sm">
              <strong>Plan:</strong> {reactivationNotes.plan_label}
            </span>
          </div>
        )}
        {reactivationNotes?.plan_type && (
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-gray-500" />
            <span className="text-sm">
              <strong>Plan Type:</strong> {reactivationNotes.plan_type}
            </span>
          </div>
        )}
        {reactivationNotes?.formatted_address && (
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-gray-500" />
            <span className="text-sm">
              <strong>Address:</strong> {reactivationNotes?.formatted_address}
            </span>
          </div>
        )}
        {reactivationNotes?.invoice_company_name && (
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-gray-500" />
            <span className="text-sm">
              <strong>Invoice company:</strong>{" "}
              {reactivationNotes.invoice_company_name}
            </span>
          </div>
        )}
        {reactivationNotes?.short_description && (
          <div className="flex items-start gap-2">
            <FileText className="h-4 w-4 text-gray-500 mt-1" />
            <span className="text-sm">
              <strong>Short description:</strong>{" "}
              {reactivationNotes.short_description}
            </span>
          </div>
        )}
        {reactivationNotes?.glue_communication_email && (
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-gray-500" />
            <span className="text-sm">
              <strong>GLUE email:</strong>{" "}
              {reactivationNotes.glue_communication_email}
            </span>
          </div>
        )}
        {reactivationNotes?.no_address && (
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-gray-500" />
            <span className="text-sm">
              <strong>Address:</strong> Participant requested an address
            </span>
          </div>
        )}
        {reactivationNotes?.notes && (
          <div className="flex items-start gap-2">
            <FileText className="h-4 w-4 text-gray-500 mt-1" />
            <span className="text-sm">
              <strong>Notes:</strong> {reactivationNotes?.notes}
            </span>
          </div>
        )}
      </>
    );
  };

  return {
    isModeratorSubmitting,
    isDialogOpen,
    isAcceptanceSubmitting,
    isDeclineDialogOpen,
    isDeclineSubmitting,
    isReactivationDialogOpen,
    setIsDialogOpen,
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
  };
};
