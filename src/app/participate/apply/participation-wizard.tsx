"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PlanType } from "@/schemas/plansSchema";
import {
  AddonsStep,
  type AddonSelection,
  type ParticipateAddon,
} from "@/components/participate/addons-step";
import { InvoiceStep, type InvoiceStepResult } from "@/components/participate/invoice-step";
import { ParticipantExtraDataStep } from "@/components/participate/participant-extra-data-step";
import type { ParticipantExtraDataFormData } from "@/schemas/participantExtraDataSchema";
import {
  MapInfoStep,
} from "@/components/participate/map-info-step";
import type { MapInfo } from "@/schemas/mapInfoSchemas";
import { VisitorAccountStep } from "@/components/participate/visitor-account-step";
import type { ParticipationFormContext } from "@/lib/participate/get-participation-form-context";
import type { VisitorParticipantAccountValues } from "@/schemas/visitorSchemas";
import MainContainer from "@/components/main-container";
import HeadlineWCross from "@/components/headline-w-cross";
import { useToast } from "@/hooks/use-toast";
import LoadingSpinner from "@/app/components/LoadingSpinner";
import { getCookieConsent } from "@/app/actions/cookieConsent";
import { useAuth } from "@/context/AuthContext";
import { buildLoginHref } from "@/lib/auth/post-auth-redirect";
import { PLANS_SELECTION_HREF } from "@/lib/navigation/hash-route";
import {
  clearParticipationApplyDraft,
  readParticipationApplyDraft,
  saveParticipationApplyDraft,
} from "@/lib/participate/participation-apply-draft";

const emailAlreadyRegistered = async (email: string): Promise<boolean> => {
  try {
    const response = await fetch("/api/auth/check-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { exists?: boolean };
    return result.exists === true;
  } catch {
    return false;
  }
};

type ParticipationWizardProps = {
  plan: PlanType;
  formContext: ParticipationFormContext;
  participateBackHref: string;
  termsContent: string;
  prefilledEmail?: string | null;
  addons: ParticipateAddon[];
};

/**
 * Reactivation is initiated by the participant here; moderators approve
 * and change plans from the dashboard only (no targetId impersonation).
 */
export const ParticipationWizard = ({
  plan,
  formContext,
  participateBackHref,
  termsContent,
  prefilledEmail,
  addons,
}: ParticipationWizardProps) => {
  const router = useRouter();
  const { toast } = useToast();
  const { login } = useAuth();
  const { intent, isAuthenticated, sectionStatus } = formContext;

  const hasAddons = addons.length > 0;
  const [step, setStep] = useState(hasAddons ? 1 : 2);
  const [loading, setLoading] = useState(false);
  const [invoiceData, setInvoiceData] = useState<InvoiceStepResult | null>(
    formContext.initialValues.invoice
      ? {
          ...formContext.initialValues.invoice,
          requires_po_or_vendor: false,
          billing_details: null,
        }
      : null
  );
  const [extraData, setExtraData] = useState<ParticipantExtraDataFormData | null>(
    formContext.initialValues.extra
  );
  const [mapInfo, setMapInfo] = useState<MapInfo | null>(
    formContext.initialValues.map
  );
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [accountData, setAccountData] =
    useState<VisitorParticipantAccountValues | null>(null);
  const [addonSelections, setAddonSelections] = useState<AddonSelection[]>([]);
  const [checkingAccount, setCheckingAccount] = useState(false);
  const didRestoreDraft = useRef(false);

  const applyReturnTo = `/participate/apply?planId=${plan.plan_id}`;

  useEffect(() => {
    if (!isAuthenticated || intent !== "new" || didRestoreDraft.current) return;

    const draft = readParticipationApplyDraft(plan.plan_id);
    if (!draft) return;

    didRestoreDraft.current = true;
    setAddonSelections(draft.addonSelections);
    setExtraData(draft.extraData);
    setMapInfo(draft.mapInfo);
    setInvoiceData(draft.invoiceData);
    setTermsAccepted(draft.termsAccepted);
    setStep(4);
  }, [intent, isAuthenticated, plan.plan_id]);

  const isReactivation = intent === "reactivation";
  const showAccountStep = !isAuthenticated && intent === "new";
  const hasFinalStep = showAccountStep;

  const handleBack = () => {
    if (step === 1 || (step === 2 && !hasAddons)) {
      router.push(participateBackHref);
      return;
    }
    setStep(step - 1);
  };

  const submitReactivation = async (
    invoice: InvoiceStepResult,
    extra: ParticipantExtraDataFormData,
    map: MapInfo,
    acceptedTerms: boolean
  ) => {
    setLoading(true);
    let redirecting = false;

    try {
      const response = await fetch("/api/participation/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: "reactivation",
          plan_id: plan.plan_id,
          addons: addonSelections,
          requires_po_or_vendor: invoice.requires_po_or_vendor,
          billing_details: invoice.billing_details,
          reactivation: {
            plan_id: plan.plan_id,
            plan_type: plan.plan_type,
            plan_label: plan.plan_label,
            termsAccepted: acceptedTerms,
            ...invoice,
            ...extra,
            formatted_address: map.formatted_address,
            latitude: map.latitude,
            longitude: map.longitude,
            no_address: map.no_address,
            exhibition_space_preference: map.exhibition_space_preference,
            notes: "",
          },
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast({
          title: "Submission failed",
          description:
            typeof result.error === "string"
              ? result.error
              : "Please try again.",
          variant: "destructive",
        });
        return;
      }

      toast({
        title: "Request submitted",
        description: "Your reactivation request has been sent.",
      });
      redirecting = true;
      router.push("/");
    } catch {
      toast({
        title: "Error",
        description: "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      if (!redirecting) {
        setLoading(false);
      }
    }
  };

  const submitApplication = async (
    account?: VisitorParticipantAccountValues,
    acceptedTerms?: boolean,
    invoiceOverride?: InvoiceStepResult,
  ) => {
    const invoice = invoiceOverride ?? invoiceData;
    const resolvedTerms = acceptedTerms ?? termsAccepted;
    if (!invoice || !extraData || !mapInfo || !resolvedTerms) return;

    setLoading(true);
    let redirecting = false;

    try {
      const body: Record<string, unknown> = {
        intent,
        plan_id: plan.plan_id,
        plan_type: plan.plan_type,
        plan_label: plan.plan_label,
        ...invoice,
        ...extraData,
        ...mapInfo,
        addons: addonSelections,
        requires_po_or_vendor: invoice.requires_po_or_vendor,
        billing_details: invoice.billing_details,
        termsAccepted: resolvedTerms,
        ...(account ?? {}),
      };

      const response = await fetch("/api/participation/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        toast({
          title: "Submission failed",
          description:
            typeof result.error === "string"
              ? result.error
              : "Please try again.",
          variant: "destructive",
        });
        return;
      }

      clearParticipationApplyDraft();
      toast({
        title: "Application submitted",
        description: "A moderator will review your application.",
      });

      if (account) {
        const hasConsent = await getCookieConsent();
        if (!hasConsent) {
          toast({
            title: "Cookie consent required",
            description:
              "Cookie consent is required to continue. Please enable cookies.",
            variant: "destructive",
          });
          return;
        }

        try {
          await login(account.email, account.password);
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Account created but sign-in failed. Please log in manually.";
          toast({
            title: "Sign-in failed",
            description: message,
            variant: "destructive",
          });
          return;
        }
      }

      redirecting = true;
      router.push("/");
    } catch {
      toast({
        title: "Error",
        description: "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      if (!redirecting) {
        setLoading(false);
      }
    }
  };

  const handleMapSubmit = (data: MapInfo) => {
    setMapInfo(data);
    setStep(4);
  };

  const handleInvoiceSubmit = (data: InvoiceStepResult) => {
    setInvoiceData(data);

    if (hasFinalStep) {
      setStep(5);
      return;
    }

    setTermsAccepted(true);

    if (isReactivation) {
      if (!extraData || !mapInfo) return;
      void submitReactivation(data, extraData, mapInfo, true);
      return;
    }

    void submitApplication(undefined, true, data);
  };

  const persistCurrentDraft = (acceptedTerms = termsAccepted) => {
    if (!invoiceData || !extraData || !mapInfo) return;

    saveParticipationApplyDraft({
      planId: plan.plan_id,
      addonSelections,
      extraData,
      mapInfo,
      invoiceData,
      termsAccepted: acceptedTerms,
    });
  };

  const buildAccountLoginHref = (email?: string | null) =>
    buildLoginHref({
      email,
      returnTo: applyReturnTo,
      cancelTo: PLANS_SELECTION_HREF,
    });

  const handleAccountSubmit = async (data: VisitorParticipantAccountValues) => {
    setTermsAccepted(true);
    setAccountData(data);
    setCheckingAccount(true);

    const taken = await emailAlreadyRegistered(data.email);
    if (taken) {
      persistCurrentDraft(true);
      router.push(buildAccountLoginHref(data.email));
      return;
    }

    setCheckingAccount(false);
    void submitApplication(data, true);
  };

  const handleLoginClick = () => {
    persistCurrentDraft();
  };

  const invoiceSubmitLabel = (() => {
    if (hasFinalStep) return "next step";
    if (isReactivation) return "submit request";
    return "submit";
  })();

  return (
    <MainContainer className="terms-and-conditions-padding pb-(--site-footer-h) min-h-dvh flex flex-col">
      {step === 1 && hasAddons && (
        <>
          <HeadlineWCross title="Add-ons" closeFallbackHref={participateBackHref} />
          <AddonsStep
            planPrice={Number(plan.plan_price)}
            planCurrency={plan.plan_currency}
            addons={addons}
            defaultSelections={addonSelections}
            onSubmit={(selections) => {
              setAddonSelections(selections);
              setStep(2);
            }}
            onBack={handleBack}
          />
        </>
      )}
      {step === 2 && (
        <>
          <HeadlineWCross
            title="Participant Information"
            closeFallbackHref={participateBackHref}
          />
          <ParticipantExtraDataStep
            defaultValues={extraData ?? undefined}
            onSubmit={(data) => {
              setExtraData(data);
              setStep(3);
            }}
            onBack={handleBack}
          />
        </>
      )}
      {step === 3 && (
        <>
       
          <HeadlineWCross title="Location" closeFallbackHref={participateBackHref} />
          <MapInfoStep
            defaultValues={mapInfo ?? undefined}
            onSubmit={handleMapSubmit}
            onBack={handleBack}
            submitLabel="next step"
          />
        </>
      )}
      {step === 4 && (
        <>
      
          <HeadlineWCross
            title="Invoice Information"
            closeFallbackHref={participateBackHref}
          />
          <InvoiceStep
            defaultValues={invoiceData ?? undefined}
            onSubmit={handleInvoiceSubmit}
            onBack={handleBack}
            submitLabel={invoiceSubmitLabel}
            termsContent={hasFinalStep ? undefined : termsContent}
            termsAccepted={termsAccepted}
            onTermsAcceptedChange={setTermsAccepted}
            allowsInvoice={plan.allows_invoice}
            initialRequiresPoOrVendor={invoiceData?.requires_po_or_vendor ?? false}
            initialBillingDetails={invoiceData?.billing_details ?? null}
          />
        </>
      )}
      {step === 5 && showAccountStep && (
        <>
          <HeadlineWCross title="Account" closeFallbackHref={participateBackHref} />
          <VisitorAccountStep
            submitLabel="submit"
            requireCheckInFields={false}
            initialValues={{
              ...(accountData ?? {}),
              email: accountData?.email ?? prefilledEmail ?? "",
            }}
            onSubmit={(data) => void handleAccountSubmit(data)}
            onBack={handleBack}
            backLabel="Back"
            isSubmitting={loading || checkingAccount}
            loadingMessage={
              checkingAccount
                ? "Checking your account…"
                : "Submitting your application…"
            }
            loginHref={buildAccountLoginHref(
              accountData?.email ?? prefilledEmail,
            )}
            onLoginClick={handleLoginClick}
            termsContent={termsContent}
            termsAccepted={termsAccepted}
            onTermsAcceptedChange={setTermsAccepted}
          />
        </>
      )}
      {loading && step !== 5 ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <LoadingSpinner />
        </div>
      ) : null}
    </MainContainer>
  );
};
