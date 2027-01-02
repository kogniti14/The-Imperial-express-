'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';
import { StudentVerificationBadge } from '@/components/StudentVerificationBadge';
import { COMMON_IDENTITY_REJECTION_REASONS } from '@/lib/identity-verification-constants';
import { formatDate } from '@/lib/utils';

export function AdminIdentityVerificationPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [q, setQ] = useState('');
  const [slaHours, setSlaHours] = useState(72);
  const [summary, setSummary] = useState<any>({});
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ status: statusFilter });
      if (schoolFilter) sp.set('schoolId', schoolFilter);
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/admin/student-verifications?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setSchools(Array.isArray(d.schools) ? d.schools : []);
        setStudents(Array.isArray(d.students) ? d.students : []);
        if (typeof d.slaHours === 'number') setSlaHours(d.slaHours);
      } else {
        setErr(d.error || 'Could not load student verifications.');
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, schoolFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveSla() {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/admin/student-verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'UPDATE_SLA', slaHours: Number(slaHours) }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Could not save SLA window.');
        return;
      }
      const m = `Escalation SLA window saved: ${d.slaHours} hours (never auto-verifies or auto-rejects).`;
      setMsg(m);
      notify?.(m);
    } finally {
      setBusy(false);
    }
  }

  async function runAction(
    studentId: string,
    action: 'VERIFY' | 'REJECT' | 'REQUEST_INFO' | 'MARK_IN_PROGRESS' | 'REOPEN_REVIEW' | 'SEND_REMINDER'
  ) {
    if ((action === 'REJECT' || action === 'REQUEST_INFO') && reason.trim().length < 5) {
      setErr('Please enter a mandatory reason / note (at least 5 characters).');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/student-verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          action,
          reason: reason.trim() || undefined,
          remarks: remarks.trim() || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Action failed.');
        return;
      }
      const m =
        action === 'SEND_REMINDER'
          ? 'Verification reminder logged and dispatched to school.'
          : `Verification status updated (${action.replace(/_/g, ' ')}).`;
      setMsg(m);
      notify?.(m);
      setSelected(null);
      setReason('');
      setRemarks('');
      await load();
    } finally {
      setBusy(false);
    }
  }

  const kpis = [
    { key: 'ALL', label: 'All Students', val: summary.total ?? 0, tone: 'text-imperial-950' },
    { key: 'PENDING', label: 'Pending', val: summary.pending ?? 0, tone: 'text-amber-700' },
    { key: 'IN_PROGRESS', label: 'In Progress', val: summary.inProgress ?? 0, tone: 'text-sky-700' },
    { key: 'INFO_REQUIRED', label: 'Info Required', val: summary.infoRequired ?? 0, tone: 'text-orange-700' },
    { key: 'REVIEW_REQUIRED', label: 'Review Required', val: summary.reviewRequired ?? 0, tone: 'text-purple-700' },
    { key: 'VERIFIED', label: 'Verified', val: summary.verified ?? 0, tone: 'text-emerald-700' },
    { key: 'REJECTED', label: 'Rejected', val: summary.rejected ?? 0, tone: 'text-rose-700' },
    { key: 'OVERDUE', label: 'Overdue SLA', val: summary.overdue ?? 0, tone: 'text-rose-800' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Central Student Identity Verifications</h2>
          <p className="text-xs text-imperial-600 mt-0.5">
            Monitor, verify, reject, reopen, and audit student identity &amp; school association across all schools. Pending requests are never auto-verified or auto-rejected.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl bg-ivory-100 border border-ivory-300 px-3 py-1.5 text-xs">
            <span className="font-semibold text-imperial-600">SLA (hrs):</span>
            <input
              type="number"
              min={6}
              max={720}
              className="w-16 rounded border border-ivory-300 bg-white px-1.5 py-0.5 text-xs font-bold"
              value={slaHours}
              onChange={(e) => setSlaHours(Number(e.target.value))}
            />
            <button type="button" disabled={busy} onClick={saveSla} className="text-gold-700 font-bold hover:underline">
              Save
            </button>
          </div>
          <button type="button" onClick={load} className="btn-outline text-xs inline-flex items-center gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {kpis.map((k) => (
          <button
            key={k.key}
            type="button"
            onClick={() => setStatusFilter(k.key)}
            className={`card p-3 text-left transition cursor-pointer ${
              statusFilter === k.key ? 'border-gold-500 ring-2 ring-gold-200 bg-gold-50/40' : 'hover:border-gold-300'
            }`}
          >
            <div className="text-[10px] font-semibold text-imperial-500">{k.label}</div>
            <div className={`font-serif text-xl font-bold mt-0.5 ${k.tone}`}>{k.val}</div>
          </button>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className="input pl-9 text-xs"
            placeholder="Search by Student Name, UID, School Name/Code, Email, Mobile, Request Code…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="input w-auto text-xs max-w-[240px]" value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)}>
          <option value="">All Schools</option>
          {schools.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {sc.schoolName} ({sc.schoolCode})
            </option>
          ))}
        </select>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase text-[10px]">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Assigned School</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Verification Status</th>
              <th className="px-4 py-3">Exam Reg.</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-imperial-500">Loading students…</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-imperial-500">No students match this filter.</td></tr>
            ) : (
              students.map((s) => (
                <tr key={s.id} className="hover:bg-ivory-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <StudentPhotoAvatar
                        studentUid={s.studentUid}
                        hasPhoto={s.hasPhoto}
                        photoUpdatedAt={s.photoUpdatedAt}
                        photoStatus={s.photoStatus}
                        name={s.fullName}
                        size="sm"
                      />
                      <div>
                        <div className="font-bold text-imperial-950">{s.fullName}</div>
                        <div className="font-mono text-[10px] text-gold-700">{s.studentUid}</div>
                        <div className="text-[10px] text-imperial-500">Class {s.currentClass}{s.section ? `-${s.section}` : ''} • {s.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-imperial-950">{s.schoolName}</div>
                    {s.schoolCode && <div className="font-mono text-[10px] text-imperial-500">{s.schoolCode}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="badge-emerald">{s.accountStatus}</span>
                  </td>
                  <td className="px-4 py-3 space-y-1">
                    <div><StudentVerificationBadge status={s.identityVerificationStatus} /></div>
                    {s.isOverdue && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700">
                        <Clock className="h-3 w-3" /> Overdue SLA
                      </div>
                    )}
                    {s.identityVerifiedByName && (
                      <div className="text-[10px] text-imperial-500">
                        By {s.identityVerifiedByName} ({s.identityVerifiedByRole})
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="badge-navy">{s.examStatusSummary.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {s.identityVerificationStatus === 'PENDING_VERIFICATION' && s.schoolId && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction(s.id, 'SEND_REMINDER')}
                        className="btn-outline py-1 px-2 text-[10px] inline-flex items-center gap-1"
                        title="Send reminder to school"
                      >
                        <Bell className="h-3 w-3" /> Remind
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(s);
                        setReason('');
                        setRemarks('');
                        setErr(null);
                      }}
                      className="btn-gold py-1 px-2.5 text-[11px] inline-flex items-center gap-1"
                    >
                      <Eye className="h-3.5 w-3.5" /> Manage
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">{selected.fullName}</h3>
                <div className="text-xs text-imperial-500 font-mono">
                  {selected.studentUid} • {selected.identityRequestCode || 'No Request Code'}
                </div>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg p-1.5 hover:bg-ivory-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-ivory-50 border border-ivory-200 rounded-xl p-4">
              <div>School: <b>{selected.schoolName}</b> {selected.schoolCode ? `(${selected.schoolCode})` : ''}</div>
              <div>Class: <b>Class {selected.currentClass}{selected.section ? `-${selected.section}` : ''}</b></div>
              <div>Email: <b>{selected.email}</b></div>
              <div>Mobile: <b>{selected.mobile}</b></div>
              <div>Status: <StudentVerificationBadge status={selected.identityVerificationStatus} /></div>
              <div>
                School ID Card:{' '}
                {selected.latestSchoolIdCardUrl ? (
                  <a href={selected.latestSchoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-gold-700 font-bold underline inline-flex items-center gap-1">
                    View Document <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-imperial-400">Not uploaded</span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="label text-xs">Decision Reason / Override Note</label>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_IDENTITY_REJECTION_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className="rounded-full bg-ivory-100 hover:bg-ivory-200 border border-ivory-300 px-2.5 py-1 text-[10px] font-semibold text-imperial-700"
                  >
                    {r}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                className="input text-xs"
                placeholder="Reason (mandatory for Reject / Request Info)…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <input
                className="input text-xs"
                placeholder="Optional Super Admin remarks…"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-2 justify-end">
              <button disabled={busy} onClick={() => runAction(selected.id, 'REOPEN_REVIEW')} className="btn-outline text-xs">
                Reopen Review
              </button>
              <button disabled={busy} onClick={() => runAction(selected.id, 'REQUEST_INFO')} className="rounded-lg bg-orange-600 hover:bg-orange-700 text-white px-3 py-2 text-xs font-bold">
                Request Info
              </button>
              <button disabled={busy} onClick={() => runAction(selected.id, 'REJECT')} className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-2 text-xs font-bold">
                Reject
              </button>
              <button disabled={busy} onClick={() => runAction(selected.id, 'VERIFY')} className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Verify (Super Admin)
              </button>
            </div>

            <div className="text-[11px] text-imperial-500">
              Need to change or correct this student’s assigned school? Use <b>Student Edit &amp; Transfers</b> tab (exclusive Super Admin authority).
            </div>

            <div className="border-t border-ivory-200 pt-3">
              <div className="text-[11px] font-bold uppercase text-imperial-500 mb-2">Immutable Verification Audit History</div>
              {selected.events?.length ? (
                <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                  {selected.events.map((ev: any) => (
                    <div key={ev.id} className="rounded-lg bg-ivory-50 border border-ivory-200 px-3 py-2 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-bold text-imperial-950">{ev.action.replace(/_/g, ' ')}</span>
                        <span className="text-imperial-500"> • by {ev.actorName} ({ev.actorRole})</span>
                        {ev.isOverride && <span className="ml-1.5 rounded bg-imperial-950 text-gold-300 px-1.5 py-0.5 text-[9px] font-bold">OVERRIDE</span>}
                        {ev.reason && <div className="text-imperial-700 mt-0.5">{ev.reason}</div>}
                      </div>
                      <div className="text-imperial-400 font-mono">{formatDate(ev.createdAt)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-imperial-400">No verification events recorded yet.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
