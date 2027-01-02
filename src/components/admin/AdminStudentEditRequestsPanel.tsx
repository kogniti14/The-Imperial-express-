'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { ALL_REQUESTABLE_STUDENT_FIELDS, SCHOOL_EDITABLE_STUDENT_FIELDS, STUDENT_FIELD_LABELS } from '@/lib/student-edit-policy';

export function AdminStudentEditRequestsPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [summary, setSummary] = useState<any>({});
  const [requests, setRequests] = useState<any[]>([]);
  const [schools, setSchools] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [schoolFields, setSchoolFields] = useState<string[]>([...SCHOOL_EDITABLE_STUDENT_FIELDS]);
  const [savingFields, setSavingFields] = useState(false);
  const [editStu, setEditStu] = useState<any>(null);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [editReason, setEditReason] = useState('');
  const [syncRegs, setSyncRegs] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/admin/student-edit-requests?status=${encodeURIComponent(statusFilter)}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setRequests(d.requests || []);
        setSchools(d.schools || []);
        setStudents(d.students || []);
        if (Array.isArray(d.authorizedSchoolFields)) setSchoolFields(d.authorizedSchoolFields);
      } else setErr(d.error || 'Could not load edit requests.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  function openFullEdit(st: any) {
    setEditStu(st);
    const init: Record<string, any> = {};
    for (const f of ALL_REQUESTABLE_STUDENT_FIELDS) {
      const v = st[f];
      init[f] = f === 'dateOfBirth' && v ? new Date(v).toISOString().slice(0, 10) : String(v ?? '');
    }
    setEditForm(init);
    setEditReason('');
    setSyncRegs(true);
    setErr(null);
  }

  async function saveFullEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editStu) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/student-edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'FULL_EDIT',
          studentId: editStu.id,
          updates: editForm,
          reason: editReason || 'Super Admin full profile update',
          syncRegistrations: syncRegs,
        }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Update failed.');
      else {
        setMsg(d.message || 'Student updated.');
        notify?.(d.message || 'Updated');
        setEditStu(null);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveSchoolFields() {
    setSavingFields(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/student-edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'SAVE_SCHOOL_FIELDS', fields: schoolFields }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not save permissions.');
      else setMsg(d.message || 'School-editable fields updated.');
    } finally {
      setSavingFields(false);
    }
  }

  async function reviewReq(requestId: string, action: 'APPROVE' | 'REJECT' | 'UNDER_REVIEW' | 'REQUEST_INFO') {
    const remarks = window.prompt(`Super Admin ${action.toLowerCase().replace(/_/g, ' ')} remarks (optional):`) || '';
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/student-edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, requestId, remarks }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Action failed.');
      else {
        setMsg(d.message || 'Updated.');
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-gold-600" /> Student Edit Requests &amp; Full Edit / School Transfer
          </h2>
          <p className="text-xs text-imperial-600">
            Super Admin holds <b>exclusive full edit access</b> including transferring a student to a different approved school (all changes are fully audit-logged).
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-1.5 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
        {[
          { k: 'ALL', l: 'Total Requests', v: summary.total ?? 0, c: 'text-imperial-950' },
          { k: 'PENDING', l: 'Pending Review', v: summary.pending ?? 0, c: 'text-amber-700' },
          { k: 'PENDING', l: 'School Transfer Req.', v: summary.schoolChangePending ?? 0, c: 'text-rose-700' },
          { k: 'APPROVED', l: 'Approved', v: summary.approved ?? 0, c: 'text-emerald-700' },
          { k: 'REJECTED', l: 'Rejected', v: summary.rejected ?? 0, c: 'text-slate-600' },
        ].map((x) => (
          <button key={x.l} type="button" onClick={() => setStatusFilter(x.k)} className="card p-3 hover:border-gold-400 transition">
            <div className="text-[10px] font-bold uppercase text-imperial-500">{x.l}</div>
            <div className={`text-2xl font-bold tabular-nums ${x.c}`}>{x.v}</div>
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Super Admin Configurable School-Editable Fields */}
      <div className="card p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <b className="text-imperial-950 uppercase tracking-wider text-[11px]">School-Editable Field Permissions</b>
            <p className="text-[11px] text-imperial-500">Choose which student fields School Admins can directly edit. School ID, School Name, Board, Session &amp; Student ID are always permanently locked to Super Admin.</p>
          </div>
          <button type="button" disabled={savingFields} onClick={saveSchoolFields} className="btn-primary py-1.5 px-3 text-xs">
            {savingFields ? 'Saving…' : 'Save Permissions'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {SCHOOL_EDITABLE_STUDENT_FIELDS.map((f) => {
            const on = schoolFields.includes(f);
            return (
              <label key={f} className={`cursor-pointer px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 ${on ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-white border-ivory-300 text-imperial-600'}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => setSchoolFields((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]))}
                  className="accent-emerald-600"
                />
                {STUDENT_FIELD_LABELS[f] || f}
              </label>
            );
          })}
        </div>
      </div>

      {/* Edit Requests Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr><th className="p-3">Request / Student</th><th className="p-3">Changes</th><th className="p-3">Reason</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {requests.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-imperial-500">No edit requests found.</td></tr>}
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="p-3">
                  <div className="font-mono font-bold text-gold-700">{r.requestCode}</div>
                  <div className="font-semibold">{r.studentName} ({r.studentUid})</div>
                  {r.requiresSuperAdmin && <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[9px] font-bold">School / Locked Field</span>}
                </td>
                <td className="p-3">
                  {Object.entries(r.changes || {}).map(([k, v]: [string, any]) => (
                    <div key={k}><b>{STUDENT_FIELD_LABELS[k] || k}:</b> {v.from || '—'} → <b className="text-emerald-700">{v.to}</b></div>
                  ))}
                </td>
                <td className="p-3 text-[11px]">{r.reason}</td>
                <td className="p-3"><span className={r.status === 'APPROVED' ? 'badge-emerald' : r.status === 'REJECTED' ? 'badge-rose' : 'badge-amber'}>{r.status}</span></td>
                <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                  {['PENDING', 'UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED'].includes(r.status) ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => reviewReq(r.id, 'UNDER_REVIEW')} className="btn-outline py-1 px-2 text-[10px]">Review</button>
                      <button type="button" disabled={busy} onClick={() => reviewReq(r.id, 'REQUEST_INFO')} className="btn-outline border-amber-300 text-amber-800 py-1 px-2 text-[10px]">Ask Info</button>
                      <button type="button" disabled={busy} onClick={() => reviewReq(r.id, 'APPROVE')} className="btn-primary bg-emerald-700 hover:bg-emerald-800 py-1 px-2.5 text-[11px]">Approve</button>
                      <button type="button" disabled={busy} onClick={() => reviewReq(r.id, 'REJECT')} className="btn-outline border-rose-300 text-rose-700 py-1 px-2.5 text-[11px]">Reject</button>
                    </>
                  ) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Full Edit / School Transfer Table */}
      <div className="card overflow-x-auto p-0">
        <div className="px-4 py-3 bg-ivory-50 border-b text-xs font-bold uppercase text-imperial-700">Full Direct Edit &amp; School Transfer ({students.length} students)</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr><th className="p-3">Student ID</th><th className="p-3">Name &amp; Class</th><th className="p-3">Current School</th><th className="p-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {students.map((st) => (
              <tr key={st.id}>
                <td className="p-3 font-mono font-bold text-gold-700">{st.studentUid}</td>
                <td className="p-3 font-semibold">{st.fullName} <span className="text-imperial-500 font-normal">• Class {st.currentClass}</span></td>
                <td className="p-3">{st.schoolName || 'Unlinked'}</td>
                <td className="p-3 text-right">
                  <button type="button" onClick={() => openFullEdit(st)} className="btn-primary py-1 px-3 text-[11px]"><Edit3 className="h-3.5 w-3.5" /> Full Edit / Change School</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editStu && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveFullEdit} className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-start border-b pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Super Admin Full Edit — {editStu.fullName}</h3>
                <p className="text-xs text-imperial-500 font-mono">{editStu.studentUid}</p>
              </div>
              <button type="button" onClick={() => setEditStu(null)} className="p-1.5 rounded-lg hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2 bg-amber-50 p-3 rounded-xl border border-amber-200">
                <label className="label">Assigned School (Super Admin Exclusive School Transfer)</label>
                <select className="input py-1.5 bg-white" value={editForm.schoolId || ''} onChange={(e) => setEditForm({ ...editForm, schoolId: e.target.value })}>
                  <option value="">— Unlinked (Individual) —</option>
                  {schools.map((sch) => (
                    <option key={sch.id} value={sch.id}>{sch.schoolName} ({sch.schoolCode})</option>
                  ))}
                </select>
                <label className="flex items-center gap-2 mt-2 text-[11px] text-amber-950">
                  <input type="checkbox" checked={syncRegs} onChange={(e) => setSyncRegs(e.target.checked)} />
                  Also update linked Examination Registrations to the new School ID
                </label>
              </div>
              {ALL_REQUESTABLE_STUDENT_FIELDS.filter((f) => f !== 'schoolId').map((f) => (
                <div key={f}>
                  <label className="label">{STUDENT_FIELD_LABELS[f] || f}</label>
                  <input
                    type={f === 'dateOfBirth' ? 'date' : 'text'}
                    className="input py-1.5"
                    value={editForm[f] ?? ''}
                    onChange={(e) => setEditForm({ ...editForm, [f]: e.target.value })}
                  />
                </div>
              ))}
              <div className="sm:col-span-2">
                <label className="label">Audit Reason *</label>
                <input className="input py-1.5" placeholder="Reason for update / school transfer…" value={editReason} onChange={(e) => setEditReason(e.target.value)} required />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditStu(null)} className="btn-outline py-2 px-4 text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-gold py-2 px-5 text-xs font-bold">{busy ? 'Saving…' : 'Save Full Update'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
