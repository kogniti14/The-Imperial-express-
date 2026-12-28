'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown,
  ExternalLink,
  Globe,
  Info,
  Mail,
  MapPin,
  Phone,
  Search,
  X,
} from 'lucide-react';
import {
  FAQ_IMPORTANT_NOTE,
  FAQ_SECTIONS,
  OFFICIAL_FAQS,
  type OfficialFaqItem,
} from '@/lib/official-faqs';

interface ExtraFaqItem {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export function OfficialFaqDirectory({ extraFaqs = [] }: { extraFaqs?: ExtraFaqItem[] }) {
  const [query, setQuery] = useState('');
  const [activeSection, setActiveSection] = useState<string>('all');
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({ 'faq-q1': true });
  const [allExpanded, setAllExpanded] = useState(false);

  const normalizedQuery = query.trim().toLowerCase();

  const matchesQuery = (text: string) =>
    !normalizedQuery || text.toLowerCase().includes(normalizedQuery);

  const filteredOfficial = useMemo(() => {
    return OFFICIAL_FAQS.filter((faq) => {
      if (activeSection !== 'all' && activeSection !== faq.sectionId) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        `q${faq.number}`,
        faq.sectionTitle,
        faq.category,
        faq.question,
        faq.answer,
        ...(faq.bullets || []),
        ...(faq.policyLinks?.map((p) => p.label) || []),
        faq.afterBullets || '',
      ].join(' ');
      return matchesQuery(haystack);
    });
  }, [activeSection, normalizedQuery]);

  const filteredExtra = useMemo(() => {
    if (activeSection !== 'all' && activeSection !== 'additional') return [];
    return extraFaqs.filter((f) =>
      matchesQuery(`${f.category} ${f.question} ${f.answer}`)
    );
  }, [activeSection, normalizedQuery, extraFaqs]);

  const groupedSections = useMemo(() => {
    return FAQ_SECTIONS.map((section) => ({
      section,
      items: filteredOfficial.filter((f) => f.sectionId === section.id),
    })).filter((g) => g.items.length > 0);
  }, [filteredOfficial]);

  const totalVisible = filteredOfficial.length + filteredExtra.length;

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleExpandAll = () => {
    if (allExpanded) {
      setOpenIds({});
      setAllExpanded(false);
    } else {
      const next: Record<string, boolean> = {};
      filteredOfficial.forEach((f) => { next[f.id] = true; });
      filteredExtra.forEach((f) => { next[f.id] = true; });
      setOpenIds(next);
      setAllExpanded(true);
    }
  };

  const isItemOpen = (id: string) => Boolean(openIds[id] || normalizedQuery.length >= 2);

  return (
    <div className="space-y-8">
      {/* Search + Expand/Collapse Toolbar */}
      <div className="rounded-2xl border border-ivory-300 bg-white p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-imperial-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all 57 FAQs (e.g., UDISE, logo, photograph, refund, certificate)..."
              className="input-field pl-10 pr-9"
              aria-label="Search frequently asked questions"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-imperial-400 hover:text-imperial-700"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <span className="text-xs font-semibold text-imperial-500">
              Showing {totalVisible} of {OFFICIAL_FAQS.length + extraFaqs.length}
            </span>
            <button
              type="button"
              onClick={toggleExpandAll}
              className="btn-outline py-2 px-3.5 text-xs whitespace-nowrap"
            >
              {allExpanded ? 'Collapse All' : 'Expand All'}
            </button>
          </div>
        </div>

        {/* Section Filter Chips */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('all')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
              activeSection === 'all'
                ? 'bg-imperial-950 text-gold-300 border-imperial-950'
                : 'bg-ivory-100 text-imperial-700 border-ivory-300 hover:border-gold-400'
            }`}
          >
            All Sections ({OFFICIAL_FAQS.length + extraFaqs.length})
          </button>
          {FAQ_SECTIONS.map((s) => {
            const count = OFFICIAL_FAQS.filter((f) => f.sectionId === s.id).length;
            const active = activeSection === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSection(s.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
                  active
                    ? 'bg-imperial-950 text-gold-300 border-imperial-950'
                    : 'bg-ivory-100 text-imperial-700 border-ivory-300 hover:border-gold-400'
                }`}
              >
                {s.number}. {s.shortTitle} ({count})
              </button>
            );
          })}
          {extraFaqs.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveSection('additional')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
                activeSection === 'additional'
                  ? 'bg-imperial-950 text-gold-300 border-imperial-950'
                  : 'bg-ivory-100 text-imperial-700 border-ivory-300 hover:border-gold-400'
              }`}
            >
              Additional Updates ({extraFaqs.length})
            </button>
          )}
        </div>
      </div>

      {/* Empty Search State */}
      {totalVisible === 0 && (
        <div className="rounded-2xl border border-ivory-300 bg-white p-10 text-center">
          <p className="font-serif text-xl font-bold text-imperial-950">No matching questions found</p>
          <p className="text-sm text-imperial-600 mt-2">
            Try a different keyword or clear the search filter to browse all official FAQs.
          </p>
          <button
            type="button"
            onClick={() => { setQuery(''); setActiveSection('all'); }}
            className="btn-primary mt-5 text-xs px-5 py-2.5"
          >
            Show All FAQs
          </button>
        </div>
      )}

      {/* Official Grouped Sections (Q1–Q57) */}
      <div className="space-y-10">
        {groupedSections.map(({ section, items }) => (
          <section key={section.id} id={section.id} className="scroll-mt-24">
            <div className="flex items-center justify-between gap-3 mb-4 pb-2.5 border-b border-ivory-300">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-imperial-950 text-gold-300 text-xs font-bold">
                  {section.number}
                </span>
                <h2 className="font-serif text-2xl font-bold text-imperial-950">
                  {section.title}
                </h2>
              </div>
              <span className="text-xs font-semibold text-imperial-500 shrink-0">
                {items.length} {items.length === 1 ? 'question' : 'questions'}
              </span>
            </div>

            <div className="space-y-3">
              {items.map((faq) => (
                <OfficialFaqCard
                  key={faq.id}
                  faq={faq}
                  isOpen={isItemOpen(faq.id)}
                  onToggle={() => toggleItem(faq.id)}
                />
              ))}
            </div>
          </section>
        ))}

        {/* Any Additional Custom FAQs Published in Admin CMS */}
        {filteredExtra.length > 0 && (
          <section id="additional-faqs" className="scroll-mt-24">
            <div className="flex items-center justify-between gap-3 mb-4 pb-2.5 border-b border-ivory-300">
              <h2 className="font-serif text-2xl font-bold text-imperial-950">
                Additional Announcements &amp; Updates
              </h2>
              <span className="text-xs font-semibold text-imperial-500 shrink-0">
                {filteredExtra.length} {filteredExtra.length === 1 ? 'question' : 'questions'}
              </span>
            </div>
            <div className="space-y-3">
              {filteredExtra.map((f) => {
                const open = isItemOpen(f.id);
                return (
                  <div
                    key={f.id}
                    className="rounded-xl border border-ivory-300 bg-white overflow-hidden transition hover:border-gold-300"
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(f.id)}
                      aria-expanded={open}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    >
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-gold-700 block mb-0.5">
                          {f.category}
                        </span>
                        <span className="font-semibold text-sm sm:text-base text-imperial-950">
                          {f.question}
                        </span>
                      </div>
                      <ChevronDown
                        className={`h-5 w-5 text-imperial-500 shrink-0 transition-transform duration-200 ${
                          open ? 'rotate-180 text-gold-600' : ''
                        }`}
                      />
                    </button>
                    {open && (
                      <div className="px-5 pb-5 text-sm leading-relaxed text-imperial-700 border-t border-ivory-200 pt-3.5 whitespace-pre-line">
                        {f.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Verbatim Important Note */}
      <div className="rounded-2xl border border-gold-300 bg-gold-50/70 p-5 sm:p-6 flex items-start gap-3.5">
        <Info className="h-5 w-5 text-gold-700 shrink-0 mt-0.5" />
        <p className="text-sm leading-relaxed text-imperial-900">
          <span className="font-bold text-imperial-950">Important Note: </span>
          {FAQ_IMPORTANT_NOTE}
        </p>
      </div>

      {/* Direct Support CTA */}
      <div className="rounded-2xl bg-imperial-950 text-ivory-50 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div>
          <h3 className="font-serif text-2xl font-bold">Still have a question?</h3>
          <p className="text-sm text-imperial-200 mt-1">
            Reach THE IMPERIAL EXPRESS support desk at{' '}
            <a href="mailto:info@theimperialexpress.com" className="text-gold-300 underline hover:text-gold-200">
              info@theimperialexpress.com
            </a>{' '}
            or call{' '}
            <a href="tel:+919217106881" className="text-gold-300 underline hover:text-gold-200">
              +91 9217106881
            </a>.
          </p>
        </div>
        <Link href="/contact" className="btn-gold px-5 py-2.5 text-sm shrink-0">
          Contact Support
        </Link>
      </div>
    </div>
  );
}

function OfficialFaqCard({
  faq,
  isOpen,
  onToggle,
}: {
  faq: OfficialFaqItem;
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      id={faq.id}
      className={`rounded-xl border bg-white overflow-hidden transition ${
        isOpen ? 'border-gold-400 shadow-sm' : 'border-ivory-300 hover:border-gold-300'
      }`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left"
      >
        <div className="flex items-start gap-3 min-w-0">
          <span className="inline-flex items-center justify-center rounded-md bg-gold-100 px-2 py-0.5 text-[11px] font-bold text-gold-800 shrink-0 mt-0.5">
            Q{faq.number}
          </span>
          <span className="font-semibold text-sm sm:text-base text-imperial-950 leading-snug">
            {faq.question}
          </span>
        </div>
        <ChevronDown
          className={`h-5 w-5 text-imperial-500 shrink-0 mt-0.5 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-gold-600' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="px-5 pb-5 pt-3.5 text-sm leading-relaxed text-imperial-700 border-t border-ivory-200 space-y-3 sm:pl-[3.85rem]">
          {faq.contactBlock ? (
            <div className="rounded-xl border border-ivory-300 bg-ivory-100/70 p-4 space-y-2.5 text-imperial-900">
              <div className="font-serif text-base font-bold text-imperial-950">
                THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment
              </div>
              <div className="flex items-center gap-2.5 text-sm">
                <Mail className="h-4 w-4 text-gold-700 shrink-0" />
                <span>
                  <span className="font-semibold">Email: </span>
                  <a href="mailto:info@theimperialexpress.com" className="text-imperial-800 underline hover:text-gold-700">
                    info@theimperialexpress.com
                  </a>
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-sm">
                <Phone className="h-4 w-4 text-gold-700 shrink-0" />
                <span>
                  <span className="font-semibold">Phone: </span>
                  <a href="tel:+919217106881" className="text-imperial-800 underline hover:text-gold-700">
                    +91 9217106881
                  </a>
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-sm">
                <MapPin className="h-4 w-4 text-gold-700 shrink-0 mt-0.5" />
                <span>
                  <span className="font-semibold">Address: </span>
                  Greater Noida West, Uttar Pradesh – 201306
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-sm">
                <Globe className="h-4 w-4 text-gold-700 shrink-0" />
                <span>
                  <span className="font-semibold">Website: </span>
                  <a
                    href="https://theimperialexpress.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-imperial-800 underline hover:text-gold-700"
                  >
                    https://theimperialexpress.com
                  </a>
                </span>
              </div>
            </div>
          ) : (
            <p>{faq.answer}</p>
          )}

          {faq.bullets && faq.bullets.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-imperial-700">
              {faq.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}

          {faq.policyLinks && faq.policyLinks.length > 0 && (
            <ul className="space-y-1.5">
              {faq.policyLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex items-center gap-1.5 font-semibold text-imperial-900 underline decoration-gold-500 underline-offset-2 hover:text-gold-700"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-gold-600" />
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {faq.afterBullets && <p>{faq.afterBullets}</p>}
        </div>
      )}
    </div>
  );
}
