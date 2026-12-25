'use client';

import React, { useEffect, useState } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { AdSenseProvider } from './AdSenseProvider';
import { AdSenseSlot } from './AdSenseSlot';

// Fast module-level client cache eliminates redundant network waterfalls across page navigation
let siteCfgCache: { values: Record<string, string>; expiresAt: number } | null = null;
let maintCache: { isLocked: boolean; expiresAt: number } | null = null;

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [siteConfig, setSiteConfig] = useState<Record<string, string> | undefined>(
    () => siteCfgCache?.values
  );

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

    // Client-side fail-safe guard: cached 15s, and ONLY calls /api/auth/me when maintenance is ON!
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    if (!path.startsWith('/login') && !path.startsWith('/maintenance') && !path.startsWith('/setup')) {
      const checkLocked = (locked: boolean) => {
        if (!locked) return;
        fetch('/api/auth/me', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .then((me) => {
            if (me?.user?.role !== 'SUPER_ADMIN') {
              window.location.replace('/maintenance');
            }
          })
          .catch(() => {
            window.location.replace('/maintenance');
          });
      };

      if (maintCache && maintCache.expiresAt > now) {
        checkLocked(maintCache.isLocked);
      } else {
        fetch('/api/public/maintenance-status')
          .then((r) => (r.ok ? r.json() : null))
          .then((maint) => {
            const locked = Boolean(maint?.isLocked);
            maintCache = { isLocked: locked, expiresAt: Date.now() + 15_000 };
            checkLocked(locked);
          })
          .catch(() => {});
      }
    }
  }, []);

  return (
    <AdSenseProvider>
      <div className="min-h-screen flex flex-col">
        <SiteHeader siteConfig={siteConfig} />
        <AdSenseSlot placement="HEADER" />
        <main className="flex-1">{children}</main>
        <AdSenseSlot placement="FOOTER" />
        <SiteFooter siteConfig={siteConfig} />
      </div>
    </AdSenseProvider>
  );
}
