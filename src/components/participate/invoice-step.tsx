"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import BigButton from "@/components/big-button";
import { ParticipateFormField } from "@/components/participate/participate-form-field";
import {
  ParticipateTermsAcceptance,
  TERMS_ACCEPTANCE_ERROR,
} from "@/components/participate/participate-terms-acceptance";
import {
  invoiceDataTypeSchema,
  type InvoiceDataType,
} from "@/schemas/invoiceSchemas";
import {
  billingDetailsSchema,
  type BillingDetails,
} from "@/schemas/paymentSchemas";

export type InvoiceStepResult = InvoiceDataType & {
  requires_po_or_vendor: boolean;
  billing_details: BillingDetails | null;
};

type InvoiceStepProps = {
  onSubmit: (data: InvoiceStepResult) => void;
  onBack: () => void;
  defaultValues?: Partial<InvoiceDataType>;
  submitLabel?: string;
  termsContent?: string;
  termsAccepted?: boolean;
  onTermsAcceptedChange?: (accepted: boolean) => void;
  allowsInvoice?: boolean;
  initialRequiresPoOrVendor?: boolean;
  initialBillingDetails?: BillingDetails | null;
};

export const InvoiceStep = ({
  onSubmit,
  onBack,
  defaultValues,
  submitLabel = "next step",
  termsContent,
  termsAccepted = false,
  onTermsAcceptedChange,
  allowsInvoice = true,
  initialRequiresPoOrVendor = false,
  initialBillingDetails = null,
}: InvoiceStepProps) => {
  const showTerms = Boolean(termsContent);
  const [localTermsAccepted, setLocalTermsAccepted] = useState(termsAccepted);
  const [termsError, setTermsError] = useState<string | null>(null);
  const [requiresPoOrVendor, setRequiresPoOrVendor] = useState(
    initialRequiresPoOrVendor,
  );
  const [billingError, setBillingError] = useState<string | null>(null);
  const [vatNumber, setVatNumber] = useState(
    initialBillingDetails?.vat_number ?? "",
  );
  const [kvkNumber, setKvkNumber] = useState(
    initialBillingDetails?.kvk_number ?? "",
  );
  const [accountsPayableName, setAccountsPayableName] = useState(
    initialBillingDetails?.accounts_payable_name ?? "",
  );
  const [invoiceEmail, setInvoiceEmail] = useState(
    initialBillingDetails?.invoice_email ?? "",
  );
  const [poNumber, setPoNumber] = useState(
    initialBillingDetails?.po_number ?? "",
  );
  const [vendorNumber, setVendorNumber] = useState(
    initialBillingDetails?.vendor_number ?? "",
  );
  const [internalReference, setInternalReference] = useState(
    initialBillingDetails?.internal_reference ?? "",
  );

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<InvoiceDataType>({
    resolver: zodResolver(invoiceDataTypeSchema),
    defaultValues: {
      invoice_company_name: defaultValues?.invoice_company_name ?? "",
      invoice_zip_code: defaultValues?.invoice_zip_code ?? "",
      invoice_address: defaultValues?.invoice_address ?? "",
      invoice_country: defaultValues?.invoice_country ?? "",
      invoice_city: defaultValues?.invoice_city ?? "",
      invoice_extra: defaultValues?.invoice_extra ?? null,
    },
  });

  const handleTermsChange = (accepted: boolean) => {
    setLocalTermsAccepted(accepted);
    onTermsAcceptedChange?.(accepted);
    if (accepted) {
      setTermsError(null);
    }
  };

  const handleFormSubmit = (data: InvoiceDataType) => {
    if (showTerms && !localTermsAccepted) {
      setTermsError(TERMS_ACCEPTANCE_ERROR);
      return;
    }

    const invoiceRequested = allowsInvoice && requiresPoOrVendor;
    let billingDetails: BillingDetails | null = null;
    if (invoiceRequested) {
      const parsed = billingDetailsSchema.safeParse({
        vat_number: vatNumber,
        kvk_number: kvkNumber || null,
        accounts_payable_name: accountsPayableName,
        invoice_email: invoiceEmail,
        po_number: poNumber || null,
        vendor_number: vendorNumber || null,
        internal_reference: internalReference || null,
      });
      if (!parsed.success) {
        setBillingError(parsed.error.issues[0]?.message ?? "Check the billing details");
        return;
      }
      billingDetails = parsed.data;
    }
    setBillingError(null);

    if (showTerms) {
      onTermsAcceptedChange?.(true);
    }

    onSubmit({
      ...data,
      requires_po_or_vendor: invoiceRequested,
      billing_details: billingDetails,
    });
  };

  return (
    <div className="w-full max-w-(--field-max-width) lg:max-w-[1045px] mx-auto title-padding pb-[15px] lg:pb-[30px]">
      <form
        onSubmit={handleSubmit(handleFormSubmit)}
        className="w-full"
        noValidate
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[15px] lg:gap-[30px]">
          <Controller
            name="invoice_company_name"
            control={control}
            render={({ field }) => (
              <ParticipateFormField
                label="Company Name"
                name="invoice_company_name"
                required
                value={field.value}
                onChange={field.onChange}
                error={errors.invoice_company_name?.message}
              />
            )}
          />
          <Controller
            name="invoice_zip_code"
            control={control}
            render={({ field }) => (
              <ParticipateFormField
                label="Zip Code"
                name="invoice_zip_code"
                required
                value={field.value}
                onChange={field.onChange}
                error={errors.invoice_zip_code?.message}
              />
            )}
          />
          <Controller
            name="invoice_address"
            control={control}
            render={({ field }) => (
              <ParticipateFormField
                label="Address"
                name="invoice_address"
                required
                value={field.value}
                onChange={field.onChange}
                error={errors.invoice_address?.message}
              />
            )}
          />
          <Controller
            name="invoice_country"
            control={control}
            render={({ field }) => (
              <ParticipateFormField
                label="Country"
                name="invoice_country"
                required
                value={field.value}
                onChange={field.onChange}
                error={errors.invoice_country?.message}
              />
            )}
          />
          <Controller
            name="invoice_city"
            control={control}
            render={({ field }) => (
              <ParticipateFormField
                label="City"
                name="invoice_city"
                required
                value={field.value}
                onChange={field.onChange}
                error={errors.invoice_city?.message}
              />
            )}
          />
          <Controller
            name="invoice_extra"
            control={control}
            render={({ field }) => (
              <ParticipateFormField
                label="Additional Information (Optional)"
                name="invoice_extra"
                value={field.value ?? ""}
                onChange={field.onChange}
                error={errors.invoice_extra?.message}
              />
            )}
          />
        </div>

        {allowsInvoice ? (
          <fieldset className="mt-6 space-y-3">
            <legend className="font-medium">
              Does your company require a PO number or a vendor number on our invoice?
            </legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="requires-po"
                checked={!requiresPoOrVendor}
                onChange={() => setRequiresPoOrVendor(false)}
              />
              No, send a payment link after approval
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="requires-po"
                checked={requiresPoOrVendor}
                onChange={() => setRequiresPoOrVendor(true)}
              />
              Yes, invoice us first
            </label>
            {requiresPoOrVendor ? (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <ParticipateFormField label="VAT number" name="vat_number" required value={vatNumber} onChange={setVatNumber} />
                <ParticipateFormField label="KVK number" name="kvk_number" value={kvkNumber} onChange={setKvkNumber} />
                <ParticipateFormField label="Accounts payable contact" name="accounts_payable_name" required value={accountsPayableName} onChange={setAccountsPayableName} />
                <ParticipateFormField label="Invoice email" name="invoice_email" required value={invoiceEmail} onChange={setInvoiceEmail} />
                <ParticipateFormField label="PO number" name="po_number" value={poNumber} onChange={setPoNumber} />
                <ParticipateFormField label="Vendor number" name="vendor_number" value={vendorNumber} onChange={setVendorNumber} />
                <ParticipateFormField label="Internal reference" name="internal_reference" value={internalReference} onChange={setInternalReference} />
              </div>
            ) : null}
            {billingError ? <p className="text-red-600">{billingError}</p> : null}
          </fieldset>
        ) : null}

        {showTerms && termsContent ? (
          <div className="flex flex-col gap-4 pt-[15px] lg:pt-[30px]">
            <ParticipateTermsAcceptance
              termsContent={termsContent}
              accepted={localTermsAccepted}
              onAcceptedChange={handleTermsChange}
              error={termsError ?? undefined}
              checkboxId="invoice-termsAccepted"
            />
          </div>
        ) : null}

        <div className="flex justify-between items-end pt-[30px] gap-4">
          <button
            type="button"
            onClick={onBack}
            className="body-text text-left cursor-pointer"
          >
            Back
          </button>
          <BigButton as="submit" label={submitLabel} mode="navbar" />
        </div>
      </form>
    </div>
  );
};
