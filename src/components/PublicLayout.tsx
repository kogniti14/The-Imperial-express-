'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { AdSenseProvider } from './AdSenseProvider';
import { AdSenseSlot } from './AdSenseSlot';
import { MaintenanceModeBanner } from './MaintenanceModeBanner';

// Fast module-level client cache for site text config only (never cache maintenance status!)
let siteCfgCache: { values: Record<string, string>; expiresAt: number } | null = null;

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
  const [viewerRole, setViewerRole] = useState<string | null>(null);

  const checkMaintenance = useCallback(() => {
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    if (path.startsWith('/login') || path.startsWith('/maintenance') || path.startsWith('/setup')) {
      return;
    }

    fetch('/api/public/maintenance-status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((maint) => {
        if (!maint) return;
        const locked = Boolean(maint.isLocked);
        setMaintInfo({
          isLocked: locked,
          emergencyLockdown: Boolean(maint.emergencyLockdown),
          state: String(maint.state || 'ONLINE'),
          reason: maint.reason || null,
        });
        if (!locked) return;

        fetch('/api/auth/me', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((me) => {
            const role = me?.user?.role || null;
            setViewerRole(role);
            if (role !== 'SUPER_ADMIN') {
              window.location.replace('/maintenance');
            }
          })
          .catch(() => {
            window.location.replace('/maintenance');
          });
      })
      .catch(() => {});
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

    checkMaintenance();
    const interval = setInterval(checkMaintenance, 15_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkMaintenance();
    };
    window.addEventListener('focus', checkMaintenance);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkMaintenance);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkMaintenance]);

  return (
    <AdSenseProvider>
      <div className="min-h-screen flex flex-col">
        <MaintenanceModeBanner initialState={maintInfo} role={viewerRole} />
        <SiteHeader siteConfig={siteConfig} />
        <AdSenseSlot placement="HEADER" />
        <main className="flex-1">{children}</main>
        <AdSenseSlot placement="FOOTER" />
        <SiteFooter siteConfig={siteConfig} />
      </div>
    </AdSenseProvider>
  );
}
