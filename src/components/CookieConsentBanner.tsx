import React, { useCallback, useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';
import { SiteLanguage, UI_TRANSLATIONS } from '../utils/i18n';

export const COOKIE_CONSENT_STORAGE_KEY = 'site_cookie_consent';
export const OPEN_COOKIE_BANNER_EVENT = 'rodaleve:open-cookie-banner';

export type CookieConsentChoice = 'granted' | 'denied';

export function readStoredCookieConsent(): CookieConsentChoice | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage?.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'denied') return val;
  } catch {
    // Ignore storage access restriction
  }
  return null;
}

export function applyGoogleConsentUpdate(state: CookieConsentChoice): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(COOKIE_CONSENT_STORAGE_KEY, state);
  } catch {
    // Ignore storage quota / iframe restrictions
  }
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtagProxy(...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }
  window.gtag('consent', 'update', {
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: state,
    analytics_storage: state,
  });
}

export function triggerOpenCookieBanner(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_BANNER_EVENT));
}

interface CookieConsentBannerProps {
  language: SiteLanguage;
  onOpenPrivacy: () => void;
}

export function CookieConsentBanner({ language, onOpenPrivacy }: CookieConsentBannerProps) {
  const dict = UI_TRANSLATIONS[language] || UI_TRANSLATIONS.pt;
  const [visible, setVisible] = useState<boolean>(() => readStoredCookieConsent() === null);

  useEffect(() => {
    const onReopen = () => {
      setVisible(true);
    };
    window.addEventListener(OPEN_COOKIE_BANNER_EVENT, onReopen);
    return () => window.removeEventListener(OPEN_COOKIE_BANNER_EVENT, onReopen);
  }, []);

  const handleChoice = useCallback((choice: CookieConsentChoice) => {
    applyGoogleConsentUpdate(choice);
    setVisible(false);
  }, []);

  if (!visible) return null;

  return (
    <div
      id="cookie-banner"
      role="dialog"
      aria-live="polite"
      aria-label={dict.manageCookies}
      data-html2canvas-ignore="true"
      className="fixed bottom-4 left-4 right-4 z-[9990] mx-auto max-w-[560px] rounded-xl border border-white/15 bg-[#111111] p-4.5 text-sm text-white shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
    >
      <div className="flex items-start gap-3">
        <Cookie className="mt-0.5 h-4 w-4 shrink-0 text-white/80" aria-hidden="true" />
        <p className="m-0 text-[13.5px] leading-relaxed text-white/95">
          {dict.cookieBannerText}{' '}
          <a
            href="/privacidade"
            onClick={(e) => {
              e.preventDefault();
              onOpenPrivacy();
            }}
            className="font-semibold text-white underline underline-offset-2 hover:text-white/80"
          >
            {dict.privacyPolicy}
          </a>
          .
        </p>
      </div>
      <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => handleChoice('denied')}
          className="cursor-pointer rounded-md border border-[#666666] bg-transparent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:border-white/70 hover:bg-white/10"
        >
          {dict.cookieDeclineNonEssential}
        </button>
        <button
          type="button"
          onClick={() => handleChoice('granted')}
          className="cursor-pointer rounded-md bg-white px-3.5 py-2 text-xs font-bold text-[#111111] transition-colors hover:bg-white/90"
        >
          {dict.cookieAcceptAll}
        </button>
      </div>
    </div>
  );
}
