"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EmailPreviewViewport = "desktop" | "mobile";

type EmailTemplatePreviewProps = {
  subject: string;
  html: string;
  viewport: EmailPreviewViewport;
  onViewportChange: (viewport: EmailPreviewViewport) => void;
};

export const EmailTemplatePreview = ({
  subject,
  html,
  viewport,
  onViewportChange,
}: EmailTemplatePreviewProps) => {
  const handleDesktopClick = () => {
    onViewportChange("desktop");
  };

  const handleMobileClick = () => {
    onViewportChange("mobile");
  };

  return (
    <div className="flex h-full min-h-[420px] flex-col rounded-md border border-gray-200 bg-gray-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 py-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Preview
          </p>
          <p className="truncate text-sm text-black">{subject || "No subject"}</p>
        </div>
        <div className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant={viewport === "desktop" ? "default" : "outline"}
            onClick={handleDesktopClick}
            aria-pressed={viewport === "desktop"}
          >
            Desktop
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewport === "mobile" ? "default" : "outline"}
            onClick={handleMobileClick}
            aria-pressed={viewport === "mobile"}
          >
            Mobile
          </Button>
        </div>
      </div>
      <div className="flex flex-1 justify-center overflow-auto p-3">
        <iframe
          title="Email preview"
          sandbox=""
          srcDoc={html}
          className={cn(
            "h-[520px] rounded-md border border-gray-200 bg-white",
            viewport === "mobile" ? "w-[375px]" : "w-full"
          )}
        />
      </div>
    </div>
  );
};
