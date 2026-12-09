import type { ParticipantDetails } from "@/schemas/participantDetailsSchemas";

export type AdminEntityType = "participant" | "visitor";

export type AdminUserListItem = {
  userId: string;
  entityType: AdminEntityType;
  displayName: string;
  email: string | null;
  createdAt: string | null;
  isMod: boolean;
  participantSlug?: string;
  participantStatus?: string;
  participantIsSticky?: boolean;
  participantIsActive?: boolean;
  participantCategory?: string;
  participantReactivationRequested?: boolean;
  participantReactivationStatus?: string | null;
  paymentStatus?: string | null;
  paymentRegime?: string | null;
  planLabel?: string | null;
  paymentTotal?: number | null;
  paymentCurrency?: string | null;
  addonsPendingCount?: number;
  addonsPaidCount?: number;
  hasVisitorData?: boolean;
  visitorFirstName?: string | null;
  visitorLastName?: string | null;
  visitorBirthDate?: string | null;
  visitorAreaId?: string | null;
  visitorAreaName?: string | null;
  visitorCreatedAt?: string | null;
};

export type AdminVisitorData = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  display_name: string | null;
  birth_date: string | null;
  area_id: string | null;
};

export type AdminUserPayment = {
  planLabel: string;
  regime: string;
  status: string;
  totalAmount: number;
  currency: string;
};

export type AdminUserAddonLine = {
  lineId: string;
  orderId: string;
  label: string;
  quantity: number;
  unitPrice: number;
  currency: string;
  status: "pending" | "paid";
  source: "application" | "addon_order";
  molliePaymentId: string | null;
  molliePaymentLinkId: string | null;
};

export type AdminUserDetail = {
  userId: string;
  entityType: AdminEntityType;
  displayName: string;
  email: string | null;
  isMod: boolean;
  createdAt: string | null;
  payment?: AdminUserPayment | null;
  addonPurchases?: AdminUserAddonLine[];
  visitorData?: AdminVisitorData;
  participantDetails?: ParticipantDetails;
  invoiceData?: {
    invoice_company_name: string;
    invoice_zip_code: string;
    invoice_address: string;
    invoice_country: string;
    invoice_city: string;
    invoice_extra?: string | null;
  };
  visitingHours?: Array<{
    day_id: string;
    hours: Array<{ open: string; close: string }>;
  }>;
};
