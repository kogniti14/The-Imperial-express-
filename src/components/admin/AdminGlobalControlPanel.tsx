'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive, CalendarClock, CheckCircle2, Clock, Eye, History, Layers,
  Plus, Power, RefreshCw, RotateCcw, Search, ShieldCheck, Trash2, X,
} from 'lucide-react';
import { GLOBAL_CATEGORIES, TARGET_AUDIENCES, type GlobalCategoryMeta } from '@/lib/global-control-constants';
import { AdminUniversalManager } from '@/components/admin/AdminUniversalManager';

const STATUS_BADGE: Record<string, string> = {
  PUBLISHED: 'bg-emerald-100 text-emerald-800',
  SCHEDULED: 'bg-sky-100 text-sky-800',
  DRAFT: 'bg-slate-100 text-slate-700',
  UNPUBLISHED: 'bg-amber-100 text-amber-800',
  DISABLED: 'bg-rose-100 text-rose-800',
  ARCHIVED: 'bg-stone-200 text-stone-700',
  DELETED: 'bg-rose-200 text-rose-900',
  REGISTRATION_OPEN: 'bg-emerald-100 text-emerald-800',
  LATE_OPEN: 'bg-amber-100 text-amber-800',
  REGISTRATION_NOT_OPEN: 'bg-sky-100 text-sky-800',
  REGISTRATION_CLOSED: 'bg-rose-100 text-rose-800',
  OPEN: 'bg-emerald-100 text-emerald-800',
  NOT_OPEN: 'bg-sky-100 text-sky-800',
  CLOSED: 'bg-rose-100 text-rose-800',
};

function fmtIst(d?: string | null) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
}

const EMPTY_WIZARD = {
  title: '',
  description: '',
  referenceCode: '',
  academicSession: '2026-27',
  subCategory: '',
  subject: 'Scholastic Aptitude',
  classLevel: 'All Classes',
  applicableClasses: ['4', '5', '6', '7', '8', '9'],
  fee: '600',
  totalMarks: '100',
  totalQuestions: '50',
  durationMinutes: '60',
  examMode: 'HYBRID',
  instructions: '',
  targetAudience: 'PUBLIC',
  startDate: '',
  endDate: '',
  registrationOpenAt: '',
  registrationCloseAt: '',
  allowLateRegistration: false,
  lateRegistrationCloseAt: '',
  publicationAt: '',
  unpublishAt: '',
  activityStartTime: '10:00 AM',
  activityEndTime: '11:00 AM',
  reportingTime: '09:30 AM',
  admitCardGenDate: '',
  admitCardReleaseDate: '',
  resultPublishDate: '',
  reportCardAvailDate: '',
  venueOrLink: '',
  attachmentUrl: '',
  attachmentName: '',
  remindersEnabled: false,
  publishMode: 'DRAFT' as 'DRAFT' | 'PUBLISH' | 'SCHEDULE',
};

const FULL_TOOL_TAB_BY_CATEGORY: Record<string, { tab: string; label: string }> = {
  EXAMINATION: { tab: 'examinations', label: 'Open Exam Manager' },
  ANNOUNCEMENT: { tab: 'announcements', label: 'Manage All Announcements' },
  STUDY_MATERIAL: { tab: 'resources', label: 'Upload PDF Files' },
  SYLLABUS: { tab: 'resources', label: 'Upload PDF Files' },
  QUESTION_PAPER: { tab: 'resources', label: 'Upload PDF Files' },
  EMAIL_CAMPAIGN: { tab: 'email-campaigns', label: 'Open Email Composer' },
  CMS_PAGE: { tab: 'cms', label: 'Manage All CMS Pages' },
};

export function AdminGlobalControlPanel({
  notify,
  onOpenTab,
}: {
  notify?: (m: string) => void;
  onOpenTab?: (tab: string) => void;
}) {
  const [subTab, setSubTab] = useState<'create' | 'dashboard' | 'universal' | 'schedules' | 'recycle'>('create');
  const [kpis, setKpis] = useState<any>({});
  const [activities, setActivities] = useState<any[]>([]);
  const [examSchedules, setExamSchedules] = useState<any[]>([]);
  const [recycleItems, setRecycleItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [q, setQ] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterReg, setFilterReg] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Wizard state
  const [wizardCat, setWizardCat] = useState<GlobalCategoryMeta | null>(null);
  const [wizardStep, setWizardStep] = useState(1);
  const [form, setForm] = useState({ ...EMPTY_WIZARD });
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Modals
  const [extendTarget, setExtendTarget] = useState<any>(null);
  const [extendForm, setExtendForm] = useState({ registrationOpenAt: '', registrationCloseAt: '', lateRegistrationCloseAt: '', allowLateRegistration: false, startDate: '', reason: '' });
  const [historyModal, setHistoryModal] = useState<any>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q) sp.set('q', q);
      if (filterCat) sp.set('category', filterCat);
      if (filterStatus) sp.set('status', filterStatus);
      if (filterReg) sp.set('regStatus', filterReg);
      const [mainRes, binRes] = await Promise.all([
        fetch(`/api/admin/global-control?${sp.toString()}`),
        fetch('/api/admin/global-control?view=recycle-bin'),
      ]);
      const main = await mainRes.json();
      const bin = await binRes.json();
      if (mainRes.ok) {
        setKpis(main.kpis || {});
        setActivities(Array.isArray(main.activities) ? main.activities : []);
        setExamSchedules(Array.isArray(main.examSchedules) ? main.examSchedules : []);
      }
      if (binRes.ok) {
        setRecycleItems(Array.isArray(bin.items) ? bin.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, filterCat, filterStatus, filterReg]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function openWizard(cat: GlobalCategoryMeta) {
    setWizardCat(cat);
    setWizardStep(1);
    setForm({ ...EMPTY_WIZARD, targetAudience: cat.key === 'SCHOOL_REG_CAMPAIGN' ? 'ALL_SCHOOLS' : cat.key === 'STUDENT_REG_CAMPAIGN' ? 'ALL_STUDENTS' : 'PUBLIC' });
    setErr(null);
    setMsg(null);
  }

  async function submitWizard() {
    if (!wizardCat) return;
    if (form.title.trim().length < 3) {
      setErr('Please enter a descriptive Title (minimum 3 characters).');
      setWizardStep(1);
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      const res = await fetch('/api/admin/global-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'CREATE_WIZARD', category: wizardCat.key, ...form }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'Could not create activity.');
      } else {
        const text = `${wizardCat.label} created (${d.activity.refCode}) — Status: ${d.activity.status}`;
        setMsg(text);
        notify?.(text);
        setWizardCat(null);
        setSubTab('dashboard');
        loadAll();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function runAction(op: 'ACTION' | 'BULK_ACTION', action: string, ids: string[], reason?: string) {
    if (ids.length === 0) return;
    if ((action === 'DELETE' || op === 'BULK_ACTION') && !window.confirm(`Confirm ${action} on ${ids.length} item(s)?`)) {
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      const res = await fetch('/api/admin/global-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(op === 'BULK_ACTION' ? { op, action, ids, reason } : { op, action, id: ids[0], reason }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || 'Action failed.');
      else {
        const text = `${action} applied to ${d.processed ?? ids.length} item(s).`;
        setMsg(text);
        notify?.(text);
        setSelectedIds([]);
        loadAll();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function openHistory(activityId: string) {
    const r = await fetch(`/api/admin/global-control?activityId=${encodeURIComponent(activityId)}`);
    const d = await r.json();
    if (r.ok) setHistoryModal(d.activity);
  }

  async function submitExtendDates(e: React.FormEvent) {
    e.preventDefault();
    if (!extendTarget) return;
    setSubmitting(true);
    setErr(null);
    try {
      const r = await fetch('/api/admin/global-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'EXTEND_DATES', id: extendTarget.id, ...extendForm }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Failed to update dates.');
      else {
        setMsg(`Dates updated & logged for ${extendTarget.title}.`);
        setExtendTarget(null);
        loadAll();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function restoreBin(binId: string) {
    const r = await fetch('/api/admin/global-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'RECYCLE_RESTORE', binId }),
    });
    const d = await r.json();
    if (r.ok) { setMsg('Item restored as Draft.'); loadAll(); } else setErr(d.error || 'Restore failed.');
  }

  async function permDeleteBin(binId: string) {
    const phrase = window.prompt('Type PERMANENT_DELETE to confirm irreversible deletion:');
    if (phrase !== 'PERMANENT_DELETE') return;
    const r = await fetch('/api/admin/global-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'RECYCLE_PERMANENT_DELETE', binId, confirmation: phrase }),
    });
    const d = await r.json();
    if (r.ok) { setMsg('Item permanently deleted.'); loadAll(); } else setErr(d.error || 'Cannot delete critical item.');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <Layers className="h-6 w-6 text-gold-600" /> GLOBAL CREATE &amp; MANAGE
          </h2>
          <p className="text-sm text-imperial-600">
            Centralised creation wizard, universal IST date &amp; registration scheduling, lifecycle controls (Draft / Publish / Unpublish / Disable / Archive / Delete) &amp; Recycle Bin.
          </p>
        </div>
        <button onClick={loadAll} className="btn-secondary text-xs inline-flex items-center gap-1.5 self-start">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> {err}</div>}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-center">
        {[
          ['Total Created', kpis.totalActivities ?? 0, 'text-imperial-950'],
          ['Drafts', kpis.draftActivities ?? 0, 'text-slate-700'],
          ['Scheduled', kpis.scheduledActivities ?? 0, 'text-sky-700'],
          ['Active / Live', kpis.activeActivities ?? 0, 'text-emerald-700'],
          ['Reg Open', kpis.regOpen ?? 0, 'text-emerald-800'],
          ['Recycle Bin', kpis.recycleBinCount ?? 0, 'text-rose-700'],
        ].map(([label, val, cls]) => (
          <div key={String(label)} className="card p-3">
            <div className="text-[10px] uppercase font-bold text-imperial-500">{label}</div>
            <div className={`text-2xl font-bold mt-0.5 ${cls}`}>{val}</div>
          </div>
        ))}
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-ivory-300 pb-2">
        {[
          ['create', '1. Create Center (17 Categories)', Plus],
          ['dashboard', `2. Global Activities (${kpis.totalActivities ?? 0})`, Layers],
          ['universal', '3. All Modules & Content Control', ShieldCheck],
          ['schedules', `4. Exam & Reg Schedules (${examSchedules.length})`, CalendarClock],
          ['recycle', `5. Recycle Bin (${recycleItems.length})`, Trash2],
        ].map(([key, label, Icon]: any) => (
          <button
            key={key}
            onClick={() => setSubTab(key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              subTab === key ? 'bg-imperial-950 text-gold-300' : 'text-imperial-700 hover:bg-ivory-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* 1. CREATE CENTER (17 CATEGORIES) */}
      {subTab === 'create' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {GLOBAL_CATEGORIES.map((cat, idx) => (
            <div key={cat.key} className="card p-5 flex flex-col justify-between gap-4 border-ivory-300 hover:border-gold-400 transition">
              <div>
                <div className="flex items-center justify-between text-[10px] uppercase font-bold text-gold-700 mb-1">
                  <span>#{idx + 1} &bull; {cat.moduleName}</span>
                  {cat.criticalEntity && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Critical</span>}
                </div>
                <h3 className="font-serif text-lg font-bold text-imperial-950">{cat.label}</h3>
                <p className="text-xs text-imperial-600 mt-1 leading-relaxed">{cat.description}</p>
              </div>
              <div className="space-y-1.5">
                <button onClick={() => openWizard(cat)} className="btn-primary w-full text-xs inline-flex items-center justify-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" /> {cat.label}
                </button>
                {onOpenTab && FULL_TOOL_TAB_BY_CATEGORY[cat.key] && (
                  <button
                    type="button"
                    onClick={() => onOpenTab(FULL_TOOL_TAB_BY_CATEGORY[cat.key].tab)}
                    className="w-full text-[11px] font-semibold text-imperial-600 hover:text-gold-700 hover:underline py-0.5"
                  >
                    {FULL_TOOL_TAB_BY_CATEGORY[cat.key].label} →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 2. GLOBAL ACTIVITIES DASHBOARD */}
      {subTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-2.5" />
              <input className="input pl-9 text-xs" placeholder="Search title, Ref ID, category..." value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="input text-xs" value={filterCat} onChange={(e) => setFilterCat(e.target.value)}>
              <option value="">All Categories</option>
              {GLOBAL_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <select className="input text-xs" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">All Statuses</option>
              {['DRAFT', 'SCHEDULED', 'PUBLISHED', 'UNPUBLISHED', 'DISABLED', 'ARCHIVED'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select className="input text-xs" value={filterReg} onChange={(e) => setFilterReg(e.target.value)}>
              <option value="">All Reg Windows</option>
              <option value="OPEN">Registration Open</option>
              <option value="LATE_OPEN">Late Reg Open</option>
              <option value="NOT_OPEN">Not Open Yet</option>
              <option value="CLOSED">Registration Closed</option>
            </select>
          </div>

          {selectedIds.length > 0 && (
            <div className="p-3 rounded-xl bg-imperial-950 text-white flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-gold-300 mr-2">{selectedIds.length} selected:</span>
              {['PUBLISH', 'UNPUBLISH', 'ENABLE', 'DISABLE', 'ARCHIVE', 'RESTORE', 'DELETE'].map((act) => (
                <button key={act} onClick={() => runAction('BULK_ACTION', act, selectedIds)} className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 font-semibold">
                  {act}
                </button>
              ))}
            </div>
          )}

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-white uppercase">
                <tr>
                  <th className="p-3 w-8"><input type="checkbox" checked={activities.length > 0 && selectedIds.length === activities.length} onChange={(e) => setSelectedIds(e.target.checked ? activities.map((a) => a.id) : [])} /></th>
                  <th className="p-3">Title / Ref</th>
                  <th className="p-3">Module / Status</th>
                  <th className="p-3">Registration Window (IST)</th>
                  <th className="p-3">Publish / Activity</th>
                  <th className="p-3 text-right">Universal Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activities.length === 0 && (
                  <tr><td colSpan={6} className="p-6 text-center text-imperial-500">No managed activities yet. Open &quot;1. Create Center&quot; to create your first scheduled activity.</td></tr>
                )}
                {activities.map((act) => (
                  <tr key={act.id} className="hover:bg-ivory-100/60">
                    <td className="p-3"><input type="checkbox" checked={selectedIds.includes(act.id)} onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, act.id] : prev.filter((x) => x !== act.id))} /></td>
                    <td className="p-3">
                      <div className="font-bold text-imperial-950">{act.title}</div>
                      <div className="text-[10px] font-mono text-imperial-500">{act.refCode} &bull; {act.academicSession}</div>
                    </td>
                    <td className="p-3">
                      <div className="text-[10px] font-semibold text-imperial-600">{act.moduleName}</div>
                      <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[act.status] || 'bg-slate-100'}`}>{act.status}</span>
                    </td>
                    <td className="p-3 text-[11px]">
                      {act.registrationState !== 'N/A' ? (
                        <>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[act.registrationState] || ''}`}>{act.registrationState}</span>
                          <div className="text-imperial-600 mt-0.5">{fmtIst(act.registrationOpenAt)} → {fmtIst(act.registrationCloseAt)}</div>
                        </>
                      ) : '—'}
                    </td>
                    <td className="p-3 text-[11px]">
                      <div>Pub: {fmtIst(act.publicationAt || act.publishedAt)}</div>
                      {act.startDate && <div className="text-imperial-500">Start: {fmtIst(act.startDate)}</div>}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1">
                      {!act.published && act.status !== 'ARCHIVED' && (
                        <button onClick={() => runAction('ACTION', 'PUBLISH', [act.id])} className="px-2 py-1 rounded bg-emerald-700 text-white text-[10px] font-semibold">Publish</button>
                      )}
                      {act.published && (
                        <button onClick={() => runAction('ACTION', 'UNPUBLISH', [act.id])} className="px-2 py-1 rounded bg-amber-600 text-white text-[10px] font-semibold">Unpublish</button>
                      )}
                      <button
                        onClick={() => runAction('ACTION', act.enabled ? 'DISABLE' : 'ENABLE', [act.id])}
                        className="px-2 py-1 rounded border border-imperial-300 text-[10px] inline-flex items-center gap-0.5"
                        title={act.enabled ? 'Disable (keeps data intact)' : 'Enable'}
                      >
                        <Power className="h-3 w-3" /> {act.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        onClick={() => {
                          setExtendTarget(act);
                          setExtendForm({
                            registrationOpenAt: act.registrationOpenAt ? new Date(act.registrationOpenAt).toISOString().slice(0, 16) : '',
                            registrationCloseAt: act.registrationCloseAt ? new Date(act.registrationCloseAt).toISOString().slice(0, 16) : '',
                            lateRegistrationCloseAt: act.lateRegistrationCloseAt ? new Date(act.lateRegistrationCloseAt).toISOString().slice(0, 16) : '',
                            allowLateRegistration: Boolean(act.allowLateRegistration),
                            startDate: act.startDate ? new Date(act.startDate).toISOString().slice(0, 16) : '',
                            reason: '',
                          });
                        }}
                        className="px-2 py-1 rounded border border-sky-300 text-sky-800 text-[10px]"
                      >
                        Dates
                      </button>
                      <button onClick={() => openHistory(act.id)} className="px-2 py-1 rounded border text-[10px]" title="Audit History"><History className="h-3 w-3 inline" /></button>
                      {act.status !== 'ARCHIVED' ? (
                        <button onClick={() => runAction('ACTION', 'ARCHIVE', [act.id])} className="px-2 py-1 rounded border text-[10px]" title="Archive"><Archive className="h-3 w-3 inline" /></button>
                      ) : (
                        <button onClick={() => runAction('ACTION', 'RESTORE', [act.id])} className="px-2 py-1 rounded border border-emerald-400 text-emerald-700 text-[10px]" title="Restore"><RotateCcw className="h-3 w-3 inline" /></button>
                      )}
                      <button onClick={() => runAction('ACTION', 'DELETE', [act.id])} className="px-2 py-1 rounded border border-rose-300 text-rose-700 text-[10px]" title="Move to Recycle Bin"><Trash2 className="h-3 w-3 inline" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. UNIVERSAL CONTENT & MODULES CONTROL */}
      {subTab === 'universal' && (
        <div className="space-y-3">
          <div className="rounded-xl bg-ivory-100 border border-ivory-300 px-4 py-2.5 text-xs text-imperial-700">
            <strong>Strict Lifecycle Separation:</strong> <b>Disable</b> pauses an item without deleting data. <b>Unpublish</b> hides content from public users. <b>Archive</b> moves old items out of active lists. <b>Delete</b> moves eligible items to the Recycle Bin with full snapshot recovery.
          </div>
          <AdminUniversalManager notify={notify} onChanged={loadAll} />
        </div>
      )}

      {/* 4. LIVE EXAM & REGISTRATION SCHEDULES */}
      {subTab === 'schedules' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-white uppercase">
              <tr>
                <th className="p-3">Exam Code / Name</th>
                <th className="p-3">Session</th>
                <th className="p-3">Reg Opens (IST)</th>
                <th className="p-3">Reg Closes (IST)</th>
                <th className="p-3">Exam Date</th>
                <th className="p-3">Live Window Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {examSchedules.length === 0 && (
                <tr><td colSpan={6} className="p-6 text-center text-imperial-500">No examinations created yet. Use &quot;Create New Examination&quot; in Create Center!</td></tr>
              )}
              {examSchedules.map((ex) => (
                <tr key={ex.id}>
                  <td className="p-3"><div className="font-bold">{ex.title}</div><div className="font-mono text-[10px] text-imperial-500">{ex.code}</div></td>
                  <td className="p-3">{ex.academicSession}</td>
                  <td className="p-3">{fmtIst(ex.registrationOpenAt)}</td>
                  <td className="p-3">{fmtIst(ex.registrationCloseAt)}</td>
                  <td className="p-3">{fmtIst(ex.examDate)}</td>
                  <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_BADGE[ex.displayStatus] || 'bg-slate-100'}`}>{ex.displayStatus}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. RECYCLE BIN */}
      {subTab === 'recycle' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-white uppercase">
              <tr>
                <th className="p-3">Record Title</th>
                <th className="p-3">Module</th>
                <th className="p-3">Deleted By / Date</th>
                <th className="p-3">Reason</th>
                <th className="p-3 text-right">Recovery</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {recycleItems.length === 0 && (
                <tr><td colSpan={5} className="p-6 text-center text-imperial-500">Recycle Bin is empty.</td></tr>
              )}
              {recycleItems.map((item) => (
                <tr key={item.id}>
                  <td className="p-3 font-bold">{item.recordTitle} {item.isCritical && <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">Critical</span>}</td>
                  <td className="p-3">{item.moduleName}</td>
                  <td className="p-3">{item.deletedByName || 'Admin'} &bull; {fmtIst(item.deletedAt)}</td>
                  <td className="p-3">{item.deletionReason || '—'}</td>
                  <td className="p-3 text-right space-x-1.5">
                    <button onClick={() => restoreBin(item.id)} className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[10px] font-semibold">Restore</button>
                    {!item.isCritical && (
                      <button onClick={() => permDeleteBin(item.id)} className="px-2.5 py-1 rounded border border-rose-400 text-rose-700 text-[10px] font-semibold">Delete Forever</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 5-STEP GUIDED CREATION WIZARD MODAL */}
      {wizardCat && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between border-b pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest text-gold-700">Guided Creation Wizard &bull; Step {wizardStep} of 5</div>
                <h3 className="font-serif text-2xl font-bold text-imperial-950">{wizardCat.wizardTitle}</h3>
              </div>
              <button onClick={() => setWizardCat(null)} className="p-1.5 rounded hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>

            <div className="flex gap-1.5 text-[10px] font-bold uppercase">
              {['1. Basic Info', '2. Date & Time', '3. Audience', '4. Attachments', '5. Review & Publish'].map((lbl, idx) => (
                <button key={lbl} onClick={() => setWizardStep(idx + 1)} className={`flex-1 py-1.5 rounded ${wizardStep === idx + 1 ? 'bg-imperial-950 text-gold-300' : idx + 1 < wizardStep ? 'bg-emerald-100 text-emerald-800' : 'bg-ivory-200 text-imperial-500'}`}>
                  {lbl}
                </button>
              ))}
            </div>

            {err && <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">{err}</div>}

            {wizardStep === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="label">Activity / Item Title *</label>
                  <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={`Enter ${wizardCat.label.replace(/^Create |^Upload /, '')} title`} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Description / Content</label>
                  <textarea rows={3} className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
                <div><label className="label">Reference ID (Optional)</label><input className="input font-mono" value={form.referenceCode} onChange={(e) => setForm({ ...form, referenceCode: e.target.value })} placeholder="Auto-generated if blank" /></div>
                <div><label className="label">Academic Session</label><input className="input" value={form.academicSession} onChange={(e) => setForm({ ...form, academicSession: e.target.value })} /></div>
                {wizardCat.key === 'EXAMINATION' && (
                  <>
                    <div><label className="label">Registration Fee (INR)</label><input type="number" className="input" value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} /></div>
                    <div><label className="label">Exam Mode</label><select className="input" value={form.examMode} onChange={(e) => setForm({ ...form, examMode: e.target.value })}><option value="HYBRID">Hybrid</option><option value="ONLINE">Online</option><option value="OFFLINE">Offline</option></select></div>
                    <div><label className="label">Total Marks</label><input type="number" className="input" value={form.totalMarks} onChange={(e) => setForm({ ...form, totalMarks: e.target.value })} /></div>
                    <div><label className="label">Duration (Minutes)</label><input type="number" className="input" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} /></div>
                  </>
                )}
              </div>
            )}

            {wizardStep === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2 text-[11px] text-imperial-600 flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> All dates &amp; times are configured in <strong>Asia/Kolkata (IST)</strong>. Only applicable fields are shown.</div>
                {wizardCat.requiresRegDates && (
                  <>
                    <div><label className="label">Registration Opening Date &amp; Time</label><input type="datetime-local" className="input" value={form.registrationOpenAt} onChange={(e) => setForm({ ...form, registrationOpenAt: e.target.value })} /></div>
                    <div><label className="label">Registration Closing Date &amp; Time</label><input type="datetime-local" className="input" value={form.registrationCloseAt} onChange={(e) => setForm({ ...form, registrationCloseAt: e.target.value })} /></div>
                    <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" checked={form.allowLateRegistration} onChange={(e) => setForm({ ...form, allowLateRegistration: e.target.checked })} /> Allow Late Registration</label>
                    {form.allowLateRegistration && (
                      <div className="sm:col-span-2"><label className="label">Late Registration Closing Date &amp; Time</label><input type="datetime-local" className="input" value={form.lateRegistrationCloseAt} onChange={(e) => setForm({ ...form, lateRegistrationCloseAt: e.target.value })} /></div>
                    )}
                  </>
                )}
                {wizardCat.requiresActivityDates && (
                  <>
                    <div><label className="label">{wizardCat.key === 'EXAMINATION' ? 'Examination Date & Start' : 'Activity Start Date'}</label><input type="datetime-local" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
                    <div><label className="label">Activity End Date</label><input type="datetime-local" className="input" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
                    <div><label className="label">Start Time Label</label><input className="input" value={form.activityStartTime} onChange={(e) => setForm({ ...form, activityStartTime: e.target.value })} /></div>
                    <div><label className="label">End Time Label</label><input className="input" value={form.activityEndTime} onChange={(e) => setForm({ ...form, activityEndTime: e.target.value })} /></div>
                  </>
                )}
                {wizardCat.requiresExamDates && (
                  <>
                    <div><label className="label">Planned Admit Card Release Date</label><input type="datetime-local" className="input" value={form.admitCardReleaseDate} onChange={(e) => setForm({ ...form, admitCardReleaseDate: e.target.value })} /></div>
                    <div><label className="label">Planned Result Publication Date</label><input type="datetime-local" className="input" value={form.resultPublishDate} onChange={(e) => setForm({ ...form, resultPublishDate: e.target.value })} /></div>
                  </>
                )}
                <div><label className="label">Publication Date &amp; Time (for Scheduled)</label><input type="datetime-local" className="input" value={form.publicationAt} onChange={(e) => setForm({ ...form, publicationAt: e.target.value })} /></div>
                <div><label className="label">Auto Unpublish / Expiry Date (Optional)</label><input type="datetime-local" className="input" value={form.unpublishAt} onChange={(e) => setForm({ ...form, unpublishAt: e.target.value })} /></div>
              </div>
            )}

            {wizardStep === 3 && (
              <div className="space-y-3 text-xs">
                <label className="label">Target Audience</label>
                <select className="input" value={form.targetAudience} onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}>
                  {TARGET_AUDIENCES.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
                </select>
                <div>
                  <label className="label">Applicable Classes</label>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => {
                      const active = form.applicableClasses.includes(c);
                      return (
                        <button key={c} type="button" onClick={() => setForm({ ...form, applicableClasses: active ? form.applicableClasses.filter((x) => x !== c) : [...form.applicableClasses, c] })} className={`px-3 py-1 rounded-full border font-semibold ${active ? 'bg-imperial-950 text-gold-300 border-imperial-950' : 'bg-white border-ivory-300'}`}>
                          Class {c}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <label className="flex items-center gap-2 pt-2"><input type="checkbox" checked={form.remindersEnabled} onChange={(e) => setForm({ ...form, remindersEnabled: e.target.checked })} /> Enable automated reminder tracking</label>
              </div>
            )}

            {wizardStep === 4 && (
              <div className="space-y-3 text-xs">
                <div><label className="label">Venue / Meeting / External Resource Link (Optional)</label><input className="input" value={form.venueOrLink} onChange={(e) => setForm({ ...form, venueOrLink: e.target.value })} placeholder="https://... or venue address" /></div>
                <div><label className="label">Document / PDF URL (Optional)</label><input className="input" value={form.attachmentUrl} onChange={(e) => setForm({ ...form, attachmentUrl: e.target.value })} placeholder="https://..." /></div>
                <div><label className="label">Instructions / Guidelines</label><textarea rows={3} className="input" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></div>
              </div>
            )}

            {wizardStep === 5 && (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-4 space-y-1.5">
                  <div className="font-bold text-sm text-imperial-950 flex items-center gap-1.5"><Eye className="h-4 w-4" /> Preview: {form.title || '(Untitled)'}</div>
                  <div><strong>Category:</strong> {wizardCat.label} &bull; <strong>Session:</strong> {form.academicSession}</div>
                  <div><strong>Audience:</strong> {form.targetAudience} &bull; <strong>Classes:</strong> {form.applicableClasses.join(', ')}</div>
                  <div><strong>Registration Window:</strong> {form.registrationOpenAt || 'Immediate'} → {form.registrationCloseAt || 'Open-ended'}</div>
                  <div><strong>Publication Date:</strong> {form.publicationAt || 'Not scheduled'}</div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['DRAFT', 'Save as Draft'],
                    ['PUBLISH', 'Publish Now'],
                    ['SCHEDULE', 'Schedule Publication'],
                  ] as const).map(([m, lbl]) => (
                    <button key={m} type="button" onClick={() => setForm({ ...form, publishMode: m })} className={`p-3 rounded-xl border-2 font-bold ${form.publishMode === m ? 'border-imperial-950 bg-imperial-950 text-gold-300' : 'border-ivory-300 bg-white text-imperial-800'}`}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between pt-3 border-t">
              <button type="button" disabled={wizardStep === 1} onClick={() => setWizardStep((s) => Math.max(1, s - 1))} className="btn-secondary text-xs disabled:opacity-40">← Previous</button>
              {wizardStep < 5 ? (
                <button type="button" onClick={() => setWizardStep((s) => Math.min(5, s + 1))} className="btn-primary text-xs">Save &amp; Continue →</button>
              ) : (
                <button type="button" disabled={submitting} onClick={submitWizard} className="btn-gold text-xs px-5 font-bold">
                  {submitting ? 'Creating…' : 'Confirm & Create'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EXTEND / EDIT DATES MODAL */}
      {extendTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={submitExtendDates} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-2xl text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-imperial-950">Update / Extend Dates — {extendTarget.title}</h3>
              <button type="button" onClick={() => setExtendTarget(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Reg Opening (IST)</label><input type="datetime-local" className="input" value={extendForm.registrationOpenAt} onChange={(e) => setExtendForm({ ...extendForm, registrationOpenAt: e.target.value })} /></div>
              <div><label className="label">Reg Closing (IST)</label><input type="datetime-local" className="input" value={extendForm.registrationCloseAt} onChange={(e) => setExtendForm({ ...extendForm, registrationCloseAt: e.target.value })} /></div>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={extendForm.allowLateRegistration} onChange={(e) => setExtendForm({ ...extendForm, allowLateRegistration: e.target.checked })} /> Enable Late Registration Window</label>
            {extendForm.allowLateRegistration && (
              <div><label className="label">Late Reg Closing (IST)</label><input type="datetime-local" className="input" value={extendForm.lateRegistrationCloseAt} onChange={(e) => setExtendForm({ ...extendForm, lateRegistrationCloseAt: e.target.value })} /></div>
            )}
            <div><label className="label">Reason for Date Change (Required for Audit Log) *</label><input required className="input" value={extendForm.reason} onChange={(e) => setExtendForm({ ...extendForm, reason: e.target.value })} placeholder="e.g. Extended due to school holiday requests" /></div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setExtendTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="btn-primary text-xs">Save Updated Dates</button>
            </div>
          </form>
        </div>
      )}

      {/* AUDIT HISTORY MODAL */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-3 shadow-2xl text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-imperial-950">Schedule &amp; Lifecycle Audit History — {historyModal.title}</h3>
              <button onClick={() => setHistoryModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="divide-y">
              {(historyModal.history || []).map((h: any) => (
                <div key={h.id} className="py-2.5 flex justify-between gap-3">
                  <div>
                    <span className="font-bold text-imperial-950">{h.action}</span>
                    {h.previousStatus && <span className="ml-2 text-imperial-500">{h.previousStatus} → {h.newStatus}</span>}
                    <div className="text-imperial-600 mt-0.5">{h.reason || '—'} (by {h.actorName || 'System'})</div>
                  </div>
                  <div className="text-[10px] text-imperial-400 whitespace-nowrap">{fmtIst(h.createdAt)}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
