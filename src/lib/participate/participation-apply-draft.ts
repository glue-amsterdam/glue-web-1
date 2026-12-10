import type { ParticipantExtraDataFormData } from "@/schemas/participantExtraDataSchema";
import type { InvoiceDataType } from "@/schemas/invoiceSchemas";
import type { MapInfo } from "@/schemas/mapInfoSchemas";
import type { AddonSelection, BillingDetails } from "@/schemas/paymentSchemas";

const PARTICIPATION_APPLY_DRAFT_KEY = "glue-participation-apply-draft";

export type ParticipationApplyInvoiceDraft = InvoiceDataType & {
  requires_po_or_vendor: boolean;
  billing_details: BillingDetails | null;
};

export type ParticipationApplyDraft = {
  planId: string;
  addonSelections: AddonSelection[];
  extraData: ParticipantExtraDataFormData;
  mapInfo: MapInfo;
  invoiceData: ParticipationApplyInvoiceDraft;
  termsAccepted: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export const saveParticipationApplyDraft = (draft: ParticipationApplyDraft) => {
  if (typeof window === "undefined") return;

  try {
    sessionStorage.setItem(
      PARTICIPATION_APPLY_DRAFT_KEY,
      JSON.stringify(draft),
    );
  } catch {
    // Private browsing or a full quota should not block login.
  }
};

export const readParticipationApplyDraft = (
  planId: string,
): ParticipationApplyDraft | null => {
  if (typeof window === "undefined") return null;

  const raw = sessionStorage.getItem(PARTICIPATION_APPLY_DRAFT_KEY);
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.planId !== planId) return null;
    if (
      !isRecord(parsed.extraData) ||
      typeof parsed.extraData.glue_communication_email !== "string"
    ) {
      return null;
    }
    if (!isRecord(parsed.mapInfo)) return null;
    if (
      !isRecord(parsed.invoiceData) ||
      typeof parsed.invoiceData.invoice_company_name !== "string"
    ) {
      return null;
    }
    if (!Array.isArray(parsed.addonSelections)) return null;
    if (typeof parsed.termsAccepted !== "boolean") return null;

    return parsed as ParticipationApplyDraft;
  } catch {
    return null;
  }
};

export const clearParticipationApplyDraft = () => {
  if (typeof window === "undefined") return;

  try {
    sessionStorage.removeItem(PARTICIPATION_APPLY_DRAFT_KEY);
  } catch {
    // Ignore storage failures on cleanup.
  }
};
