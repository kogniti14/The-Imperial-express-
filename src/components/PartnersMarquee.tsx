'use client';

import React, { useState } from 'react';
import { Building2 } from 'lucide-react';
import { PARTNER_CATEGORY_MAP } from '@/lib/partner-constants';

export interface PublicPartner {
  id: string;
  name: string;
  category: string;
  logoUrl: string;
  websiteUrl?: string | null;
  description?: string | null;
}

function PartnerLogoCard({ partner }: { partner: PublicPartner }) {
  const [imgFailed, setImgFailed] = useState(false);
  const catLabel = PARTNER_CATEGORY_MAP.get(partner.category) || 'Collaborator';

  const cardInner = (
    <div
      title={partner.description ? `${partner.name} — ${partner.description}` : `${partner.name} (${catLabel})`}
      className="group flex flex-col items-center justify-center rounded-2xl border border-ivory-300 bg-white px-6 py-4 h-[108px] w-[210px] sm:w-[232px] shrink-0 shadow-sm transition-all duration-200 hover:border-gold-400 hover:shadow-md hover:-translate-y-0.5"
    >
      <div className="flex h-14 w-full items-center justify-center">
        {imgFailed ? (
          <div className="flex items-center gap-1.5 text-imperial-500 text-xs font-semibold">
            <Building2 className="h-5 w-5 text-gold-600 shrink-0" />
            <span className="truncate max-w-[150px]">{partner.name}</span>
          </div>
        ) : (
          <img
            src={partner.logoUrl}
            alt={partner.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="max-h-12 max-w-[175px] w-auto h-auto object-contain grayscale-[15%] opacity-90 transition-all duration-200 group-hover:grayscale-0 group-hover:opacity-100"
          />
        )}
      </div>
      <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-imperial-500 truncate max-w-full">
        {partner.name}
      </div>
    </div>
  );

  if (partner.websiteUrl) {
    return (
      <a
        href={partner.websiteUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Visit ${partner.name}`}
        className="shrink-0 mr-5 focus:outline-none focus:ring-2 focus:ring-gold-400 rounded-2xl"
      >
        {cardInner}
      </a>
    );
  }

  return <div className="shrink-0 mr-5">{cardInner}</div>;
}

export function PartnersMarquee({ partners }: { partners: PublicPartner[] }) {
  // Never display decorative sample/fake logos when none are approved & published.
  if (!partners || partners.length === 0) return null;

  const useMarquee = partners.length >= 4;

  return (
    <section
      aria-label="Our Industry Partners and Collaborators"
      className="py-14 bg-ivory-100/80 border-y border-ivory-300"
    >
      <div className="container-page">
        <div className="text-center max-w-2xl mx-auto mb-9">
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">
            Strategic Ecosystem
          </div>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-imperial-950">
            OUR INDUSTRY PARTNERS &amp; COLLABORATORS
          </h2>
          <p className="mt-2.5 text-sm sm:text-base text-imperial-600 italic">
            Building meaningful partnerships and stronger collaborations to create greater educational opportunities.
          </p>
        </div>

        {useMarquee ? (
          <div className="marquee-container relative overflow-hidden py-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 sm:w-20 bg-gradient-to-r from-ivory-100 to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 sm:w-20 bg-gradient-to-l from-ivory-100 to-transparent" />
            <div className="partner-marquee-track">
              {[...partners, ...partners].map((p, idx) => (
                <PartnerLogoCard key={`${p.id}-${idx}`} partner={p} />
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-5">
            {partners.map((p) => (
              <div key={p.id} className="[&>div]:mr-0 [&>a]:mr-0">
                <PartnerLogoCard partner={p} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
