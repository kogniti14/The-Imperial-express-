'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';

export function AdminRegistrationsPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<any>({});
  const [schools, setSchools] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [regs, setRegs] = useState<any[]>([]);
  const [sourceFilter, setSourceFilter] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [examFilter, setExamFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [remarks, setRemarks] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (sourceFilter) sp.set('source', sourceFilter);
      if (schoolFilter) sp.set('schoolId', schoolFilter);
      if (examFilter) sp.set('examinationId', examFilter);
      if (classFilter) sp.set('classLevel', classFilter);
      if (statusFilter) sp.set('status', statusFilter);
      if (paymentFilter) sp.set('paymentStatus', paymentFilter);
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/admin/registrations?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setSchools(Array.isArray(d.schools) ? d.schools : []);
        setExams(Array.isArray(d.exams) ? d.exams : []);
        setRegs(Array.isArray(d.registrations) ? d.registrations : []);
      } else {
        setErr(d.error || 'Could not load registrations.');
      }
    } finally {
      setLoading(false);
    }
  }, [sourceFilter, schoolFilter, examFilter, classFilter, statusFilter, paymentFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function updateStatus(registrationId: string, status: string, note?: string) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/admin/registrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationId, status, remarks: note }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Could not update registration.');
        return;
      }
      notify?.(`Registration updated to ${status}`);
      setSelected(null);
      setRemarks('');
      await load();
    } finally {
      setBusy(false);
    }
  }

  function sourceBadge(src: string) {
    if (src === 'SCHOOL_PORTAL') {
      return <span className="inline-flex rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10px] font-bold">School Portal</span>;
    }
    if (src === 'SUPER_ADMIN_PORTAL') {
      return <span className="inline-flex rounded-full bg-purple-100 text-purple-900 border border-purple-300 px-2 py-0.5 text-[10px] font-bold">Super Admin</span>;
    }
    return <span className="inline-flex rounded-full bg-sky-100 text-sky-900 border border-sky-300 px-2 py-0.5 text-[10px] font-bold">Student Portal</span>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Examination Registration Management</h2>
          <p className="text-xs text-imperial-600">Track student-initiated, school-initiated, and Super Admin registrations with full audit history.</p>
        </div>
        <button type="button" onClick={load} className="btn-outline text-xs inline-flex items-center gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {/* Clickable KPI Source Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Total Regs', val: summary.total ?? 0, onClick: () => { setSourceFilter(''); setPaymentFilter(''); } },
          { label: 'Student Portal', val: summary.studentPortal ?? 0, onClick: () => setSourceFilter('STUDENT_PORTAL') },
          { label: 'School Portal', val: summary.schoolPortal ?? 0, onClick: () => setSourceFilter('SCHOOL_PORTAL') },
          { label: 'Super Admin', val: summary.superAdminPortal ?? 0, onClick: () => setSourceFilter('SUPER_ADMIN_PORTAL') },
          { label: 'Paid', val: summary.paid ?? 0, onClick: () => setPaymentFilter('PAID') },
          { label: 'Unpaid / Pending', val: summary.unpaid ?? 0, onClick: () => setPaymentFilter('UNPAID') },
        ].map((k) => (
          <button key={k.label} type="button" onClick={k.onClick} className="card p-3 text-left hover:border-gold-400 transition cursor-pointer">
            <div className="text-[10px] font-bold uppercase text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-wrap gap-2.5 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className="input pl-9 text-xs" placeholder="Search Reg No, Student Name, Student ID, School, Initiator…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto text-xs" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
          <option value="">All Sources</option>
          <option value="STUDENT_PORTAL">Student Portal</option>
          <option value="SCHOOL_PORTAL">School Portal</option>
          <option value="SUPER_ADMIN_PORTAL">Super Admin</option>
        </select>
        <select className="input w-auto text-xs max-w-[180px]" value={schoolFilter} onChange={(e) => setSchoolFilter(e.target.value)}>
          <option value="">All Schools</option>
          {schools.map((sc) => <option key={sc.id} value={sc.id}>{sc.schoolName}</option>)}
        </select>
        <select className="input w-auto text-xs max-w-[180px]" value={examFilter} onChange={(e) => setExamFilter(e.target.value)}>
          <option value="">All Exams</option>
          {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.shortTitle}</option>)}
        </select>
        <select className="input w-auto text-xs" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
          <option value="">All Classes</option>
          {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => <option key={c} value={c}>Class {c}</option>)}
        </select>
        <select className="input w-auto text-xs" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="PENDING_PAYMENT">Pending Payment</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="HOLD">Hold</option>
          <option value="REJECTED">Rejected</option>
        </select>
        <select className="input w-auto text-xs" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)}>
          <option value="">All Payment</option>
          <option value="PAID">Paid</option>
          <option value="UNPAID">Unpaid</option>
          <option value="REFUNDED">Refunded</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase text-[10px]">
            <tr>
              <th className="px-4 py-3">Reg. No.</th>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Examination</th>
              <th className="px-4 py-3">Source &amp; Initiator</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Workflow</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-imperial-500">Loading registrations…</td></tr>
            ) : regs.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-imperial-500">No registrations match your filters.</td></tr>
            ) : (
              regs.map((r) => (
                <tr key={r.id} className="hover:bg-ivory-50">
                  <td className="px-4 py-3 font-mono font-bold text-[11px]">{r.regNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-imperial-950">{r.student?.fullName}</div>
                    <div className="font-mono text-[10px] text-gold-700">{r.student?.studentUid}</div>
                    <div className="text-[10px] text-imperial-500">{r.school?.schoolName || r.student?.schoolName} • Class {r.classLevel}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{r.examination?.shortTitle}</div>
                    <div className="text-[10px] text-imperial-500">{formatCurrency(r.finalFee)}</div>
                  </td>
                  <td className="px-4 py-3 space-y-0.5">
                    <div>{sourceBadge(r.registrationSource)}</div>
                    <div className="text-[10px] text-imperial-600">{r.initiatedByName}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-amber'}>{r.paymentStatus}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="badge-navy">{r.status}</span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap font-bold">
                    <button onClick={() => updateStatus(r.id, 'APPROVED')} className="text-emerald-700 hover:underline">Approve</button>
                    <button onClick={() => updateStatus(r.id, 'HOLD')} className="text-amber-700 hover:underline">Hold</button>
                    <button onClick={() => updateStatus(r.id, 'REJECTED')} className="text-rose-700 hover:underline">Reject</button>
                    <button onClick={() => { setSelected(r); setRemarks(r.remarks || ''); }} className="text-imperial-700 hover:underline inline-flex items-center gap-0.5">
                      <Eye className="h-3 w-3" /> History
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
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">{selected.regNumber}</h3>
                <div className="text-imperial-500">{selected.student?.fullName} ({selected.student?.studentUid}) • {selected.examination?.title}</div>
              </div>
              <button onClick={() => setSelected(null)} className="p-1"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-2 bg-ivory-50 p-3 rounded-xl border border-ivory-200">
              <div>Source: {sourceBadge(selected.registrationSource)}</div>
              <div>Initiated By: <b>{selected.initiatedByName} ({selected.initiatedByRole})</b></div>
              <div>School: <b>{selected.school?.schoolName || selected.student?.schoolName}</b></div>
              <div>Submitted: <b>{formatDate(selected.submittedAt)}</b></div>
              <div>Payment Status: <b>{selected.paymentStatus}</b></div>
              <div>Status: <b>{selected.status}</b></div>
            </div>
            <div>
              <label className="label text-xs">Admin Remarks</label>
              <input className="input text-xs" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional note…" />
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              <button disabled={busy} onClick={() => updateStatus(selected.id, 'HOLD', remarks)} className="btn-outline text-xs">Hold</button>
              <button disabled={busy} onClick={() => updateStatus(selected.id, 'REJECTED', remarks)} className="rounded-lg bg-rose-600 text-white px-3 py-2 text-xs font-bold">Reject</button>
              <button disabled={busy} onClick={() => updateStatus(selected.id, 'APPROVED', remarks)} className="rounded-lg bg-emerald-700 text-white px-3 py-2 text-xs font-bold inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Approve</button>
            </div>
            <div className="border-t border-ivory-200 pt-3">
              <div className="text-[11px] font-bold uppercase text-imperial-500 mb-2">Immutable Audit History</div>
              {selected.events?.length ? (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {selected.events.map((ev: any) => (
                    <div key={ev.id} className="rounded-lg bg-ivory-50 border border-ivory-200 p-2.5 flex justify-between gap-2">
                      <div>
                        <b>{ev.action}</b> • {ev.actorName} ({ev.actorRole})
                        {ev.remarks && <div className="text-imperial-600 mt-0.5">{ev.remarks}</div>}
                      </div>
                      <span className="font-mono text-[10px] text-imperial-400">{formatDate(ev.createdAt)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-imperial-400">No events logged yet.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
