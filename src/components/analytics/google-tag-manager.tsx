"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { config } from "@/config";
import { getCookieConsent } from "@/app/actions/cookieConsent";
import { useCookieBannerConsent } from "@/components/cookies/cookies-banner";

export const GoogleTagManager = () => {
  const [hasConsent, setHasConsent] = useState(false);
  const subscribeConsentChange = useCookieBannerConsent();

  useEffect(() => {
    if (!config.gtmId) {
      return;
    }

    const checkConsent = async () => {
      const consent = await getCookieConsent();
      setHasConsent(consent);
    };

    void checkConsent();
  }, []);

  useEffect(() => {
    if (!config.gtmId) {
      return;
    }

    return subscribeConsentChange((status) => {
      setHasConsent(status === "accepted");
    });
  }, [subscribeConsentChange]);

  if (!config.gtmId) {
    return null;
  }

  if (!hasConsent) {
    return null;
  }

  const gtmId = config.gtmId;

  return (
    <>
      <Script
        id="gtm"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${gtmId}');`,
        }}
      />
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`}
          height="0"
          width="0"
          style={{ display: "none", visibility: "hidden" }}
          title="Google Tag Manager"
        />
      </noscript>
    </>
  );
};
