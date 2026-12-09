"use client";

import { getBigButtonClassName } from "@/components/big-button";
import { cn } from "@/lib/utils";

type MolliePayButtonProps = {
  href: string;
};

export const MolliePayButton = ({ href }: MolliePayButtonProps) => {
  return (
    <div className="space-y-2 text-center">
      <a
        href={href}
        aria-label="Pay now via Mollie"
        data-testid="mollie-pay-now"
        tabIndex={0}
        className={cn(
          getBigButtonClassName({ mode: "big" }),
          "group inline-flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--black-color)] focus-visible:ring-offset-2",
        )}
      >
        <span>Pay now</span></a>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG wordmark from public/; invert on Glue primary hover */}
        
      <div className="text-sm text-[var(--black-color)]/70 flex flex-col items-center">
        <p>Secure payment via{" "}</p>
        <img
          src="/payments/mollie-wordmark.svg"
          alt=""
          width={72}
          height={35}
          className="h-10 w-auto group-hover:brightness-0 group-hover:invert"
          aria-hidden="true"
        />
      </div>
      
    </div>
  );
};
