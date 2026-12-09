import { z } from "zod";

export const paymentRegimeSchema = z.enum(["direct", "invoice_first"]);
export const discountScopeSchema = z.enum(["none", "plan", "addons", "both"]);
export const settlementChannelSchema = z.enum(["mollie", "external"]);
export const paymentStatusSchema = z.enum([
  "awaiting_approval",
  "awaiting_invoice",
  "awaiting_payment",
  "paid",
  "waived",
  "canceled",
]);
export const orderIntentSchema = z.enum(["new", "reactivation", "renewal"]);

export const participationAddonSchema = z.object({
  id: z.string().uuid(),
  label: z.string().min(1),
  description: z.string(),
  price: z.number().nonnegative(),
  currency: z.string().min(1),
  is_enabled: z.boolean(),
  order_by: z.number().int(),
  max_quantity: z.number().int().min(1).nullable().optional(),
  image_url: z.string().nullable().optional(),
});

export const addonAdminInputSchema = z.object({
  label: z.string().min(1, "Name is required"),
  description: z.string(),
  price: z
    .number()
    .refine((value) => !Number.isNaN(value), { message: "Price is required" })
    .refine((value) => value >= 0, { message: "Price cannot be negative" }),
  currency: z.string().min(1).default("EUR"),
  is_enabled: z.boolean().default(true),
  max_quantity: z.number().int().min(1).nullable().optional(),
  image_url: z.string().nullable().optional(),
});

export const billingDetailsSchema = z
  .object({
    vat_number: z.string().min(1, "VAT number is required"),
    kvk_number: z.string().optional().nullable(),
    accounts_payable_name: z
      .string()
      .min(1, "Accounts payable contact is required"),
    invoice_email: z.string().email("Invalid invoice email"),
    po_number: z.string().optional().nullable(),
    vendor_number: z.string().optional().nullable(),
    internal_reference: z.string().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const po = data.po_number?.trim();
    const vendor = data.vendor_number?.trim();
    if (!po && !vendor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide a PO number or a vendor number",
        path: ["po_number"],
      });
    }
  });

export const participantOrderSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  plan_label_snapshot: z.string().min(1),
  plan_price_snapshot: z.number().nonnegative(),
  addons_total: z.number().nonnegative(),
  total_amount: z.number().nonnegative(),
  currency: z.string().min(1),
  order_intent: orderIntentSchema,
  payment_regime: paymentRegimeSchema,
  payment_status: paymentStatusSchema,
});

export const addonSelectionSchema = z.object({
  id: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
});

export const approvalRequestSchema = z.object({
  sendEmail: z.boolean().optional(),
  settlement: settlementChannelSchema.optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  discountScope: discountScopeSchema.optional(),
  mollieDetail: z.string().max(255).optional().nullable(),
});

export const paymentDetailRequestSchema = z.object({
  mollieDetail: z.string().max(255),
});

export const applicationPaymentFieldsSchema = z.object({
  addons: z.array(addonSelectionSchema).default([]),
  requires_po_or_vendor: z.boolean().default(false),
  billing_details: billingDetailsSchema.optional().nullable(),
});

export type PaymentRegime = z.infer<typeof paymentRegimeSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;
export type OrderIntent = z.infer<typeof orderIntentSchema>;
export type ParticipationAddon = z.infer<typeof participationAddonSchema>;
export type AddonAdminInput = z.infer<typeof addonAdminInputSchema>;
export type BillingDetails = z.infer<typeof billingDetailsSchema>;
export type ParticipantOrder = z.infer<typeof participantOrderSchema>;
export type AddonSelection = z.infer<typeof addonSelectionSchema>;
export type ApplicationPaymentFields = z.infer<
  typeof applicationPaymentFieldsSchema
>;
export type ApprovalRequest = z.infer<typeof approvalRequestSchema>;
export type PaymentDetailRequest = z.infer<typeof paymentDetailRequestSchema>;
