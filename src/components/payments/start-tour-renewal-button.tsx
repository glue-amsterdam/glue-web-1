"use client";

import { startTourRenewalAction } from "@/app/actions/start-tour-renewal";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";

export const StartTourRenewalButton = () => {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleStartRenewal = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await startTourRenewalAction();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Could not start the payment for this tour.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        data-testid="start-tour-renewal"
        onClick={handleStartRenewal}
        disabled={isSubmitting}
        aria-label="Pay for this tour"
      >
        {isSubmitting ? "Starting payment..." : "Pay for this tour"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm">
          {error}
        </p>
      ) : null}
    </div>
  );
};
