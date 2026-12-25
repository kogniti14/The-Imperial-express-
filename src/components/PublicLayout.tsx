'use client';

import React, { useEffect, useState } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { AdSenseProvider } from './AdSenseProvider';
import { AdSenseSlot } from './AdSenseSlot';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [siteConfig, setSiteConfig] = useState<Record<string, string> | undefined>(undefined);

  useEffect(() => {
    fetch('/api/public/site-config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.values) setSiteConfig(d.values);
      })
      .catch(() => {});

    // Client-side fail-safe guard: if Maintenance/Emergency Lockdown is ON and visitor is NOT SUPER_ADMIN, redirect to /maintenance
    const path = typeof window !== 'undefined' ? window.location.pathname : '';
    if (!path.startsWith('/login') && !path.startsWith('/maintenance') && !path.startsWith('/setup')) {
      Promise.all([
        fetch('/api/public/maintenance-status', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch('/api/auth/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]).then(([maint, me]) => {
        if (maint?.isLocked && me?.user?.role !== 'SUPER_ADMIN') {
          window.location.replace('/maintenance');
        }
      });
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
