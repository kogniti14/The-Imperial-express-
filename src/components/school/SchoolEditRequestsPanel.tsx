'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, Lock, RefreshCw, X } from 'lucide-react';
import { SCHOOL_EDITABLE_STUDENT_FIELDS, STUDENT_FIELD_LABELS } from '@/lib/student-edit-policy';

export function SchoolEditRequestsPanel({ students, onChanged }: { students: any[]; onChanged?: () => void }) {
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editStu, setEditStu] = useState<any>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/school/edit-requests', { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) setRequests(d.requests || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openEdit(st: any) {
    setEditStu(st);
    const init: Record<string, string> = {};
    for (const f of SCHOOL_EDITABLE_STUDENT_FIELDS) {
      const v = st[f];
      init[f] = f === 'dateOfBirth' && v ? new Date(v).toISOString().slice(0, 10) : String(v ?? '');
    }
    setEditForm(init);
    setErr(null);
  }

  async function saveDirectEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editStu) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/school/edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DIRECT_EDIT', studentId: editStu.id, updates: editForm }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Update failed.');
      else {
        setMsg(d.message || 'Student updated.');
        setEditStu(null);
        onChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function reviewReq(requestId: string, action: 'APPROVE' | 'REJECT') {
    const remarks = window.prompt(`${action === 'REJECT' ? 'Rejection' : 'Approval'} remarks (optional):`) || '';
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/school/edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, requestId, remarks }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Action failed.');
      else {
        setMsg(d.message || 'Updated.');
        await load();
        onChanged?.();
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
            <Edit3 className="h-6 w-6 text-gold-600" /> Student Detail Edits &amp; Edit Requests
          </h2>
          <p className="text-xs text-imperial-600">
            Update permitted details of your school&apos;s students or review non-school edit requests. <b>School transfer, board &amp; session changes are locked to Super Admin only.</b>
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-1.5 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Edit Requests Queue */}
      <div className="card overflow-x-auto p-0">
        <div className="px-4 py-3 bg-ivory-50 border-b text-xs font-bold uppercase text-imperial-700">Student Edit Requests ({requests.length})</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr>
              <th className="p-3">Request / Student</th>
              <th className="p-3">Requested Changes</th>
              <th className="p-3">Reason</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {requests.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-imperial-500">No student edit requests yet.</td></tr>}
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="p-3">
                  <div className="font-mono font-bold text-gold-700">{r.requestCode}</div>
                  <div className="font-semibold">{r.studentName} ({r.studentUid})</div>
                </td>
                <td className="p-3">
                  {Object.entries(r.changes || {}).map(([k, v]: [string, any]) => (
                    <div key={k}><b>{STUDENT_FIELD_LABELS[k] || k}:</b> {v.from || '—'} → <b className="text-emerald-700">{v.to}</b></div>
                  ))}
                </td>
                <td className="p-3 text-[11px]">{r.reason}</td>
                <td className="p-3"><span className={r.status === 'APPROVED' ? 'badge-emerald' : r.status === 'REJECTED' ? 'badge-rose' : 'badge-amber'}>{r.status}</span></td>
                <td className="p-3 text-right whitespace-nowrap space-x-2">
                  {r.requiresSuperAdmin ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                      <Lock className="h-3 w-3" /> Super Admin Only
                    </span>
                  ) : r.status === 'PENDING' ? (
                    <>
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

      {/* Limited Direct Edit Student Picker */}
      <div className="card overflow-x-auto p-0">
        <div className="px-4 py-3 bg-ivory-50 border-b text-xs font-bold uppercase text-imperial-700">Direct Limited Edit — Your School&apos;s Students ({students.length})</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase">
            <tr><th className="p-3">Student ID</th><th className="p-3">Name</th><th className="p-3">Class</th><th className="p-3">Parent Mobile</th><th className="p-3 text-right">Edit</th></tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {students.map((st) => (
              <tr key={st.id}>
                <td className="p-3 font-mono font-bold text-gold-700">{st.studentUid}</td>
                <td className="p-3 font-semibold">{st.fullName}</td>
                <td className="p-3">Class {st.currentClass}-{st.section || 'A'}</td>
                <td className="p-3">{st.parentMobile}</td>
                <td className="p-3 text-right">
                  <button type="button" onClick={() => openEdit(st)} className="btn-outline py-1 px-3 text-[11px]"><Edit3 className="h-3.5 w-3.5" /> Edit Permitted Fields</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editStu && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveDirectEdit} className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-start border-b pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Edit Student (School Limited Access)</h3>
                <p className="text-xs text-imperial-500 font-mono">{editStu.studentUid} &bull; School locked: {editStu.schoolName}</p>
              </div>
              <button type="button" onClick={() => setEditStu(null)} className="p-1.5 rounded-lg hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 shrink-0" /> Assigned School, Student ID, Board &amp; Session can only be changed by Super Admin.
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {SCHOOL_EDITABLE_STUDENT_FIELDS.map((f) => (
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
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditStu(null)} className="btn-outline py-2 px-4 text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-gold py-2 px-5 text-xs font-bold">{busy ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
