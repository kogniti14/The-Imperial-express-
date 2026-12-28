'use client';

import React from 'react';
import Link from 'next/link';
import { PublicLayout } from './PublicLayout';
import { PageHero } from './PageHero';
import { OFFICIAL_POLICIES, OFFICIAL_POLICY_LIST, OFFICIAL_POLICY_META, type OfficialPolicyDoc } from '@/lib/official-policies';
import { ShieldCheck, Printer, Mail, Phone, MapPin, FileText, ArrowRight } from 'lucide-react';

export function OfficialPolicyPage({ policyKey }: { policyKey: OfficialPolicyDoc['key'] }) {
  const doc = OFFICIAL_POLICIES[policyKey];

  return (
    <PublicLayout>
      <PageHero badge={doc.badge} title={doc.title} subtitle={doc.subtitle} />

      <section className="py-12">
        <div className="container-page max-w-5xl space-y-8">
          {/* Policy Switcher Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-300 bg-white p-3 shadow-sm print:hidden">
            <div className="flex flex-wrap gap-2">
              {OFFICIAL_POLICY_LIST.map((p) => {
                const active = p.key === doc.key;
                return (
                  <Link
                    key={p.key}
                    href={p.href}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-imperial-950 text-gold-300 shadow-sm'
                        : 'bg-ivory-100 text-imperial-800 hover:bg-gold-50 hover:text-imperial-950'
                    }`}
                  >
                    {p.shortTitle}
                  </Link>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-outline py-1.5 px-3 text-xs inline-flex items-center gap-1.5"
            >
              <Printer className="h-3.5 w-3.5" /> Print Policy
            </button>
          </div>

          {/* Official Metadata Header */}
          <div className="card border-gold-300 bg-gradient-to-br from-ivory-50 to-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ivory-200 pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-imperial-950">
                <ShieldCheck className="h-5 w-5 text-gold-700" />
                <span>{OFFICIAL_POLICY_META.operator} — {OFFICIAL_POLICY_META.programme}</span>
              </div>
              <span className="badge-navy font-mono">
                Effective: {OFFICIAL_POLICY_META.effectiveDate} • v{OFFICIAL_POLICY_META.version}
              </span>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed text-imperial-700">
              {OFFICIAL_POLICY_META.intro}
            </p>
            <div className="grid sm:grid-cols-3 gap-3 text-xs text-imperial-700 pt-1">
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-gold-700 shrink-0" />
                <a href={`tel:${OFFICIAL_POLICY_META.phone.replace(/\s+/g, '')}`} className="font-semibold hover:text-gold-700">
                  {OFFICIAL_POLICY_META.phone}
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-gold-700 shrink-0" />
                <a href={`mailto:${OFFICIAL_POLICY_META.email}`} className="font-semibold hover:text-gold-700">
                  {OFFICIAL_POLICY_META.email}
                </a>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-gold-700 shrink-0 mt-0.5" />
                <span>{OFFICIAL_POLICY_META.address}</span>
              </div>
            </div>
          </div>

          {/* Policy Sections */}
          <div className="card p-6 sm:p-10 space-y-8 shadow-imperial">
            {doc.sections.map((sec) => (
              <article key={sec.number} id={`section-${sec.number}`} className="space-y-3 border-b border-ivory-200 pb-7 last:border-b-0 last:pb-0">
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-imperial-950 flex items-baseline gap-2.5">
                  <span className="font-mono text-sm font-bold text-gold-700">{sec.number}.</span>
                  <span>{sec.title}</span>
                </h2>
                <div className="space-y-3 text-sm leading-relaxed text-imperial-800 pl-0 sm:pl-6">
                  {sec.blocks.map((b, i) => (
                    <div key={i} className="space-y-1.5">
                      {b.subheading && (
                        <h3 className="font-bold text-imperial-950 text-sm pt-1">{b.subheading}</h3>
                      )}
                      {b.type === 'p' && b.text && <p>{b.text}</p>}
                      {b.type === 'ul' && b.items && (
                        <ul className="list-disc pl-5 space-y-1.5 text-imperial-700">
                          {b.items.map((item, j) => (
                            <li key={j}>{item}</li>
                          ))}
                        </ul>
                      )}
                      {b.type === 'note' && b.text && (
                        <div className="rounded-xl border border-gold-300 bg-gold-50/50 px-4 py-3 text-xs text-imperial-800">
                          <FileText className="h-3.5 w-3.5 inline mr-1.5 text-gold-700" />
                          {b.text.includes('https://') ? (
                            <>
                              How Google uses data when you use partner sites or apps:{' '}
                              <a
                                href="https://policies.google.com/technologies/partner-sites"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-imperial-950 underline decoration-gold-500 hover:text-gold-700"
                              >
                                Google Partner Sites Privacy Information
                              </a>
                            </>
                          ) : (
                            b.text
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>

          {/* Grievance & Complaint Tracking CTA */}
          <div className="rounded-2xl bg-imperial-950 text-ivory-50 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">
                Grievance &amp; Data Protection Support
              </div>
              <h3 className="font-serif text-xl font-bold">Need help or want to file a privacy or refund request?</h3>
              <p className="text-xs text-imperial-200">
                Write to {OFFICIAL_POLICY_META.email}, call {OFFICIAL_POLICY_META.phone}, or submit a tracked support ticket.
              </p>
            </div>
            <Link href="/contact" className="btn-gold py-2.5 px-5 text-xs shrink-0 inline-flex items-center gap-1.5">
              Contact Grievance Desk <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
