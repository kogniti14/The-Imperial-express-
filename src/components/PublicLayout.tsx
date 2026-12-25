'use client';

import React, { useEffect, useState } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import { AdSenseProvider } from './AdSenseProvider';
import { AdSenseSlot } from './AdSenseSlot';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [siteConfig, setSiteConfig] = useState<Record<string, string> | undefined>(undefined);

  useEffect(() => {
    fetch('/api/public/site-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.values) setSiteConfig(d.values);
      })
      .catch(() => {});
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
