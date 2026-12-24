'use client';

import React, { useEffect, useState } from 'react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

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
    <div className="min-h-screen flex flex-col">
      <SiteHeader siteConfig={siteConfig} />
      <main className="flex-1">{children}</main>
      <SiteFooter siteConfig={siteConfig} />
    </div>
  );
}
