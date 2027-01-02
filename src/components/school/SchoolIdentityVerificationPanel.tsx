'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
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
import {
  COMMON_IDENTITY_REJECTION_REASONS,
  IDENTITY_SCHOOL_CONFIRMATION_TEXT,
} from '@/lib/identity-verification-constants';
import { formatDate } from '@/lib/utils';

export function SchoolIdentityVerificationPanel({ onChanged }: { onChanged?: () => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('');
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState<any>({});
  const [students, setStudents] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ status: statusFilter });
      if (classFilter) sp.set('classLevel', classFilter);
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/school/student-verifications?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setStudents(Array.isArray(d.students) ? d.students : []);
      } else {
        setErr(d.error || 'Could not load student identity verifications.');
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, classFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function takeAction(action: 'VERIFY' | 'REJECT' | 'REQUEST_INFO' | 'MARK_IN_PROGRESS') {
    if (!selected) return;
    if (action === 'VERIFY' && !confirmed) {
      setErr('Please tick the mandatory confirmation checkbox before verifying this student.');
      return;
    }
    if ((action === 'REJECT' || action === 'REQUEST_INFO') && reason.trim().length < 5) {
      setErr(
        action === 'REJECT'
          ? 'A clear rejection reason (minimum 5 characters) is mandatory.'
          : 'Please describe what additional information is required (minimum 5 characters).'
      );
      return;
    }

    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/school/student-verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: selected.id,
          action,
          confirmed: action === 'VERIFY' ? confirmed : undefined,
          reason: reason.trim() || undefined,
          remarks: remarks.trim() || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Action failed.');
        return;
      }
      setMsg(
        action === 'VERIFY'
          ? `${selected.fullName} (${selected.studentUid}) has been officially marked Verified.`
          : action === 'REJECT'
          ? `Verification rejected for ${selected.fullName}. Their Student Account remains intact and is NOT deleted.`
          : action === 'REQUEST_INFO'
          ? `Additional information request sent to ${selected.fullName}.`
          : `Verification marked In Progress for ${selected.fullName}.`
      );
      setSelected(null);
      setConfirmed(false);
      setReason('');
      setRemarks('');
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  const kpis = [
    { key: 'ALL', label: 'All Mapped Students', val: summary.total ?? 0, tone: 'text-imperial-950' },
    { key: 'PENDING', label: 'Pending Verification', val: summary.pending ?? 0, tone: 'text-amber-700' },
    { key: 'INFO_REQUIRED', label: 'Info Required', val: summary.infoRequired ?? 0, tone: 'text-orange-700' },
    { key: 'VERIFIED', label: 'Verified Students', val: summary.verified ?? 0, tone: 'text-emerald-700' },
    { key: 'REJECTED', label: 'Rejected', val: summary.rejected ?? 0, tone: 'text-rose-700' },
    { key: 'OVERDUE', label: 'Overdue SLA', val: summary.overdue ?? 0, tone: 'text-purple-700' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Student Identity Verification Management</h2>
          <p className="text-xs text-imperial-600 mt-0.5">
            Verify students who registered under your school. Note: Account access and examination registration remain independent and are NOT blocked while verification is pending.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline text-xs inline-flex items-center gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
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

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => (
          <button
            key={k.key}
            type="button"
            onClick={() => setStatusFilter(k.key)}
            className={`card p-3.5 text-left transition cursor-pointer ${
              statusFilter === k.key ? 'border-gold-500 ring-2 ring-gold-200 bg-gold-50/40' : 'hover:border-gold-300'
            }`}
          >
            <div className="text-[11px] font-semibold text-imperial-500">{k.label}</div>
            <div className={`font-serif text-2xl font-bold mt-1 ${k.tone}`}>{k.val}</div>
          </button>
        ))}
      </div>

      <div className="card p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className="input pl-9 text-xs"
            placeholder="Search by Student Name, Student ID, Email, Mobile, or Request Code…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="input w-auto text-xs" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
          <option value="">All Classes</option>
          {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => (
            <option key={c} value={c}>Class {c}</option>
          ))}
        </select>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase text-[10px]">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Class &amp; Contact</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">School Verification</th>
              <th className="px-4 py-3">Exam Reg.</th>
              <th className="px-4 py-3">ID Card</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-imperial-500">Loading mapped students…</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-imperial-500">No students match this filter.</td></tr>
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
                        {s.identityRequestCode && (
                          <div className="font-mono text-[10px] text-imperial-400">{s.identityRequestCode}</div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">Class {s.currentClass}{s.section ? `-${s.section}` : ''}</div>
                    <div className="text-imperial-600">{s.email}</div>
                    <div className="text-imperial-500">{s.mobile}</div>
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
                  </td>
                  <td className="px-4 py-3">
                    <span className="badge-navy">{s.examStatusSummary.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="px-4 py-3">
                    {s.latestSchoolIdCardUrl ? (
                      <a href={s.latestSchoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-gold-700 font-bold hover:underline inline-flex items-center gap-1">
                        View <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-imperial-400">Not uploaded</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(s);
                        setConfirmed(false);
                        setReason('');
                        setRemarks('');
                        setErr(null);
                      }}
                      className="btn-outline py-1 px-2.5 text-[11px] inline-flex items-center gap-1"
                    >
                      <Eye className="h-3.5 w-3.5" /> Review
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
                <div className="text-xs text-imperial-500 font-mono">{selected.studentUid} • {selected.identityRequestCode || 'No Code'}</div>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg p-1.5 hover:bg-ivory-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-3 items-center bg-ivory-50 border border-ivory-200 rounded-xl p-3 text-xs">
              <StudentPhotoAvatar
                studentUid={selected.studentUid}
                hasPhoto={selected.hasPhoto}
                photoUpdatedAt={selected.photoUpdatedAt}
                photoStatus={selected.photoStatus}
                name={selected.fullName}
                size="lg"
              />
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 flex-1">
                <div>Class: <b>Class {selected.currentClass}{selected.section ? `-${selected.section}` : ''}</b></div>
                <div>Parent: <b>{selected.parentName}</b></div>
                <div>Email: <b>{selected.email}</b></div>
                <div>Mobile: <b>{selected.mobile}</b></div>
                <div>DOB: <b>{selected.dateOfBirth ? formatDate(selected.dateOfBirth) : '—'}</b></div>
                <div>Registered: <b>{formatDate(selected.createdAt)}</b></div>
                <div>Verification: <StudentVerificationBadge status={selected.identityVerificationStatus} /></div>
                <div>
                  School ID Card:{' '}
                  {selected.latestSchoolIdCardUrl ? (
                    <a href={selected.latestSchoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-gold-700 font-bold underline">
                      Open Document
                    </a>
                  ) : (
                    <span className="text-imperial-400">Not uploaded</span>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-900">
              <strong>Policy Notice:</strong> School Admins cannot change a student’s assigned School ID. Rejecting verification does <b>not</b> delete or block the student’s account.
            </div>

            <label className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50/50 p-3 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 accent-emerald-700"
              />
              <span>{IDENTITY_SCHOOL_CONFIRMATION_TEXT}</span>
            </label>

            <div className="space-y-2">
              <label className="label text-xs">Reason / Information Requested (mandatory for Reject or Request Info)</label>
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
                placeholder="Enter reason for rejection or specify what additional information is needed…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <input
                className="input text-xs"
                placeholder="Optional internal verification remarks…"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap gap-2 justify-end pt-1">
              <button disabled={busy} onClick={() => takeAction('MARK_IN_PROGRESS')} className="btn-outline text-xs">
                Mark In Progress
              </button>
              <button disabled={busy} onClick={() => takeAction('REQUEST_INFO')} className="rounded-lg bg-orange-600 hover:bg-orange-700 text-white px-3.5 py-2 text-xs font-bold">
                Request Info
              </button>
              <button disabled={busy} onClick={() => takeAction('REJECT')} className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-xs font-bold">
                Reject Verification
              </button>
              <button disabled={busy} onClick={() => takeAction('VERIFY')} className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Verify Student
              </button>
            </div>

            {selected.events?.length > 0 && (
              <div className="border-t border-ivory-200 pt-3">
                <div className="text-[11px] font-bold uppercase text-imperial-500 mb-2">Immutable Verification Audit History</div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
                  {selected.events.map((ev: any) => (
                    <div key={ev.id} className="rounded-lg bg-ivory-50 border border-ivory-200 px-3 py-2 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-bold text-imperial-950">{ev.action.replace(/_/g, ' ')}</span>
                        <span className="text-imperial-500"> • by {ev.actorName} ({ev.actorRole})</span>
                        {ev.reason && <div className="text-imperial-700 mt-0.5">{ev.reason}</div>}
                      </div>
                      <div className="text-imperial-400 font-mono">{formatDate(ev.createdAt)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
