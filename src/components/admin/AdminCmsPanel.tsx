'use client';

import React, { useEffect, useState } from 'react';
import { Save, Globe, FileEdit, Plus, ShieldCheck } from 'lucide-react';

async function adminPost(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/manage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

const SECTION_GROUPS = [
  {
    title: 'Header, Brand & Footer',
    fields: [
      { key: 'site_name', label: 'Brand Name' },
      { key: 'site_tagline', label: 'Brand Tagline' },
      { key: 'header_session_badge', label: 'Top Bar Session Badge' },
      { key: 'header_banner_text', label: 'Top Bar Banner Text' },
      { key: 'contact_email', label: 'Official Email' },
      { key: 'contact_phone', label: 'Helpline Phone' },
      { key: 'office_address', label: 'Registered Office Address', textarea: true },
      { key: 'footer_tagline', label: 'Footer Summary', textarea: true },
    ],
  },
  {
    title: 'Homepage Hero Banner',
    fields: [
      { key: 'hero_badge', label: 'Hero Eyebrow Badge' },
      { key: 'hero_title_line1', label: 'Hero Headline (Line 1)' },
      { key: 'hero_title_highlight', label: 'Hero Headline (Gold Highlight)' },
      { key: 'hero_subtitle', label: 'Hero Subtitle Paragraph', textarea: true },
      { key: 'hero_cta_primary', label: 'Primary Button Label' },
      { key: 'hero_cta_secondary', label: 'Secondary Button Label' },
      { key: 'hero_card_title', label: 'Hero Emblem Card Title' },
      { key: 'hero_card_subtitle', label: 'Hero Emblem Card Subtitle' },
      { key: 'hero_stat_1_value', label: 'Active Olympiads Value (blank = live count)' },
      { key: 'hero_stat_1_label', label: 'Hero Stat 1 Label' },
      { key: 'hero_stat_2_value', label: 'Partner Schools Value (blank = live count)' },
      { key: 'hero_stat_2_label', label: 'Hero Stat 2 Label' },
      { key: 'hero_stat_3_value', label: 'Enrolled Scholars Value (blank = live count)' },
      { key: 'hero_stat_3_label', label: 'Hero Stat 3 Label' },
      { key: 'hero_stat_4_value', label: 'Verified Certificates Value (blank = live count)' },
      { key: 'hero_stat_4_label', label: 'Hero Stat 4 Label' },
    ],
  },
  {
    title: 'Homepage Section Headings & Contact CTA',
    fields: [
      { key: 'sec_announcements_title', label: 'Announcements Heading' },
      { key: 'sec_assessments_badge', label: 'Assessments Eyebrow' },
      { key: 'sec_assessments_title', label: 'Assessments Heading' },
      { key: 'sec_assessments_subtitle', label: 'Assessments Subtitle', textarea: true },
      { key: 'sec_participate_badge', label: 'How to Participate Eyebrow' },
      { key: 'sec_participate_title', label: 'How to Participate Heading' },
      { key: 'sec_schedule_title', label: 'Schedule Section Heading' },
      { key: 'sec_resources_title', label: 'Resources Section Heading' },
      { key: 'sec_awards_title', label: 'Awards Section Heading' },
      { key: 'sec_hall_title', label: 'Hall of Fame Heading' },
      { key: 'sec_schools_title', label: 'Partner Schools Heading' },
      { key: 'sec_faq_title', label: 'FAQ Section Heading' },
      { key: 'sec_contact_title', label: 'Contact CTA Heading' },
      { key: 'sec_contact_subtitle', label: 'Contact CTA Subtitle', textarea: true },
    ],
  },
];

export function AdminCmsPanel({
  pages,
  role,
  onRefresh,
  notify,
}: {
  pages: any[];
  role: string;
  onRefresh: () => void;
  notify: (m: string) => void;
}) {
  const isSuper = role === 'SUPER_ADMIN';
  const [contentValues, setContentValues] = useState<Record<string, string>>({});
  const [savingSections, setSavingSections] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [pageForm, setPageForm] = useState({ slug: '', title: '', heroBadge: '', subtitle: '', content: '', metaTitle: '', metaDescription: '' });

  useEffect(() => {
    fetch('/api/admin/manage?entity=site_content')
      .then((r) => r.json())
      .then((d) => {
        if (d?.values) setContentValues(d.values);
      })
      .catch(() => {});
  }, []);

  function selectPage(p: any) {
    setSelectedSlug(p.slug);
    setPageForm({
      slug: p.slug || '',
      title: p.title || '',
      heroBadge: p.heroBadge || '',
      subtitle: p.subtitle || '',
      content: p.content || '',
      metaTitle: p.metaTitle || '',
      metaDescription: p.metaDescription || '',
    });
  }

  async function saveAllSections(e: React.FormEvent) {
    e.preventDefault();
    setSavingSections(true);
    try {
      const res = await adminPost({ entity: 'cms', action: 'save_site_content', data: { values: contentValues } });
      if (res.success) notify('All website sections saved and live!');
      else notify(res.error || 'Could not save site sections.');
    } finally {
      setSavingSections(false);
    }
  }

  async function saveCmsPage(e: React.FormEvent) {
    e.preventDefault();
    const res = await adminPost({ entity: 'cms', action: 'update', data: pageForm });
    if (res.success) {
      notify(`Page /${pageForm.slug} saved and published live!`);
      onRefresh();
    } else notify(res.error || 'Failed to save page.');
  }

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-gold-300 bg-gold-50/60 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-imperial-950">
          <ShieldCheck className="h-5 w-5 text-gold-700 shrink-0" />
          <span>Full Website Content Control — edits publish instantly across the live website.</span>
        </div>
        <span className={isSuper ? 'badge-emerald' : 'badge-amber'}>
          {isSuper ? 'SUPER ADMIN EDIT RIGHTS ACTIVE' : 'READ ONLY — SUPER ADMIN REQUIRED'}
        </span>
      </div>

      {/* Part 1: Homepage & Global Website Sections */}
      <form onSubmit={saveAllSections} className="space-y-6">
        {SECTION_GROUPS.map((group) => (
          <div key={group.title} className="card space-y-4">
            <h3 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
              <Globe className="h-5 w-5 text-gold-600" /> {group.title}
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              {group.fields.map((f) => (
                <div key={f.key} className={f.textarea ? 'sm:col-span-2' : ''}>
                  <label className="label">{f.label}</label>
                  {f.textarea ? (
                    <textarea
                      rows={2}
                      disabled={!isSuper}
                      className="input"
                      value={contentValues[f.key] || ''}
                      onChange={(e) => setContentValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    />
                  ) : (
                    <input
                      disabled={!isSuper}
                      className="input"
                      value={contentValues[f.key] || ''}
                      onChange={(e) => setContentValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {isSuper && (
          <div className="flex justify-end">
            <button type="submit" disabled={savingSections} className="btn-gold px-6 py-3">
              <Save className="h-4 w-4" /> {savingSections ? 'Publishing Changes…' : 'Save All Website Sections'}
            </button>
          </div>
        )}
      </form>

      {/* Part 2: CMS Pages Visual Editor */}
      <div className="card space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <FileEdit className="h-5 w-5 text-gold-600" /> Website Pages Editor (About, Policies, Guidelines)
          </h3>
          {isSuper && (
            <button
              type="button"
              onClick={() => {
                setSelectedSlug('__new__');
                setPageForm({ slug: '', title: '', heroBadge: 'Official Publication', subtitle: '', content: '', metaTitle: '', metaDescription: '' });
              }}
              className="btn-outline py-1.5 px-3 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> New Page
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectPage(p)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition ${
                selectedSlug === p.slug
                  ? 'bg-imperial-950 text-gold-300 border-imperial-950'
                  : 'bg-ivory-100 text-imperial-800 border-ivory-300 hover:border-gold-400'
              }`}
            >
              /{p.slug}
            </button>
          ))}
        </div>

        {selectedSlug ? (
          <form onSubmit={saveCmsPage} className="space-y-4 rounded-xl border border-gold-200 bg-ivory-100/60 p-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Page URL Slug</label>
                <input required disabled={!isSuper || selectedSlug !== '__new__'} className="input font-mono text-xs" placeholder="e.g. scholarships" value={pageForm.slug} onChange={(e) => setPageForm({ ...pageForm, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} />
              </div>
              <div>
                <label className="label">Hero Badge</label>
                <input disabled={!isSuper} className="input" value={pageForm.heroBadge} onChange={(e) => setPageForm({ ...pageForm, heroBadge: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Page Title</label>
                <input required disabled={!isSuper} className="input" value={pageForm.title} onChange={(e) => setPageForm({ ...pageForm, title: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Subtitle</label>
                <input disabled={!isSuper} className="input" value={pageForm.subtitle} onChange={(e) => setPageForm({ ...pageForm, subtitle: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Full Page Content</label>
                <textarea required rows={7} disabled={!isSuper} className="input" value={pageForm.content} onChange={(e) => setPageForm({ ...pageForm, content: e.target.value })} />
              </div>
              <div>
                <label className="label">SEO Meta Title</label>
                <input disabled={!isSuper} className="input" value={pageForm.metaTitle} onChange={(e) => setPageForm({ ...pageForm, metaTitle: e.target.value })} />
              </div>
              <div>
                <label className="label">SEO Meta Description</label>
                <input disabled={!isSuper} className="input" value={pageForm.metaDescription} onChange={(e) => setPageForm({ ...pageForm, metaDescription: e.target.value })} />
              </div>
            </div>
            {isSuper && (
              <button type="submit" className="btn-gold">
                <Save className="h-4 w-4" /> Save Page /{pageForm.slug || 'new'}
              </button>
            )}
          </form>
        ) : (
          <p className="text-xs text-imperial-500">Click any page slug above (e.g. <code>/about</code>, <code>/vision-mission</code>, <code>/terms</code>, <code>/privacy</code>) to edit its full content.</p>
        )}
      </div>
    </div>
  );
}
