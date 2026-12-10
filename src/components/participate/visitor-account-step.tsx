"use client";

import { useState } from "react";
import { z } from "zod";
import LoadingSpinner from "@/app/components/LoadingSpinner";
import BigButton from "@/components/big-button";
import {
  ParticipateFormField,
  ParticipateFormSelect,
} from "@/components/participate/participate-form-field";
import {
  VISITOR_AGE_RANGES,
  VISITOR_AGE_RANGE_LABELS,
} from "@/lib/visitor/visitor-age-ranges";
import {
  visitorParticipantAccountSchema,
  visitorRegisterSchema,
  type VisitorParticipantAccountValues,
} from "@/schemas/visitorSchemas";
import Link from "next/link";
import {
  ParticipateTermsAcceptance,
  TERMS_ACCEPTANCE_ERROR,
} from "@/components/participate/participate-terms-acceptance";

export type VisitorAccountValues = z.infer<typeof visitorRegisterSchema>;

export type VisitorWorkAreaOption = {
  id: string;
  name: string;
};

type VisitorAccountFormState = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  birthDate: string;
  areaId: string;
  newsletterSubscribe: boolean;
};

const defaultAccountValues: VisitorAccountFormState = {
  firstName: "",
  lastName: "",
  email: "",
  password: "",
  birthDate: "",
  areaId: "",
  newsletterSubscribe: false,
};

const ageRangeOptions = VISITOR_AGE_RANGES.map((range) => ({
  value: range,
  label: VISITOR_AGE_RANGE_LABELS[range],
}));

const mapZodFieldErrors = (
  flat: Partial<Record<string, string[] | undefined>>
): Partial<Record<keyof VisitorAccountFormState, string>> => {
  const next: Partial<Record<keyof VisitorAccountFormState, string>> = {};
  for (const key of Object.keys(flat) as (keyof VisitorAccountFormState)[]) {
    const msg = flat[key]?.[0];
    if (msg) next[key] = msg;
  }
  return next;
};

type VisitorAccountStepBaseProps = {
  onBack?: () => void;
  showBackButton?: boolean;
  initialValues?: Partial<VisitorAccountFormState>;
  submitError?: string;
  submitLabel?: string;
  backLabel?: string;
  submitDisabled?: boolean;
  isSubmitting?: boolean;
  loadingMessage?: string;
  loginHref?: string;
  onLoginClick?: () => void;
  termsContent?: string;
  termsAccepted?: boolean;
  onTermsAcceptedChange?: (accepted: boolean) => void;
};

type VisitorAccountStepWithCheckInProps = VisitorAccountStepBaseProps & {
  requireCheckInFields?: true;
  workAreas: VisitorWorkAreaOption[];
  onSubmit: (data: VisitorAccountValues) => void;
};

type VisitorAccountStepWithoutCheckInProps = VisitorAccountStepBaseProps & {
  requireCheckInFields: false;
  workAreas?: VisitorWorkAreaOption[];
  onSubmit: (data: VisitorParticipantAccountValues) => void;
};

type VisitorAccountStepProps =
  | VisitorAccountStepWithCheckInProps
  | VisitorAccountStepWithoutCheckInProps;

export const VisitorAccountStep = ({
  workAreas = [],
  onSubmit,
  onBack,
  showBackButton = true,
  initialValues,
  submitError,
  submitLabel = "submit",
  backLabel = "Back",
  submitDisabled = false,
  isSubmitting = false,
  loadingMessage = "Submitting…",
  loginHref,
  onLoginClick,
  termsContent,
  termsAccepted = false,
  onTermsAcceptedChange,
  ...rest
}: VisitorAccountStepProps) => {
  const requireCheckInFields = rest.requireCheckInFields !== false;
  const showTerms = Boolean(termsContent);

  const [values, setValues] = useState<VisitorAccountFormState>({
    ...defaultAccountValues,
    ...initialValues,
  });
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof VisitorAccountFormState, string>>
  >({});
  const [termsError, setTermsError] = useState<string | null>(null);
  const [localTermsAccepted, setLocalTermsAccepted] = useState(termsAccepted);

  const workAreaOptions = workAreas.map((area) => ({
    value: area.id,
    label: area.name,
  }));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setTermsError(null);

    if (showTerms && !localTermsAccepted) {
      setTermsError(TERMS_ACCEPTANCE_ERROR);
      return;
    }

    if (requireCheckInFields) {
      const parsed = visitorRegisterSchema.safeParse(values);
      if (!parsed.success) {
        setFieldErrors(mapZodFieldErrors(parsed.error.flatten().fieldErrors));
        return;
      }
      setFieldErrors({});
      if (showTerms) {
        onTermsAcceptedChange?.(true);
      }
      (onSubmit as VisitorAccountStepWithCheckInProps["onSubmit"])(parsed.data);
      return;
    }

    const { birthDate: _birthDate, areaId: _areaId, ...participantValues } =
      values;
    const parsed = visitorParticipantAccountSchema.safeParse(participantValues);
    if (!parsed.success) {
      setFieldErrors(mapZodFieldErrors(parsed.error.flatten().fieldErrors));
      return;
    }
    setFieldErrors({});
    if (showTerms) {
      onTermsAcceptedChange?.(true);
    }
    (onSubmit as VisitorAccountStepWithoutCheckInProps["onSubmit"])(parsed.data);
  };

  const handleTermsChange = (accepted: boolean) => {
    setLocalTermsAccepted(accepted);
    onTermsAcceptedChange?.(accepted);
    if (accepted) {
      setTermsError(null);
    }
  };

  const setField =
    (key: keyof VisitorAccountFormState) => (value: string) => {
      setValues((prev) => ({ ...prev, [key]: value }));
    };

  const handleNewsletterChange = (checked: boolean) => {
    setValues((prev) => ({ ...prev, newsletterSubscribe: checked }));
  };

  if (isSubmitting) {
    return (
      <div
        className="max-w-(--field-max-width) mx-auto title-padding pb-[15px] lg:pb-[30px]"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="flex justify-center items-center min-h-[200px] w-full">
          <LoadingSpinner />
        </div>
        <p className="sr-only">{loadingMessage}</p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-(--field-max-width) lg:max-w-[1045px] mx-auto title-padding pb-[15px] lg:pb-[30px]"
      noValidate
    >
      {submitError ? (
        <p
          role="alert"
          className="max-w-(--field-max-width) mx-auto pb-[15px] body-text text-(--primary-color)"
        >
          {submitError}
        </p>
      ) : null}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[15px] lg:gap-[30px]">
        <ParticipateFormField
          label="First name"
          name="firstName"
          required
          value={values.firstName}
          onChange={setField("firstName")}
          error={fieldErrors.firstName}
          autoComplete="given-name"
        />
        <ParticipateFormField
          label="Last name"
          name="lastName"
          required
          value={values.lastName}
          onChange={setField("lastName")}
          error={fieldErrors.lastName}
          autoComplete="family-name"
        />
        <ParticipateFormField
          label="Email Address"
          name="email"
          type="email"
          required
          value={values.email}
          onChange={setField("email")}
          error={fieldErrors.email}
          autoComplete="email"
        />
        <ParticipateFormField
          label="Password"
          name="password"
          type="password"
          required
          value={values.password}
          onChange={setField("password")}
          error={fieldErrors.password}
          autoComplete="new-password"
        />
        {requireCheckInFields ? (
          <>
            <ParticipateFormSelect
              label="Age range"
              name="birthDate"
              required
              value={values.birthDate}
              onChange={setField("birthDate")}
              error={fieldErrors.birthDate}
              options={ageRangeOptions}
            />
            <ParticipateFormSelect
              label="Work area"
              name="areaId"
              required
              value={values.areaId}
              onChange={setField("areaId")}
              error={fieldErrors.areaId}
              options={workAreaOptions}
            />
          </>
        ) : null}


        <div className="flex gap-[5px]">
          <input
            type="checkbox"
            id="newsletterSubscribe"
            checked={values.newsletterSubscribe}
            onChange={(event) => handleNewsletterChange(event.target.checked)}
            className="size-[15px] border border-(--black-color) accent-(--primary-color) checked:accent-(--primary-color)"
          />
          <label
            htmlFor="newsletterSubscribe"
            className="cursor-pointer body-text"
          >
            Subscribe to newsletter
          </label>
        </div>
      </div>

      {showTerms && termsContent ? (
        <div className="flex flex-col gap-4 pt-[15px] lg:pt-[30px]">
          <ParticipateTermsAcceptance
            termsContent={termsContent}
            accepted={localTermsAccepted}
            onAcceptedChange={handleTermsChange}
            error={termsError ?? undefined}
            checkboxId="account-termsAccepted"
          />
        </div>
      ) : null}

      <div
        className={
          loginHref || (showBackButton && onBack)
            ? "flex justify-between items-end pt-[30px] gap-4"
            : "flex justify-end pt-[30px] gap-4"
        }
      >
        {loginHref || (showBackButton && onBack) ? (
          <div className="flex flex-col items-start gap-3">
            {showBackButton && onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="body-text text-left cursor-pointer"
              >
                {backLabel}
              </button>
            ) : null}
            {loginHref ? (
              <p className="body-text max-w-[160px] lg:max-w-none">
                <Link
                  href={loginHref}
                  onClick={() => onLoginClick?.()}
                >
                  Already have an account? Log in here.
                </Link>
              </p>
            ) : null}
          </div>
        ) : null}
        <BigButton
          as="submit"
          label={submitLabel}
          mode="navbar"
          disabled={submitDisabled}
        />
      </div>
    </form>
  );
};
