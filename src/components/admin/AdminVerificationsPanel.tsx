'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';

export function AdminVerificationsPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const [summary, setSummary] = useState<any>({});
  const [apps, setApps] = useState<any[]>([]);
  const [inspectApp, setInspectApp] = useState<any>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [gatewayRefundId, setGatewayRefundId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ filter });
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/admin/verifications?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setApps(d.applications || []);
      } else setErr(d.error || 'Could not load verifications.');
    } finally {
      setLoading(false);
    }
  }, [filter, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function adminAction(payload: Record<string, any>) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/verifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Operation failed.');
      else {
        setMsg(d.message || 'Updated successfully.');
        notify?.(d.message || 'Updated');
        setInspectApp(null);
        setOverrideReason('');
        setRefundNote('');
        setGatewayRefundId('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function exportXlsx() {
    const r = await fetch('/api/admin/verifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'EXPORT_XLSX' }),
    });
    if (!r.ok) return;
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Verification-And-Refunds-Report.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-gold-600" /> Examination Registration Verification &amp; Refund Management
          </h2>
          <p className="text-xs text-imperial-600">
            Monitor school-based ID card verifications, &gt;48h escalations, automated fee refunds, and audited overrides (original school decisions always preserved).
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={exportXlsx} className="btn-outline text-xs"><Download className="h-4 w-4" /> Export (.xlsx)</button>
          <button type="button" onClick={load} className="btn-outline text-xs"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>

      {/* 11 Clickable KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-center">
        {[
          { k: 'ALL', label: 'Total Applications', val: summary.totalApplications ?? 0, cls: 'text-imperial-950' },
          { k: 'PENDING', label: 'Pending School Verif.', val: summary.pendingSchoolVerification ?? 0, cls: 'text-amber-700' },
          { k: 'APPROVED', label: 'Approved Apps', val: summary.approvedApplications ?? 0, cls: 'text-emerald-700' },
          { k: 'REJECTED', label: 'Rejected Apps', val: summary.rejectedApplications ?? 0, cls: 'text-rose-700' },
          { k: 'CORRECTION_REQUIRED', label: 'Correction Required', val: summary.correctionRequired ?? 0, cls: 'text-orange-700' },
          { k: 'ACTIVE', label: 'Active Registrations', val: summary.activeRegistrations ?? 0, cls: 'text-emerald-800' },
          { k: 'OVERDUE', label: 'Overdue >48h', val: summary.overdueVerification ?? 0, cls: (summary.overdueVerification ?? 0) > 0 ? 'text-rose-700' : 'text-slate-500' },
          { k: 'REFUND_PENDING', label: 'Refund Pending', val: summary.refundPending ?? 0, cls: 'text-amber-700' },
          { k: 'REFUND_INITIATED', label: 'Refund Initiated', val: summary.refundInitiated ?? 0, cls: 'text-sky-700' },
          { k: 'REFUND_SUCCESSFUL', label: 'Refund Successful', val: summary.refundSuccessful ?? 0, cls: 'text-emerald-700' },
          { k: 'REFUND_FAILED', label: 'Refund Failed', val: summary.refundFailed ?? 0, cls: (summary.refundFailed ?? 0) > 0 ? 'text-rose-700' : 'text-slate-500' },
        ].map((c) => (
          <button
            key={c.k}
            type="button"
            onClick={() => setFilter(c.k)}
            className={`card p-3 cursor-pointer hover:border-gold-400 transition ${filter === c.k ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
          >
            <div className="text-[10px] font-bold uppercase text-imperial-500">{c.label}</div>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${c.cls}`}>{c.val}</div>
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      <div className="relative max-w-md">
        <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-2.5" />
        <input className="input pl-8 py-1.5 text-xs" placeholder="Search Reg No, Student ID, name, school, Refund Ref…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr>
              <th className="p-3">Reg No / Student</th>
              <th className="p-3">School</th>
              <th className="p-3">ID Card</th>
              <th className="p-3">School Verification</th>
              <th className="p-3">Payment / Refund</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {!loading && apps.length === 0 && (
              <tr><td colSpan={6} className="p-8 text-center text-imperial-500">No applications found for this filter.</td></tr>
            )}
            {apps.map((a) => {
              const rf = a.refundRequests?.[0];
              return (
                <tr key={a.id} className="hover:bg-ivory-100/50">
                  <td className="p-3">
                    <div className="font-mono font-bold text-gold-700">{a.regNumber}</div>
                    <div className="font-semibold text-imperial-950">{a.student.fullName}</div>
                    <div className="text-[10px] text-imperial-500">{a.student.studentUid} &bull; Class {a.classLevel}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{a.school?.schoolName || a.student.schoolName}</div>
                    <div className="text-[10px] text-imperial-500 font-mono">{a.school?.schoolCode || 'Unlinked'}</div>
                  </td>
                  <td className="p-3">
                    {a.hasSchoolIdCard ? (
                      <a href={a.schoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-gold-700 hover:underline font-semibold inline-flex items-center gap-1">
                        View <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : '—'}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <span className={a.schoolVerificationStatus === 'APPROVED' ? 'badge-emerald' : a.schoolVerificationStatus === 'REJECTED' ? 'badge-rose' : 'badge-amber'}>
                      {a.schoolVerificationStatus.replace(/_/g, ' ')}
                    </span>
                    {a.isOverdue && <div className="text-[9px] font-bold text-rose-700 mt-0.5">OVERDUE &gt;48H</div>}
                  </td>
                  <td className="p-3 text-[10px]">
                    <div><b>₹{a.finalFee}</b> ({a.paymentStatus})</div>
                    {rf && <div className="font-mono text-sky-700">{rf.refundRef}: {rf.status}</div>}
                  </td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => setInspectApp(a)} className="btn-primary py-1.5 px-3 text-[11px]">
                      <Eye className="h-3.5 w-3.5" /> Inspect
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {inspectApp && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Verification &amp; Refund Inspector</h3>
                <p className="text-xs text-imperial-500 font-mono">{inspectApp.regNumber} &bull; {inspectApp.student.fullName}</p>
              </div>
              <button type="button" onClick={() => setInspectApp(null)} className="p-1.5 rounded-lg hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>

            {inspectApp.hasSchoolIdCard && (
              <div className="rounded-xl border border-gold-300 bg-gold-50/20 p-3 text-center">
                <a href={inspectApp.schoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-gold-700 underline inline-flex items-center gap-1">
                  Open Uploaded School ID Card ({inspectApp.schoolIdCardFileName || 'document'}) <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            )}

            {/* Refund Reconciliation */}
            {inspectApp.refundRequests?.[0] && (() => {
              const rf = inspectApp.refundRequests[0];
              return (
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between font-bold text-sky-950">
                    <span>Refund: {rf.refundRef} (₹{rf.amount})</span>
                    <span>Status: {rf.status} ({rf.gateway})</span>
                  </div>
                  {rf.failureReason && <div className="text-rose-700"><b>Failure Reason:</b> {rf.failureReason}</div>}
                  <div className="grid sm:grid-cols-2 gap-2">
                    <input className="input py-1.5 text-xs bg-white" placeholder="Gateway Refund ID (optional)" value={gatewayRefundId} onChange={(e) => setGatewayRefundId(e.target.value)} />
                    <input className="input py-1.5 text-xs bg-white" placeholder="Reconciliation note…" value={refundNote} onChange={(e) => setRefundNote(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy || rf.status === 'SUCCESSFUL'} onClick={() => adminAction({ action: 'MARK_REFUND_SUCCESS', refundId: rf.id, gatewayRefundId, note: refundNote })} className="btn-primary bg-emerald-700 hover:bg-emerald-800 py-1.5 px-3 text-xs disabled:opacity-40">
                      Confirm Refund Successful
                    </button>
                    <button type="button" disabled={busy || rf.status === 'SUCCESSFUL'} onClick={() => adminAction({ action: 'RETRY_REFUND', refundId: rf.id, note: refundNote })} className="btn-outline py-1.5 px-3 text-xs disabled:opacity-40">
                      Retry Refund
                    </button>
                    <button type="button" disabled={busy || rf.status === 'SUCCESSFUL'} onClick={() => adminAction({ action: 'MARK_REFUND_FAILED', refundId: rf.id, note: refundNote })} className="btn-outline border-rose-300 text-rose-700 py-1.5 px-3 text-xs disabled:opacity-40">
                      Mark Failed
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Audited Super Admin Override */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-2 text-xs">
              <div className="font-bold text-amber-950">Authorised Super Admin Override (Original School Decision Preserved)</div>
              <input className="input py-1.5 text-xs bg-white" placeholder="Mandatory override reason…" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => adminAction({ action: 'OVERRIDE_APPROVE', registrationId: inspectApp.id, reason: overrideReason })} className="btn-primary bg-emerald-700 hover:bg-emerald-800 py-1.5 px-3 text-xs">
                  Override Approve
                </button>
                <button type="button" disabled={busy} onClick={() => adminAction({ action: 'OVERRIDE_REJECT', registrationId: inspectApp.id, reason: overrideReason })} className="btn-primary bg-rose-600 hover:bg-rose-700 py-1.5 px-3 text-xs">
                  Override Reject &amp; Refund
                </button>
              </div>
            </div>

            {Array.isArray(inspectApp.verificationEvents) && inspectApp.verificationEvents.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-ivory-200 text-[11px]">
                <b className="text-xs uppercase text-imperial-600">Immutable Audit Timeline</b>
                {inspectApp.verificationEvents.map((ev: any) => (
                  <div key={ev.id} className="flex justify-between gap-2 py-1 border-b border-ivory-100">
                    <span><b>{ev.action}</b> {ev.isOverride ? '[OVERRIDE]' : ''} by {ev.actorName} — {ev.remarks}</span>
                    <span className="text-imperial-400 shrink-0">{new Date(ev.createdAt).toLocaleString('en-IN')}</span>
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
