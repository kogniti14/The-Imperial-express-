'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive, ArrowDown, ArrowUp, CheckCircle2, Edit3, ExternalLink, History,
  ImagePlus, Plus, Power, RefreshCw, RotateCcw, Search, ShieldAlert, Trash2, X,
} from 'lucide-react';
import { MAX_PARTNER_LOGO_BYTES, PARTNER_CATEGORIES, PARTNER_CATEGORY_MAP } from '@/lib/partner-constants';

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-100 text-emerald-800',
  DRAFT: 'bg-slate-100 text-slate-700',
  UNPUBLISHED: 'bg-amber-100 text-amber-800',
  ARCHIVED: 'bg-stone-200 text-stone-700',
};

const EMPTY_FORM = {
  name: '',
  category: 'INDUSTRY_PARTNER',
  websiteUrl: '',
  description: '',
  displayOrder: '0',
  showOnHomepage: true,
  enabled: true,
  logoData: '',
  logoDarkData: '',
};

export function AdminPartnersPanel({ notify }: { notify?: (m: string) => void }) {
  const [partners, setPartners] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, published: 0, draft: 0, unpublished: 0, disabled: 0, archived: 0 });
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [editing, setEditing] = useState<any>(null);
  const [historyItem, setHistoryItem] = useState<any>(null);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (filterCat) sp.set('category', filterCat);
      if (filterStatus) sp.set('status', filterStatus);
      const r = await fetch(`/api/admin/partners?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setPartners(Array.isArray(d.partners) ? d.partners : []);
        if (d.summary) setSummary(d.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [q, filterCat, filterStatus]);

  useEffect(() => {
    load();
  }, [load]);

  function readLogoFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'].includes(file.type)) {
        reject(new Error('Allowed formats: PNG, JPG, JPEG, WebP, or safe SVG.'));
        return;
      }
      if (file.size > MAX_PARTNER_LOGO_BYTES) {
        reject(new Error('Logo file exceeds the 2 MB maximum limit.'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.readAsDataURL(file);
    });
  }

  async function createPartner(targetStatus: 'DRAFT' | 'PUBLISHED') {
    setErr(null);
    setMsg(null);
    if (form.name.trim().length < 2) {
      setErr('Organisation / Partner Name is mandatory.');
      return;
    }
    if (!form.logoData) {
      setErr('Please upload an Organisation Logo before saving.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/admin/partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', ...form, status: targetStatus }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Could not save partner.');
      } else {
        const text = targetStatus === 'PUBLISHED'
          ? `Partner "${form.name}" published live on homepage!`
          : `Partner "${form.name}" saved as Draft.`;
        setMsg(text);
        notify?.(text);
        setForm({ ...EMPTY_FORM });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function act(payload: Record<string, unknown>, okMsg: string, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/admin/partners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Action failed.');
      else {
        setMsg(okMsg);
        notify?.(okMsg);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(p: any) {
    setHistoryItem(p);
    setHistoryLogs([]);
    const r = await fetch(`/api/admin/partners?view=history&id=${encodeURIComponent(p.id)}`);
    const d = await r.json();
    if (r.ok) setHistoryLogs(Array.isArray(d.history) ? d.history : []);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Partners &amp; Collaborators Management</h2>
          <p className="text-xs text-imperial-600">
            Only <b>Published &amp; Enabled</b> partners with <b>Show on Homepage</b> active appear inside the continuous scrolling logo slider. No sample logos are ever shown.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPI Strip (Clickable Filters) */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 text-center">
        {[
          { label: 'Total', val: summary.total, cls: 'text-imperial-950', st: '' },
          { label: 'Live on Site', val: summary.published, cls: 'text-emerald-700', st: 'PUBLISHED' },
          { label: 'Drafts', val: summary.draft, cls: 'text-slate-700', st: 'DRAFT' },
          { label: 'Unpublished', val: summary.unpublished, cls: 'text-amber-700', st: 'UNPUBLISHED' },
          { label: 'Disabled', val: summary.disabled, cls: 'text-rose-700', st: 'DISABLED' },
          { label: 'Archived', val: summary.archived, cls: 'text-stone-700', st: 'ARCHIVED' },
        ].map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => setFilterStatus(k.st)}
            className={`card p-3 cursor-pointer hover:border-gold-400 hover:shadow-md transition text-center ${filterStatus === k.st ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
          >
            <div className="text-[10px] font-bold uppercase text-imperial-500">{k.label}</div>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${k.cls}`}>{k.val}</div>
            <div className="text-[9px] text-imperial-400">Filter →</div>
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Creation Form */}
      <div className="card space-y-4">
        <h3 className="font-serif text-lg font-bold text-imperial-950 flex items-center gap-2">
          <Plus className="h-4 w-4 text-gold-700" /> Add New Partner / Collaborator
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="label">Organisation Name *</label>
            <input className="input text-xs" placeholder="e.g. National STEM Foundation" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <label className="label">Partner Category *</label>
            <select className="input text-xs" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {PARTNER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Official Website URL (Optional)</label>
            <input type="url" className="input text-xs" placeholder="https://example.org" value={form.websiteUrl} onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Short Description (Optional)</label>
            <input className="input text-xs" maxLength={300} placeholder="Brief partnership summary (hover tooltip)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div>
            <label className="label">Display Order (0 = First)</label>
            <input type="number" min={0} className="input text-xs" value={form.displayOrder} onChange={(e) => setForm({ ...form, displayOrder: e.target.value })} />
          </div>

          {/* Logo Upload + Instant Preview */}
          <div className="sm:col-span-2">
            <label className="label">Organisation Logo * (PNG, JPG, JPEG, WebP, safe SVG — max 2 MB)</label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="btn-outline py-2 px-3 text-xs cursor-pointer">
                <ImagePlus className="h-4 w-4" /> Choose Logo File
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try {
                      const dataUri = await readLogoFile(f);
                      setForm((prev) => ({ ...prev, logoData: dataUri }));
                      setErr(null);
                    } catch (ex) {
                      setErr(ex instanceof Error ? ex.message : 'Invalid file');
                    }
                  }}
                />
              </label>
              {form.logoData && (
                <div className="flex items-center gap-2 rounded-xl border border-gold-300 bg-white px-3 py-1.5">
                  <img src={form.logoData} alt="Preview" className="h-10 max-w-[140px] object-contain" />
                  <button type="button" onClick={() => setForm({ ...form, logoData: '' })} className="text-[11px] font-bold text-rose-600 hover:underline">Remove</button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-end gap-1.5">
            <label className="flex items-center gap-2 font-semibold text-imperial-800">
              <input type="checkbox" checked={form.showOnHomepage} onChange={(e) => setForm({ ...form, showOnHomepage: e.target.checked })} /> Show on Homepage Slider
            </label>
            <label className="flex items-center gap-2 font-semibold text-imperial-800">
              <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Enabled
            </label>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-ivory-200">
          <button type="button" disabled={busy} onClick={() => createPartner('DRAFT')} className="btn-outline text-xs">Save as Draft</button>
          <button type="button" disabled={busy} onClick={() => createPartner('PUBLISHED')} className="btn-gold text-xs"><Plus className="h-3.5 w-3.5" /> Publish Now</button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid sm:grid-cols-3 gap-2.5">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-3" />
          <input className="input pl-8 py-2 text-xs" placeholder="Search partner name or code..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input py-2 text-xs" value={filterCat} onChange={(e) => setFilterCat(e.target.value)}>
          <option value="">All Categories</option>
          {PARTNER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select className="input py-2 text-xs" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="PUBLISHED">Published</option>
          <option value="DRAFT">Draft</option>
          <option value="UNPUBLISHED">Unpublished</option>
          <option value="DISABLED">Disabled</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </div>

      {/* Partners Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr>
              <th className="p-3">Order</th>
              <th className="p-3">Logo &amp; Partner</th>
              <th className="p-3">Category</th>
              <th className="p-3">Status &amp; Visibility</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {!loading && partners.length === 0 && (
              <tr><td colSpan={5} className="p-8 text-center text-imperial-500">No partners added yet. Add your first approved partner above.</td></tr>
            )}
            {partners.map((p) => (
              <tr key={p.id} className="hover:bg-ivory-100/60">
                <td className="p-3 whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <span className="font-mono font-bold w-6 text-center">{p.displayOrder}</span>
                    <button type="button" onClick={() => act({ action: 'reorder', id: p.id, displayOrder: Math.max(0, p.displayOrder - 1) }, 'Order updated.')} className="p-1 rounded border hover:bg-ivory-200" title="Move Earlier"><ArrowUp className="h-3 w-3" /></button>
                    <button type="button" onClick={() => act({ action: 'reorder', id: p.id, displayOrder: p.displayOrder + 1 }, 'Order updated.')} className="p-1 rounded border hover:bg-ivory-200" title="Move Later"><ArrowDown className="h-3 w-3" /></button>
                  </div>
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-24 shrink-0 rounded-lg border border-ivory-300 bg-white flex items-center justify-center p-1">
                      <img src={p.logoUrl} alt={p.name} className="max-h-9 max-w-full object-contain" />
                    </div>
                    <div>
                      <div className="font-bold text-imperial-950 flex items-center gap-1.5">
                        <span>{p.name}</span>
                        {p.websiteUrl && <a href={p.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline"><ExternalLink className="h-3 w-3" /></a>}
                      </div>
                      <div className="font-mono text-[10px] text-imperial-500">{p.partnerCode} • v{p.logoVersion}</div>
                    </div>
                  </div>
                </td>
                <td className="p-3 text-[11px] font-medium text-imperial-700">{PARTNER_CATEGORY_MAP.get(p.category) || p.category}</td>
                <td className="p-3 space-y-1">
                  <div className="flex flex-wrap gap-1">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[p.status] || 'bg-slate-100'}`}>{p.status}</span>
                    {!p.enabled && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">DISABLED</span>}
                  </div>
                  <label className="flex items-center gap-1 text-[10px] text-imperial-600 cursor-pointer">
                    <input type="checkbox" checked={Boolean(p.showOnHomepage)} onChange={(e) => act({ action: 'toggle_homepage', id: p.id, showOnHomepage: e.target.checked }, 'Homepage visibility updated.')} /> Homepage Slider
                  </label>
                </td>
                <td className="p-3 text-right whitespace-nowrap space-x-1.5 font-bold text-[11px]">
                  <button type="button" onClick={() => setEditing({ ...p })} className="text-imperial-800 hover:underline"><Edit3 className="h-3.5 w-3.5 inline" /> Edit</button>
                  <label className="text-gold-700 hover:underline cursor-pointer">
                    Replace Logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataUri = await readLogoFile(f);
                          await act({ action: 'replace_logo', id: p.id, logoData: dataUri }, 'Logo replaced & live cache refreshed!');
                        } catch (ex) {
                          setErr(ex instanceof Error ? ex.message : 'Invalid file');
                        }
                      }}
                    />
                  </label>
                  {p.status !== 'PUBLISHED' ? (
                    <button type="button" onClick={() => act({ action: 'publish', id: p.id }, `"${p.name}" published live!`)} className="text-emerald-700 hover:underline">Publish</button>
                  ) : (
                    <button type="button" onClick={() => act({ action: 'unpublish', id: p.id }, `"${p.name}" unpublished.`, `Unpublish "${p.name}" from the public website?`)} className="text-amber-700 hover:underline">Unpublish</button>
                  )}
                  <button type="button" onClick={() => act({ action: p.enabled ? 'disable' : 'enable', id: p.id }, p.enabled ? 'Partner disabled (data preserved).' : 'Partner enabled.')} className="text-imperial-600 hover:underline">
                    <Power className="h-3 w-3 inline" /> {p.enabled ? 'Disable' : 'Enable'}
                  </button>
                  {p.status !== 'ARCHIVED' ? (
                    <button type="button" onClick={() => act({ action: 'archive', id: p.id }, 'Partner archived.', `Archive "${p.name}"?`)} className="text-stone-600 hover:underline"><Archive className="h-3 w-3 inline" /></button>
                  ) : (
                    <button type="button" onClick={() => act({ action: 'restore', id: p.id }, 'Restored as Draft.')} className="text-emerald-700 hover:underline"><RotateCcw className="h-3 w-3 inline" /></button>
                  )}
                  <button type="button" onClick={() => openHistory(p)} className="text-sky-700 hover:underline" title="Audit History"><History className="h-3 w-3 inline" /></button>
                  <button type="button" onClick={() => act({ action: 'delete', id: p.id }, `"${p.name}" moved to Recycle Bin.`, `Move "${p.name}" to Recycle Bin? You can restore it anytime.`)} className="text-rose-600 hover:underline"><Trash2 className="h-3.5 w-3.5 inline" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await act({ action: 'edit', id: editing.id, name: editing.name, category: editing.category, websiteUrl: editing.websiteUrl, description: editing.description, displayOrder: editing.displayOrder, showOnHomepage: editing.showOnHomepage }, 'Partner details updated!');
              setEditing(null);
            }}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Edit Partner</h3>
              <button type="button" onClick={() => setEditing(null)}><X className="h-4 w-4" /></button>
            </div>
            <div><label className="label">Organisation Name *</label><input required className="input text-xs" value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></div>
            <div>
              <label className="label">Category</label>
              <select className="input text-xs" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
                {PARTNER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
            <div><label className="label">Official Website URL</label><input type="url" className="input text-xs" value={editing.websiteUrl || ''} onChange={(e) => setEditing({ ...editing, websiteUrl: e.target.value })} /></div>
            <div><label className="label">Short Description</label><input className="input text-xs" maxLength={300} value={editing.description || ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
            <div><label className="label">Display Order</label><input type="number" min={0} className="input text-xs" value={editing.displayOrder ?? 0} onChange={(e) => setEditing({ ...editing, displayOrder: e.target.value })} /></div>
            <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={Boolean(editing.showOnHomepage)} onChange={(e) => setEditing({ ...editing, showOnHomepage: e.target.checked })} /> Show on Homepage Slider</label>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditing(null)} className="btn-outline text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-gold text-xs">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* History Modal */}
      {historyItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[80vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Audit History — {historyItem.name}</h3>
              <button type="button" onClick={() => setHistoryItem(null)}><X className="h-4 w-4" /></button>
            </div>
            {historyLogs.length === 0 ? (
              <div className="py-4 text-center text-imperial-500">No history logs yet.</div>
            ) : (
              <div className="divide-y divide-ivory-200">
                {historyLogs.map((lg: any) => (
                  <div key={lg.id} className="py-2 flex justify-between gap-2">
                    <div><b>{lg.action}</b><div className="text-[10px] text-imperial-500">By {lg.user?.name || lg.user?.email || 'Super Admin'}</div></div>
                    <div className="text-[10px] text-imperial-400">{new Date(lg.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
