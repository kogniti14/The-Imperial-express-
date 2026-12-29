'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive, CalendarClock, CheckCircle2, Copy, Edit3, ExternalLink, Eye,
  FileText, History, MoreVertical, Power, RefreshCw, RotateCcw, Search,
  ShieldAlert, Trash2, X,
} from 'lucide-react';

type ModuleKey =
  | 'announcements'
  | 'awards'
  | 'gallery'
  | 'faqs'
  | 'cms'
  | 'resources'
  | 'examinations'
  | 'knowledge'
  | 'questions'
  | 'notifications';

interface ModuleMeta {
  key: ModuleKey;
  label: string;
  entityType: string;
  isCritical: boolean;
  supportsDelete: boolean;
  supportsPublish: boolean;
  supportsDisable: boolean;
  supportsArchive: boolean;
  supportsDuplicate: boolean;
  supportsSchedule: boolean;
}

interface ControlRecord {
  id: string;
  module: ModuleKey;
  entityType: string;
  title: string;
  subtitle: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'UNPUBLISHED' | 'DISABLED' | 'ARCHIVED';
  published: boolean;
  enabled: boolean;
  archived: boolean;
  isCritical: boolean;
  isProtected?: boolean;
  previewPath?: string | null;
  scheduledFor?: string | null;
  updatedAt: string;
  raw: Record<string, any>;
}

const STATUS_STYLE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-100 text-emerald-800',
  SCHEDULED: 'bg-sky-100 text-sky-800',
  DRAFT: 'bg-slate-100 text-slate-700',
  UNPUBLISHED: 'bg-amber-100 text-amber-800',
  DISABLED: 'bg-rose-100 text-rose-800',
  ARCHIVED: 'bg-stone-200 text-stone-700',
};

function fmtDt(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const EDIT_FIELDS: Record<ModuleKey, { key: string; label: string; type?: 'textarea' | 'checkbox' | 'number' | 'date' | 'select'; options?: string[] }[]> = {
  announcements: [
    { key: 'title', label: 'Title' },
    { key: 'category', label: 'Category', type: 'select', options: ['EXAM', 'RESULT', 'AWARD', 'SCHEDULE', 'GENERAL'] },
    { key: 'summary', label: 'Short Summary' },
    { key: 'content', label: 'Full Content', type: 'textarea' },
    { key: 'imageUrl', label: 'Banner Image URL (Optional)' },
    { key: 'important', label: 'Mark Important', type: 'checkbox' },
    { key: 'pinned', label: 'Pin to Top', type: 'checkbox' },
  ],
  awards: [
    { key: 'title', label: 'Award Title' },
    { key: 'studentName', label: 'Student Name' },
    { key: 'schoolName', label: 'School Name' },
    { key: 'rank', label: 'Rank (e.g. National Rank 1)' },
    { key: 'classLevel', label: 'Class' },
    { key: 'examinationName', label: 'Examination Name' },
    { key: 'medal', label: 'Medal' },
    { key: 'achievementText', label: 'Achievement Text', type: 'textarea' },
    { key: 'featured', label: 'Featured on Hall of Fame', type: 'checkbox' },
  ],
  gallery: [
    { key: 'title', label: 'Title' },
    { key: 'category', label: 'Category', type: 'select', options: ['CEREMONY', 'EXAM', 'CAMPUS', 'WINNERS', 'EVENT'] },
    { key: 'imageUrl', label: 'Image URL' },
    { key: 'eventDate', label: 'Event Date Label' },
    { key: 'caption', label: 'Caption', type: 'textarea' },
    { key: 'sortOrder', label: 'Sort Order', type: 'number' },
  ],
  faqs: [
    { key: 'category', label: 'Category' },
    { key: 'question', label: 'Question' },
    { key: 'answer', label: 'Answer', type: 'textarea' },
    { key: 'sortOrder', label: 'Sort Order', type: 'number' },
  ],
  cms: [
    { key: 'title', label: 'Page Title' },
    { key: 'subtitle', label: 'Subtitle' },
    { key: 'content', label: 'Page Content', type: 'textarea' },
    { key: 'metaTitle', label: 'SEO Meta Title' },
    { key: 'metaDescription', label: 'SEO Meta Description', type: 'textarea' },
  ],
  resources: [
    { key: 'title', label: 'Document Title' },
    { key: 'category', label: 'Category' },
    { key: 'classLevel', label: 'Class' },
    { key: 'subject', label: 'Subject' },
    { key: 'accessLevel', label: 'Audience', type: 'select', options: ['PUBLIC', 'STUDENTS', 'SCHOOLS', 'BOTH', 'ADMIN_ONLY'] },
    { key: 'description', label: 'Description', type: 'textarea' },
  ],
  examinations: [
    { key: 'code', label: 'Exam Code (max 40 chars)' },
    { key: 'title', label: 'Examination Title (max 160 chars)' },
    { key: 'subject', label: 'Subject' },
    { key: 'fee', label: 'Fee (INR)', type: 'number' },
    { key: 'examMode', label: 'Exam Mode', type: 'select', options: ['HYBRID', 'ONLINE', 'OFFLINE'] },
    { key: 'durationMinutes', label: 'Duration (minutes)', type: 'number' },
    { key: 'totalMarks', label: 'Total Marks', type: 'number' },
    { key: 'registrationOpenAt', label: 'Registration Opens', type: 'date' },
    { key: 'registrationCloseAt', label: 'Registration Closes', type: 'date' },
    { key: 'examDate', label: 'Exam Date', type: 'date' },
    { key: 'examTimeSlot', label: 'Exam Time Slot' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'guidelinesText', label: 'Guidelines', type: 'textarea' },
  ],
  knowledge: [
    { key: 'category', label: 'Category' },
    { key: 'title', label: 'Article Title' },
    { key: 'language', label: 'Language', type: 'select', options: ['en', 'hi', 'hinglish'] },
    { key: 'keywords', label: 'Keywords (comma-separated)' },
    { key: 'content', label: 'Answer Content', type: 'textarea' },
  ],
  questions: [
    { key: 'subject', label: 'Subject' },
    { key: 'classLevel', label: 'Class' },
    { key: 'topic', label: 'Topic' },
    { key: 'difficulty', label: 'Difficulty', type: 'select', options: ['EASY', 'MEDIUM', 'HARD'] },
    { key: 'questionText', label: 'Question Text', type: 'textarea' },
    { key: 'marks', label: 'Marks', type: 'number' },
    { key: 'explanation', label: 'Explanation', type: 'textarea' },
  ],
  notifications: [
    { key: 'name', label: 'Template Name' },
    { key: 'subject', label: 'Email Subject' },
    { key: 'body', label: 'Message Body', type: 'textarea' },
  ],
};

export function AdminUniversalManager({
  initialModule = 'announcements',
  lockModule = false,
  notify,
  onChanged,
}: {
  initialModule?: ModuleKey;
  lockModule?: boolean;
  notify?: (m: string) => void;
  onChanged?: () => void;
}) {
  const [activeMod, setActiveMod] = useState<ModuleKey>(initialModule);
  const [modules, setModules] = useState<ModuleMeta[]>([]);
  const [meta, setMeta] = useState<ModuleMeta | null>(null);
  const [globalOverview, setGlobalOverview] = useState<any>(null);
  const [summary, setSummary] = useState({ total: 0, published: 0, draft: 0, scheduled: 0, unpublished: 0, disabled: 0, archived: 0 });
  const [items, setItems] = useState<ControlRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Modals
  const [viewItem, setViewItem] = useState<ControlRecord | null>(null);
  const [editItem, setEditItem] = useState<ControlRecord | null>(null);
  const [editData, setEditData] = useState<Record<string, any>>({});
  const [scheduleItem, setScheduleItem] = useState<ControlRecord | null>(null);
  const [scheduleAt, setScheduleAt] = useState('');
  const [historyItem, setHistoryItem] = useState<ControlRecord | null>(null);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);
  const [confirmState, setConfirmState] = useState<{
    action: string;
    ids: string[];
    title: string;
    warning: string;
    requireReason: boolean;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setActiveMod(initialModule);
    setPage(1);
    setSelectedIds([]);
  }, [initialModule]);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const sp = new URLSearchParams({ module: activeMod, page: String(page), limit: '25' });
      if (q.trim()) sp.set('q', q.trim());
      if (statusFilter) sp.set('status', statusFilter);
      const reqs: Promise<Response>[] = [fetch(`/api/admin/universal-control?${sp.toString()}`, { cache: 'no-store' })];
      if (!lockModule) reqs.push(fetch('/api/admin/universal-control?view=overview', { cache: 'no-store' }));
      const [r, ovRes] = await Promise.all(reqs);
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Could not load module records.');
        return;
      }
      setMeta(d.module || null);
      if (Array.isArray(d.modules)) setModules(d.modules);
      if (d.summary) setSummary(d.summary);
      setItems(Array.isArray(d.items) ? d.items : []);
      setPages(d.pagination?.pages || 1);
      if (ovRes?.ok) {
        const ovData = await ovRes.json();
        setGlobalOverview(ovData.overview || null);
      }
    } finally {
      setLoading(false);
    }
  }, [activeMod, page, q, statusFilter, lockModule]);

  useEffect(() => {
    load();
  }, [load]);

  function openConfirm(action: string, ids: string[], label?: string) {
    setOpenMenuId(null);
    setReason('');
    const warnings: Record<string, string> = {
      DELETE: meta?.isCritical
        ? 'Critical record protection: this item will be safely archived into Recycle Bin. Empty exams (0 registrations/results/certificates) can later be permanently deleted from Recycle Bin.'
        : 'This item will be removed from live view and moved to the Recycle Bin where it can be restored anytime.',
      DISABLE: 'Disabling temporarily pauses this item without deleting any underlying data or history.',
      UNPUBLISH: 'Unpublishing immediately hides this item from public users while keeping all content saved for republishing.',
      ARCHIVE: 'Archiving moves this item out of active listings. You can restore it anytime.',
      PUBLISH: 'Publishing makes this item immediately visible to its intended audience.',
      ENABLE: 'Re-enables this item without losing previous configuration.',
      RESTORE: 'Restores this item safely as a Draft so you can review before republishing.',
      DRAFT: 'Moves this item to Draft state (hidden from public view).',
      DUPLICATE: 'Creates a safe Draft copy with a unique ID without modifying the original item.',
    };
    setConfirmState({
      action,
      ids,
      title: ids.length > 1 ? `${action} ${ids.length} selected records?` : `${action}: ${label || 'Selected item'}`,
      warning: warnings[action] || 'Please confirm this management action.',
      requireReason: ['DELETE', 'DISABLE', 'UNPUBLISH', 'ARCHIVE'].includes(action),
    });
  }

  async function executeAction(action: string, ids: string[], actionReason?: string, extra?: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/universal-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: ids.length > 1 ? `BULK_${action}` : action,
          module: activeMod,
          ids,
          reason: actionReason?.trim() || undefined,
          ...extra,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Action failed.');
      } else {
        const failedCount = Array.isArray(d.failed) ? d.failed.length : 0;
        const text = `${action}: ${d.processed} succeeded${failedCount > 0 ? `, ${failedCount} failed` : ''}.${d.warning ? ` ${d.warning}` : ''}`;
        setMsg(text);
        notify?.(text);
        setSelectedIds([]);
        setConfirmState(null);
        setScheduleItem(null);
        await load();
        onChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/admin/universal-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: 'EDIT',
          module: activeMod,
          id: editItem.id,
          data: editData,
          reason: editData.__reason || 'Edited via Universal Control',
        }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not save changes.');
      else {
        const text = `Updated "${editItem.title}" without creating duplicates.`;
        setMsg(text);
        notify?.(text);
        setEditItem(null);
        await load();
        onChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function openHistory(rec: ControlRecord) {
    setOpenMenuId(null);
    setHistoryItem(rec);
    setHistoryLogs([]);
    const r = await fetch(`/api/admin/universal-control?view=history&module=${activeMod}&id=${encodeURIComponent(rec.id)}`);
    const d = await r.json();
    if (r.ok) setHistoryLogs(Array.isArray(d.history) ? d.history : []);
  }

  const editFields = EDIT_FIELDS[activeMod] || [];

  return (
    <div className="space-y-4">
      {/* Cross-Module Content & Record Lifecycle Overview */}
      {!lockModule && globalOverview && (
        <div className="card p-4 bg-gradient-to-r from-imperial-950 to-imperial-900 text-ivory-50 space-y-2.5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-gold-300">
            Content &amp; Record Lifecycle Overview (All 10 Modules)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-center">
            {[
              ['Total Items', globalOverview.total],
              ['Published', globalOverview.published],
              ['Draft', globalOverview.draft],
              ['Scheduled', globalOverview.scheduled],
              ['Unpublished', globalOverview.unpublished],
              ['Disabled', globalOverview.disabled],
              ['Archived', globalOverview.archived],
              ['Recycle Bin', globalOverview.recentlyDeleted],
            ].map(([lbl, val]) => (
              <div key={String(lbl)} className="rounded-lg bg-white/10 p-2">
                <div className="text-[9px] uppercase text-ivory-200/80 font-semibold">{lbl}</div>
                <div className="font-serif text-xl font-bold text-white">{val ?? 0}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!lockModule && modules.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {modules.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => {
                setActiveMod(m.key);
                setSelectedIds([]);
                setPage(1);
                setStatusFilter('');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                activeMod === m.key
                  ? 'bg-imperial-950 text-gold-300 border-imperial-950'
                  : 'bg-white text-imperial-700 border-ivory-300 hover:border-gold-400'
              }`}
            >
              {m.label}
              {m.isCritical && <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Critical</span>}
            </button>
          ))}
        </div>
      )}

      {/* Module Status Strip */}
      <div className="grid grid-cols-3 sm:grid-cols-7 gap-2 text-center">
        {[
          ['Total', summary.total, ''],
          ['Published', summary.published, 'PUBLISHED'],
          ['Draft', summary.draft, 'DRAFT'],
          ['Scheduled', summary.scheduled, 'SCHEDULED'],
          ['Unpublished', summary.unpublished, 'UNPUBLISHED'],
          ['Disabled', summary.disabled, 'DISABLED'],
          ['Archived', summary.archived, 'ARCHIVED'],
        ].map(([label, val, filt]) => (
          <button
            key={String(label)}
            type="button"
            onClick={() => { setStatusFilter(String(filt)); setPage(1); }}
            className={`rounded-xl border p-2 transition ${
              statusFilter === filt ? 'border-imperial-950 bg-imperial-950 text-gold-300' : 'border-ivory-300 bg-white text-imperial-900 hover:border-gold-400'
            }`}
          >
            <div className={`text-[9px] font-bold uppercase ${statusFilter === filt ? 'text-gold-200' : 'text-imperial-500'}`}>{label}</div>
            <div className="text-lg font-bold">{val}</div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-3" />
          <input
            className="input pl-8 text-xs py-2"
            placeholder={`Search ${meta?.label || 'records'} by title or ID...`}
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
          />
        </div>
        <select className="input text-xs py-2 w-auto" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          <option value="PUBLISHED">Published</option>
          <option value="DRAFT">Draft</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="UNPUBLISHED">Unpublished</option>
          <option value="DISABLED">Disabled</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <button type="button" onClick={load} className="btn-secondary text-xs py-2 px-3 inline-flex items-center gap-1">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {msg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="p-3 rounded-xl bg-imperial-950 text-white flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-gold-300 mr-1">{selectedIds.length} selected:</span>
          {meta?.supportsPublish && (
            <>
              <button type="button" onClick={() => openConfirm('PUBLISH', selectedIds)} className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 font-semibold">Publish</button>
              <button type="button" onClick={() => openConfirm('UNPUBLISH', selectedIds)} className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 font-semibold">Unpublish</button>
            </>
          )}
          {meta?.supportsDisable && (
            <>
              <button type="button" onClick={() => openConfirm('ENABLE', selectedIds)} className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 font-semibold">Enable</button>
              <button type="button" onClick={() => openConfirm('DISABLE', selectedIds)} className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 font-semibold">Disable</button>
            </>
          )}
          {meta?.supportsArchive && (
            <>
              <button type="button" onClick={() => openConfirm('ARCHIVE', selectedIds)} className="px-2.5 py-1 rounded bg-stone-600 hover:bg-stone-500 font-semibold">Archive</button>
              <button type="button" onClick={() => openConfirm('RESTORE', selectedIds)} className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-600 font-semibold">Restore</button>
            </>
          )}
          {meta?.supportsDelete && (
            <button type="button" onClick={() => openConfirm('DELETE', selectedIds)} className="px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-600 font-semibold">Delete</button>
          )}
          <button type="button" onClick={() => setSelectedIds([])} className="ml-auto text-[11px] text-ivory-300 hover:underline">Clear</button>
        </div>
      )}

      {/* Records Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr>
              <th className="p-3 w-8">
                <input type="checkbox" checked={items.length > 0 && selectedIds.length === items.length} onChange={(e) => setSelectedIds(e.target.checked ? items.map((x) => x.id) : [])} />
              </th>
              <th className="p-3">Title &amp; Record ID</th>
              <th className="p-3">Status</th>
              <th className="p-3">Last Updated (IST)</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {!loading && items.length === 0 && (
              <tr><td colSpan={5} className="p-8 text-center text-imperial-500">No records match the current filter in {meta?.label || activeMod}.</td></tr>
            )}
            {loading && <tr><td colSpan={5} className="p-8 text-center text-imperial-500">Loading records…</td></tr>}
            {!loading && items.map((rec) => (
              <tr key={rec.id} className="hover:bg-ivory-100/60">
                <td className="p-3">
                  <input type="checkbox" checked={selectedIds.includes(rec.id)} onChange={(e) => setSelectedIds((prev) => (e.target.checked ? [...prev, rec.id] : prev.filter((x) => x !== rec.id)))} />
                </td>
                <td className="p-3">
                  <div className="font-bold text-imperial-950 flex items-center gap-1.5">
                    <span>{rec.title}</span>
                    {rec.isProtected && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] uppercase">Protected</span>}
                  </div>
                  <div className="text-[11px] text-imperial-500">{rec.subtitle} • <span className="font-mono text-[10px]">{rec.id.slice(0, 10)}</span></div>
                  {rec.scheduledFor && <div className="text-[10px] text-sky-700 font-semibold mt-0.5">Scheduled: {fmtDt(rec.scheduledFor)} IST</div>}
                </td>
                <td className="p-3">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLE[rec.status] || 'bg-slate-100'}`}>{rec.status}</span>
                </td>
                <td className="p-3 text-[11px] text-imperial-500 whitespace-nowrap">{fmtDt(rec.updatedAt)}</td>
                <td className="p-3 text-right relative whitespace-nowrap">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => { setEditItem(rec); setEditData({ ...rec.raw, __reason: '' }); }} className="px-2 py-1 rounded border border-ivory-300 hover:border-imperial-400 text-[10px] font-semibold inline-flex items-center gap-1">
                      <Edit3 className="h-3 w-3" /> Edit
                    </button>
                    {meta?.supportsPublish && !rec.archived && (
                      rec.published ? (
                        <button type="button" onClick={() => openConfirm('UNPUBLISH', [rec.id], rec.title)} className="px-2 py-1 rounded bg-amber-600 text-white text-[10px] font-semibold">Unpublish</button>
                      ) : (
                        <button type="button" onClick={() => openConfirm('PUBLISH', [rec.id], rec.title)} className="px-2 py-1 rounded bg-emerald-700 text-white text-[10px] font-semibold">Publish</button>
                      )
                    )}
                    <button type="button" onClick={() => setOpenMenuId(openMenuId === rec.id ? null : rec.id)} className="p-1.5 rounded border border-ivory-300 hover:bg-ivory-200" aria-label="More actions">
                      <MoreVertical className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {openMenuId === rec.id && (
                    <div className="absolute right-3 mt-1 z-30 w-48 rounded-xl bg-white border border-ivory-300 shadow-xl py-1 text-left text-[11px]">
                      <button type="button" onClick={() => { setOpenMenuId(null); setViewItem(rec); }} className="w-full px-3 py-1.5 hover:bg-ivory-100 flex items-center gap-2">
                        <Eye className="h-3.5 w-3.5" /> View Details
                      </button>
                      {rec.previewPath && (
                        <a href={rec.previewPath} target="_blank" rel="noreferrer" onClick={() => setOpenMenuId(null)} className="w-full px-3 py-1.5 hover:bg-ivory-100 flex items-center gap-2 text-sky-800">
                          <ExternalLink className="h-3.5 w-3.5" /> Open Live Preview
                        </a>
                      )}
                      <button type="button" onClick={() => openHistory(rec)} className="w-full px-3 py-1.5 hover:bg-ivory-100 flex items-center gap-2">
                        <History className="h-3.5 w-3.5" /> Edit History
                      </button>
                      {meta?.supportsDuplicate && (
                        <button type="button" onClick={() => openConfirm('DUPLICATE', [rec.id], rec.title)} className="w-full px-3 py-1.5 hover:bg-ivory-100 flex items-center gap-2">
                          <Copy className="h-3.5 w-3.5" /> Duplicate as Draft
                        </button>
                      )}
                      {meta?.supportsSchedule && (
                        <button type="button" onClick={() => { setOpenMenuId(null); setScheduleItem(rec); setScheduleAt(''); }} className="w-full px-3 py-1.5 hover:bg-sky-50 text-sky-800 flex items-center gap-2">
                          <CalendarClock className="h-3.5 w-3.5" /> Schedule Publish (IST)
                        </button>
                      )}
                      {meta?.supportsPublish && rec.published && (
                        <button type="button" onClick={() => openConfirm('DRAFT', [rec.id], rec.title)} className="w-full px-3 py-1.5 hover:bg-ivory-100 flex items-center gap-2">
                          <FileText className="h-3.5 w-3.5" /> Save as Draft
                        </button>
                      )}
                      {meta?.supportsDisable && (
                        <button type="button" onClick={() => openConfirm(rec.enabled ? 'DISABLE' : 'ENABLE', [rec.id], rec.title)} className="w-full px-3 py-1.5 hover:bg-ivory-100 flex items-center gap-2">
                          <Power className="h-3.5 w-3.5" /> {rec.enabled ? 'Disable' : 'Enable'}
                        </button>
                      )}
                      {meta?.supportsArchive && (
                        rec.archived ? (
                          <button type="button" onClick={() => openConfirm('RESTORE', [rec.id], rec.title)} className="w-full px-3 py-1.5 hover:bg-emerald-50 text-emerald-700 flex items-center gap-2">
                            <RotateCcw className="h-3.5 w-3.5" /> Restore
                          </button>
                        ) : (
                          <button type="button" onClick={() => openConfirm('ARCHIVE', [rec.id], rec.title)} className="w-full px-3 py-1.5 hover:bg-stone-100 flex items-center gap-2">
                            <Archive className="h-3.5 w-3.5" /> Archive
                          </button>
                        )
                      )}
                      {meta?.supportsDelete && !rec.isProtected && (
                        <button type="button" onClick={() => openConfirm('DELETE', [rec.id], rec.title)} className="w-full px-3 py-1.5 hover:bg-rose-50 text-rose-700 flex items-center gap-2 border-t border-ivory-200 mt-1 pt-1.5">
                          <Trash2 className="h-3.5 w-3.5" /> Delete (Recycle Bin)
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-between text-xs text-imperial-600">
          <span>Page {page} of {pages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-secondary py-1 px-3 text-xs disabled:opacity-40">← Prev</button>
            <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="btn-secondary py-1 px-3 text-xs disabled:opacity-40">Next →</button>
          </div>
        </div>
      )}

      {/* VIEW MODAL */}
      {viewItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-start border-b pb-2">
              <div>
                <div className="text-[10px] font-bold uppercase text-gold-700">{viewItem.entityType} &bull; {viewItem.status}</div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">{viewItem.title}</h3>
              </div>
              <button type="button" onClick={() => setViewItem(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2">
              {Object.entries(viewItem.raw)
                .filter(([k, v]) => k !== 'fileData' && typeof v !== 'object')
                .map(([k, v]) => (
                  <div key={k} className="grid grid-cols-3 gap-2 py-1 border-b border-ivory-100">
                    <span className="font-semibold text-imperial-600 capitalize">{k}</span>
                    <span className="col-span-2 text-imperial-950 break-words whitespace-pre-wrap">{String(v ?? '—')}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* EDIT MODAL */}
      {editItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Edit {editItem.entityType}</h3>
              <button type="button" onClick={() => setEditItem(null)}><X className="h-5 w-5" /></button>
            </div>
            {editFields.map((f) => (
              <div key={f.key}>
                {f.type === 'checkbox' ? (
                  <label className="flex items-center gap-2 font-semibold text-imperial-800">
                    <input type="checkbox" checked={Boolean(editData[f.key])} onChange={(e) => setEditData({ ...editData, [f.key]: e.target.checked })} />
                    {f.label}
                  </label>
                ) : (
                  <>
                    <label className="label">{f.label}</label>
                    {f.type === 'textarea' ? (
                      <textarea rows={4} className="input" value={String(editData[f.key] ?? '')} onChange={(e) => setEditData({ ...editData, [f.key]: e.target.value })} />
                    ) : f.type === 'select' ? (
                      <select className="input" value={String(editData[f.key] ?? '')} onChange={(e) => setEditData({ ...editData, [f.key]: e.target.value })}>
                        {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input type={f.type || 'text'} className="input" value={String(editData[f.key] ?? '')} onChange={(e) => setEditData({ ...editData, [f.key]: e.target.value })} />
                    )}
                  </>
                )}
              </div>
            ))}
            <div>
              <label className="label">Reason for Edit (Audit Log)</label>
              <input className="input" value={String(editData.__reason ?? '')} onChange={(e) => setEditData({ ...editData, __reason: e.target.value })} placeholder="Optional note for history" />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditItem(null)} className="btn-secondary text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary text-xs">{busy ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      {/* SCHEDULE MODAL (IST) */}
      {scheduleItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Schedule Publication (IST)</h3>
              <button type="button" onClick={() => setScheduleItem(null)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-imperial-600">
              <b>{scheduleItem.title}</b> will be saved as Draft and automatically published by the backend scheduler at the selected <b>Asia/Kolkata (IST)</b> date &amp; time.
            </p>
            <div>
              <label className="label">Publication Date &amp; Time (IST) *</label>
              <input type="datetime-local" className="input" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setScheduleItem(null)} className="btn-secondary text-xs">Cancel</button>
              <button
                type="button"
                disabled={busy || !scheduleAt}
                onClick={() => executeAction('SCHEDULE', [scheduleItem.id], 'Scheduled publication', { publicationAt: scheduleAt })}
                className="btn-primary text-xs"
              >
                {busy ? 'Scheduling…' : 'Confirm Schedule'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION DIALOG */}
      {confirmState && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">{confirmState.title}</h3>
              <button type="button" onClick={() => setConfirmState(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className={`p-3 rounded-xl border ${confirmState.action === 'DELETE' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
              {confirmState.warning}
            </div>
            <div>
              <label className="label">Reason {confirmState.requireReason ? '(recommended for audit history)' : '(optional)'}</label>
              <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Updating session content / temporary pause" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmState(null)} className="btn-secondary text-xs">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => executeAction(confirmState.action, confirmState.ids, reason)}
                className={`px-4 py-2 rounded-lg text-xs font-bold text-white ${confirmState.action === 'DELETE' ? 'bg-rose-700 hover:bg-rose-600' : 'bg-imperial-950 hover:bg-imperial-800'}`}
              >
                {busy ? 'Processing…' : `Confirm ${confirmState.action}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AUDIT HISTORY MODAL */}
      {historyItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Audit History — {historyItem.title}</h3>
              <button type="button" onClick={() => setHistoryItem(null)}><X className="h-5 w-5" /></button>
            </div>
            {historyLogs.length === 0 ? (
              <div className="py-6 text-center text-imperial-500">No logged changes recorded for this item yet.</div>
            ) : (
              <div className="divide-y divide-ivory-200">
                {historyLogs.map((lg: any) => (
                  <div key={lg.id} className="py-2.5 flex justify-between gap-3">
                    <div>
                      <div className="font-bold text-imperial-950">{lg.action}</div>
                      <div className="text-[11px] text-imperial-600">
                        By {lg.user?.name || lg.user?.email || 'Super Admin'} {lg.details ? `• ${lg.details}` : ''}
                      </div>
                    </div>
                    <div className="text-[10px] text-imperial-400 whitespace-nowrap">{fmtDt(lg.createdAt)}</div>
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
