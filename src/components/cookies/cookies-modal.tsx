"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  getCookieConsent,
  setCookieConsent,
} from "@/app/actions/cookieConsent";
import { useNotifyCookieConsent } from "@/components/cookies/cookies-banner";
import { config } from "@/config";

interface CookieSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const hasGtm = Boolean(config.gtmId);

export function CookieSettingsModal({
  isOpen,
  onClose,
}: CookieSettingsModalProps) {
  const [cookiesEnabled, setCookiesEnabled] = useState(false);
  const router = useRouter();
  const notifyConsentChange = useNotifyCookieConsent();

  useEffect(() => {
    const checkConsent = async () => {
      const hasConsent = await getCookieConsent();
      setCookiesEnabled(hasConsent);
    };
    checkConsent();
  }, [isOpen]);

  const handleToggleCookies = async () => {
    const nextEnabled = !cookiesEnabled;
    await setCookieConsent(nextEnabled);
    setCookiesEnabled(nextEnabled);
    notifyConsentChange(nextEnabled ? "accepted" : "declined");
    router.refresh();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[425px] text-(--black-color)">
        <DialogHeader>
          <DialogTitle>Cookie Settings</DialogTitle>
          <DialogDescription>
            Manage your cookie preferences here.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center space-x-2 py-4">
          <Switch
            id="cookie-consent"
            checked={cookiesEnabled}
            onCheckedChange={handleToggleCookies}
          />
          <Label htmlFor="cookie-consent">
            {hasGtm
              ? "Enable session and analytics/marketing cookies"
              : "Enable session cookies"}
          </Label>
        </div>
        <DialogDescription className="text-sm text-(--black-color)">
          {cookiesEnabled
            ? hasGtm
              ? "Cookies are currently enabled. You can log in. Analytics/marketing tools via Google Tag Manager (GA4 and Meta Pixel) may also run."
              : "Cookies are currently enabled. You can log in."
            : hasGtm
              ? "Cookies are currently disabled. You won't be able to log in or use certain features, and Google Tag Manager (including GA4 and Meta Pixel) will not load."
              : "Cookies are currently disabled. You won't be able to log in or use certain features of the site."}
        </DialogDescription>
        <Button onClick={onClose} className="mt-4">
          Close
        </Button>
      </DialogContent>
    </Dialog>
  );
}
