'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isPathProhibited, getPageKeyFromPath } from '@/lib/adsense-client';
import { ShieldCheck } from 'lucide-react';

export interface PublicAdUnit {
  id: string;
  name: string;
  slotId: string;
  placement: string;
  format: string;
  fullWidthResponsive: boolean;
  pageScope: string;
  deviceTarget: string;
}

export interface PublicAdSenseState {
  adClientId: string | null;
  verificationMetaTag: string | null;
  approvalStatus: string;
  adsEnabled: boolean;
  autoAdsEnabled: boolean;
  manualAdsEnabled: boolean;
  childDirectedMode: boolean;
  requireConsent: boolean;
  previewMode: boolean;
  adFrequency: string;
  pageControls: Record<string, boolean>;
  units: PublicAdUnit[];
}

const DEFAULT_STATE: PublicAdSenseState = {
  adClientId: null,
  verificationMetaTag: null,
  approvalStatus: 'NOT_CONNECTED',
  adsEnabled: false,
  autoAdsEnabled: false,
  manualAdsEnabled: false,
  childDirectedMode: true,
  requireConsent: true,
  previewMode: false,
  adFrequency: 'BALANCED',
  pageControls: {},
  units: [],
};

type ConsentValue = 'accepted' | 'non_personalized' | null;

const AdSenseContext = createContext<{
  state: PublicAdSenseState;
  consent: ConsentValue;
  pageAllowed: boolean;
  pageKey: string | null;
  prohibited: boolean;
}>({
  state: DEFAULT_STATE,
  consent: null,
  pageAllowed: false,
  pageKey: null,
  prohibited: true,
});

export function useAdSense() {
  return useContext(AdSenseContext);
}

const CONSENT_STORAGE_KEY = 'ie_ad_consent_v1';
let adsenseClientCache: { data: PublicAdSenseState; expiresAt: number } | null = null;

export function AdSenseProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const [state, setState] = useState<PublicAdSenseState>(
    () => adsenseClientCache?.data || DEFAULT_STATE
  );
  const [consent, setConsent] = useState<ConsentValue>(null);
  const [consentChecked, setConsentChecked] = useState(false);

  const prohibited = isPathProhibited(pathname);
  const pageKey = getPageKeyFromPath(pathname);
  const pageAllowed = !prohibited && (!pageKey || state.pageControls[pageKey] !== false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CONSENT_STORAGE_KEY);
      if (saved === 'accepted' || saved === 'non_personalized') setConsent(saved);
    } catch {
      // ignore storage errors
    } finally {
      setConsentChecked(true);
    }
  }, []);

  useEffect(() => {
    if (prohibited) return;
    if (adsenseClientCache && adsenseClientCache.expiresAt > Date.now()) {
      setState(adsenseClientCache.data);
      return;
    }
    fetch('/api/public/adsense')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          adsenseClientCache = { data: d, expiresAt: Date.now() + 60_000 };
          setState(d);
        }
      })
      .catch(() => {});
  }, [prohibited]);

  // Dynamically load official Google AdSense script ONLY when APPROVED, enabled, eligible page, and consent satisfied
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (prohibited || !pageAllowed) return;
    if (state.approvalStatus !== 'APPROVED' || !state.adsEnabled || !state.adClientId) return;
    if (state.requireConsent && !consent) return;

    // Non-personalized / child-directed compliance flags before script loads
    (window as any).adsbygoogle = (window as any).adsbygoogle || [];
    if (state.childDirectedMode || consent === 'non_personalized') {
      (window as any).adsbygoogle.requestNonPersonalizedAds = 1;
    }

    const scriptId = 'ie-google-adsense-script';
    if (document.getElementById(scriptId)) return;

    const script = document.createElement('script');
    script.id = scriptId;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(state.adClientId)}`;
    if (state.childDirectedMode) {
      script.setAttribute('data-tag-for-child-directed-treatment', '1');
    }
    document.head.appendChild(script);
  }, [prohibited, pageAllowed, state, consent]);

  function saveConsent(choice: 'accepted' | 'non_personalized') {
    setConsent(choice);
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, choice);
    } catch {
      // ignore
    }
  }

  const showConsentBanner =
    consentChecked &&
    !prohibited &&
    state.requireConsent &&
    !consent &&
    state.approvalStatus === 'APPROVED' &&
    state.adsEnabled;

  return (
    <AdSenseContext.Provider value={{ state, consent, pageAllowed, pageKey, prohibited }}>
      {children}
      {showConsentBanner && (
        <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-3xl rounded-2xl border border-gold-300 bg-imperial-950/95 p-4 text-ivory-100 shadow-2xl backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs leading-relaxed flex-1 min-w-[220px]">
              <ShieldCheck className="h-5 w-5 text-gold-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">Privacy &amp; Advertising Preferences</div>
                <p className="text-ivory-300 mt-0.5">
                  We use cookies and privacy-safe Google AdSense notices on public informational pages to support free academic resources. Student dashboards, exams, and registrations remain ad-free. Read our{' '}
                  <Link href="/privacy" className="underline text-gold-300 font-semibold">Privacy Policy</Link>.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => saveConsent('non_personalized')}
                className="rounded-lg border border-ivory-400/50 px-3 py-1.5 text-xs font-semibold text-ivory-100 hover:bg-white/10"
              >
                Non-Personalized Only
              </button>
              <button
                type="button"
                onClick={() => saveConsent('accepted')}
                className="btn-gold py-1.5 px-4 text-xs"
              >
                Accept
              </button>
            </div>
          </div>
        </div>
      )}
    </AdSenseContext.Provider>
  );
}
