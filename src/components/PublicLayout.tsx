'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { AdSenseProvider } from './AdSenseProvider';
import { AdSenseSlot } from './AdSenseSlot';
import { MaintenanceModeBanner } from './MaintenanceModeBanner';
import { LiveUpdateManager } from './LiveUpdateManager';

// Fast module-level client cache for site text config only (never cache auth or maintenance status!)
let siteCfgCache: { values: Record<string, string>; expiresAt: number } | null = null;

export interface ActivePublicUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [siteConfig, setSiteConfig] = useState<Record<string, string> | undefined>(
    () => siteCfgCache?.values
  );
  const [maintInfo, setMaintInfo] = useState<{
    isLocked: boolean;
    emergencyLockdown: boolean;
    state: string;
    reason?: string | null;
  } | null>(null);
  const [currentUser, setCurrentUser] = useState<ActivePublicUser | null>(null);

  const checkSessionAndMaintenance = useCallback(async () => {
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    const isExempt =
      path.startsWith('/login') ||
      path.startsWith('/maintenance') ||
      path.startsWith('/setup');

    try {
      const [meRes, maintRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }).catch(() => null),
        isExempt
          ? Promise.resolve(null)
          : fetch('/api/public/maintenance-status', { cache: 'no-store' }).catch(() => null),
      ]);

      let role: string | null = null;
      if (meRes && meRes.ok) {
        const me = await meRes.json().catch(() => null);
        if (me?.authenticated && me?.user) {
          role = me.user.role || null;
          setCurrentUser({
            id: me.user.id,
            name: me.user.name,
            email: me.user.email,
            role: me.user.role,
          });
        } else {
          setCurrentUser(null);
        }
      }

      if (maintRes && maintRes.ok) {
        const maint = await maintRes.json().catch(() => null);
        if (maint) {
          const locked = Boolean(maint.isLocked);
          setMaintInfo({
            isLocked: locked,
            emergencyLockdown: Boolean(maint.emergencyLockdown),
            state: String(maint.state || 'ONLINE'),
            reason: maint.reason || null,
          });
          // Only redirect when we have a CONFIRMED clean /api/auth/me response showing non-SUPER_ADMIN!
          // Never kick out a logged-in Super Admin on a transient network hiccup!
          if (locked && meRes && meRes.ok && role !== 'SUPER_ADMIN') {
            window.location.replace('/maintenance');
          }
        }
      }
    } catch {
      // Non-blocking — never force logout or redirect on transient error
    }
  }, []);

  useEffect(() => {
    const now = Date.now();
    if (siteCfgCache && siteCfgCache.expiresAt > now) {
      setSiteConfig(siteCfgCache.values);
    } else {
      fetch('/api/public/site-config')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.values) {
            siteCfgCache = { values: d.values, expiresAt: Date.now() + 30_000 };
            setSiteConfig(d.values);
          }
        })
        .catch(() => {});
    }

    checkSessionAndMaintenance();
    const interval = setInterval(checkSessionAndMaintenance, 20_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkSessionAndMaintenance();
    };
    const onLiveContent = () => {
      fetch('/api/public/site-config', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.values) {
            siteCfgCache = { values: d.values, expiresAt: Date.now() + 30_000 };
            setSiteConfig(d.values);
          }
        })
        .catch(() => {});
      checkSessionAndMaintenance();
    };
    window.addEventListener('focus', checkSessionAndMaintenance);
    window.addEventListener('ie:live-content-updated', onLiveContent);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkSessionAndMaintenance);
      window.removeEventListener('ie:live-content-updated', onLiveContent);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkSessionAndMaintenance]);

  return (
    <AdSenseProvider>
      <div className="min-h-screen flex flex-col">
        <MaintenanceModeBanner initialState={maintInfo} role={currentUser?.role ?? null} />
        <SiteHeader siteConfig={siteConfig} currentUser={currentUser} />
        <AdSenseSlot placement="HEADER" />
        <main className="flex-1">{children}</main>
        <AdSenseSlot placement="FOOTER" />
        <SiteFooter siteConfig={siteConfig} />
        <LiveUpdateManager />
      </div>
    </AdSenseProvider>
  );
}
