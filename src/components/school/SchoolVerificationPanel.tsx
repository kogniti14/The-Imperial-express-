'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { COMMON_REJECTION_REASONS, SCHOOL_CONFIRMATION_TEXT } from '@/lib/school-verification-constants';

export function SchoolVerificationPanel({ onChanged }: { onChanged?: () => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [classFilter, setClassFilter] = useState('');
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState<any>({});
  const [apps, setApps] = useState<any[]>([]);
  const [reviewApp, setReviewApp] = useState<any>(null);
  const [confirmedDecl, setConfirmedDecl] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ status: statusFilter });
      if (classFilter) sp.set('classLevel', classFilter);
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/school/verifications?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setApps(d.applications || []);
      } else {
        setErr(d.error || 'Could not load verification requests.');
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, classFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function takeAction(action: 'APPROVE' | 'REJECT' | 'REQUEST_CORRECTION') {
    if (!reviewApp) return;
    if (action === 'APPROVE' && !confirmedDecl) {
      setErr('Please tick the mandatory confirmation checkbox before approving.');
      return;
    }
    if (action === 'REJECT' && rejectionReason.trim().length < 5) {
      setErr('Please enter a mandatory rejection reason.');
      return;
    }
    if (action === 'REQUEST_CORRECTION' && correctionNote.trim().length < 5) {
      setErr('Please describe what needs correction.');
      return;
    }

    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/school/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationId: reviewApp.id,
          action,
          confirmationAccepted: confirmedDecl,
          rejectionReason: rejectionReason.trim(),
          correctionNote: correctionNote.trim(),
        }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Action failed.');
      else {
        setMsg(d.message || 'Verification updated.');
        setReviewApp(null);
        setConfirmedDecl(false);
        setRejectionReason('');
        setCorrectionNote('');
        await load();
        onChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-gold-600" /> Student Examination Verification Requests
          </h2>
          <p className="text-xs text-imperial-600">
            Review uploaded School ID Cards and approve genuine students. Rejected paid applications automatically initiate a fee refund (target: 24–48 hours).
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-1.5 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Clickable KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
        {[
          { k: 'ALL', label: 'Total', val: summary.total ?? 0, cls: 'text-imperial-950' },
          { k: 'PENDING', label: 'Pending', val: summary.pending ?? 0, cls: 'text-amber-700' },
          { k: 'RESUBMITTED', label: 'Resubmitted', val: summary.resubmitted ?? 0, cls: 'text-indigo-700' },
          { k: 'CORRECTION_REQUIRED', label: 'Correction Req.', val: summary.correctionRequired ?? 0, cls: 'text-orange-700' },
          { k: 'APPROVED', label: 'Approved', val: summary.approved ?? 0, cls: 'text-emerald-700' },
          { k: 'REJECTED', label: 'Rejected', val: summary.rejected ?? 0, cls: 'text-rose-700' },
          { k: 'OVERDUE', label: 'Overdue >48h', val: summary.overdue ?? 0, cls: (summary.overdue ?? 0) > 0 ? 'text-rose-700' : 'text-slate-500' },
        ].map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => setStatusFilter(c.k)}
            className={`card p-3 cursor-pointer hover:border-gold-400 transition ${statusFilter === c.k ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
          >
            <div className="text-[10px] font-bold uppercase text-imperial-500">{c.label}</div>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${c.cls}`}>{c.val}</div>
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Search & Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-2.5" />
          <input className="input pl-8 py-1.5 text-xs" placeholder="Search Student Name, Student ID, Reg No, Exam…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input py-1.5 text-xs w-36" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
          <option value="">All Classes</option>
          {['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}
        </select>
      </div>

      {/* Applications Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr>
              <th className="p-3">Reg ID / Student ID</th>
              <th className="p-3">Student &amp; Class</th>
              <th className="p-3">Examination</th>
              <th className="p-3">ID Card</th>
              <th className="p-3">Payment</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {!loading && apps.length === 0 && (
              <tr><td colSpan={7} className="p-8 text-center text-imperial-500">No verification requests found for this filter.</td></tr>
            )}
            {apps.map((a) => (
              <tr key={a.id} className="hover:bg-ivory-100/50">
                <td className="p-3 font-mono whitespace-nowrap">
                  <div className="font-bold text-gold-700">{a.regNumber}</div>
                  <div className="text-[10px] text-imperial-500">{a.student.studentUid}</div>
                </td>
                <td className="p-3">
                  <div className="font-semibold text-imperial-950">{a.student.fullName}</div>
                  <div className="text-[10px] text-imperial-500">Class {a.classLevel}-{a.section || 'A'} &bull; Parent: {a.student.parentName}</div>
                </td>
                <td className="p-3">
                  <div className="font-medium">{a.examination.title}</div>
                  <div className="text-[10px] text-imperial-500">{a.submittedAt ? new Date(a.submittedAt).toLocaleDateString('en-IN') : '—'}</div>
                </td>
                <td className="p-3">
                  {a.hasSchoolIdCard ? (
                    <a href={a.schoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-gold-700 hover:underline font-semibold inline-flex items-center gap-1">
                      View <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="text-rose-600 font-semibold">Missing</span>
                  )}
                </td>
                <td className="p-3">
                  <span className={a.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-navy'}>{a.paymentStatus}</span>
                  <div className="text-[10px] text-imperial-500 mt-0.5">₹{a.finalFee}</div>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <span className={a.schoolVerificationStatus === 'APPROVED' ? 'badge-emerald' : a.schoolVerificationStatus === 'REJECTED' ? 'badge-rose' : 'badge-amber'}>
                    {a.schoolVerificationStatus.replace(/_/g, ' ')}
                  </span>
                  {a.isOverdue && (
                    <div className="text-[9px] text-rose-700 font-bold mt-0.5 flex items-center gap-1"><Clock className="h-3 w-3" /> Overdue &gt;48h</div>
                  )}
                </td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => { setReviewApp(a); setConfirmedDecl(false); setRejectionReason(''); setCorrectionNote(''); setErr(null); }}
                    className="btn-primary py-1.5 px-3 text-[11px]"
                  >
                    <Eye className="h-3.5 w-3.5" /> Review
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Application Review Modal */}
      {reviewApp && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Review Student Application</h3>
                <p className="text-xs text-imperial-500 font-mono">{reviewApp.regNumber} &bull; {reviewApp.student.studentUid}</p>
              </div>
              <button type="button" onClick={() => setReviewApp(null)} className="p-1.5 rounded-lg hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-ivory-50 rounded-xl p-4 border border-ivory-200">
              <div><b>Student Name:</b> {reviewApp.student.fullName}</div>
              <div><b>Class &amp; Section:</b> Class {reviewApp.classLevel} - {reviewApp.section || 'A'}</div>
              <div><b>Parent/Guardian:</b> {reviewApp.student.parentName} ({reviewApp.student.parentMobile})</div>
              <div><b>Email:</b> {reviewApp.student.user?.email}</div>
              <div><b>Examination:</b> {reviewApp.examination.title}</div>
              <div><b>Fee Paid:</b> ₹{reviewApp.finalFee} ({reviewApp.paymentStatus})</div>
            </div>

            {/* Uploaded School ID Card Viewer */}
            <div className="rounded-xl border border-gold-300 bg-gold-50/30 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <b className="text-xs uppercase text-imperial-900">Uploaded School ID Card</b>
                {reviewApp.hasSchoolIdCard && (
                  <a href={`${reviewApp.schoolIdCardUrl}?download=1`} className="btn-outline py-1 px-2.5 text-[11px]">
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                )}
              </div>
              {reviewApp.hasSchoolIdCard ? (
                reviewApp.schoolIdCardMimeType === 'application/pdf' ? (
                  <iframe src={reviewApp.schoolIdCardUrl} title="School ID Card PDF" className="w-full h-72 rounded-lg border bg-white" />
                ) : (
                  <img src={reviewApp.schoolIdCardUrl} alt="School ID Card" className="max-h-72 mx-auto rounded-lg border bg-white object-contain" />
                )
              ) : (
                <div className="text-xs text-rose-700 font-semibold">No School ID Card attached.</div>
              )}
            </div>

            {['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED', 'CORRECTION_REQUIRED'].includes(reviewApp.schoolVerificationStatus) && (
              <div className="space-y-4 border-t border-ivory-200 pt-4">
                {/* Approve */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs text-emerald-950 cursor-pointer">
                    <input type="checkbox" checked={confirmedDecl} onChange={(e) => setConfirmedDecl(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                    <span className="font-semibold">{SCHOOL_CONFIRMATION_TEXT}</span>
                  </label>
                  <button type="button" disabled={busy || !confirmedDecl} onClick={() => takeAction('APPROVE')} className="btn-primary bg-emerald-700 hover:bg-emerald-800 py-2 px-4 text-xs disabled:opacity-50">
                    <CheckCircle2 className="h-4 w-4" /> Approve Student &amp; Activate Registration
                  </button>
                </div>

                {/* Request Correction */}
                <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-orange-950">Request Correction (Instead of Rejecting)</div>
                  <input className="input text-xs py-1.5 bg-white" placeholder="e.g. School ID Card photo is blurry; please upload a clear front scan." value={correctionNote} onChange={(e) => setCorrectionNote(e.target.value)} />
                  <button type="button" disabled={busy} onClick={() => takeAction('REQUEST_CORRECTION')} className="btn-outline py-1.5 px-3 text-xs border-orange-400 text-orange-800 hover:bg-orange-100">
                    Request Correction
                  </button>
                </div>

                {/* Reject + Auto Refund */}
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-rose-950 flex items-center gap-1.5"><ShieldAlert className="h-4 w-4" /> Reject Application (Automatically Initiates Fee Refund)</div>
                  <select className="input text-xs py-1.5 bg-white" value={COMMON_REJECTION_REASONS.includes(rejectionReason) ? rejectionReason : ''} onChange={(e) => setRejectionReason(e.target.value)}>
                    <option value="">— Select common rejection reason —</option>
                    {COMMON_REJECTION_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                  <textarea className="input text-xs bg-white min-h-[60px]" placeholder="Or write mandatory rejection reason…" value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} />
                  <button type="button" disabled={busy} onClick={() => takeAction('REJECT')} className="btn-primary bg-rose-600 hover:bg-rose-700 py-2 px-4 text-xs">
                    Reject &amp; Initiate Refund (24–48h SLA)
                  </button>
                </div>
              </div>
            )}

            {/* Audit History */}
            {Array.isArray(reviewApp.verificationEvents) && reviewApp.verificationEvents.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-ivory-200">
                <b className="text-xs uppercase text-imperial-600">Verification History</b>
                <div className="divide-y divide-ivory-200 text-[11px]">
                  {reviewApp.verificationEvents.map((ev: any) => (
                    <div key={ev.id} className="py-1.5 flex justify-between gap-2">
                      <span><b>{ev.action}</b> by {ev.actorName} ({ev.actorRole}) {ev.remarks ? `— ${ev.remarks}` : ''}</span>
                      <span className="text-imperial-400 shrink-0">{new Date(ev.createdAt).toLocaleString('en-IN')}</span>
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
