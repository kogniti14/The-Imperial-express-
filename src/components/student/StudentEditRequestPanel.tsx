'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, Lock, RefreshCw, Send } from 'lucide-react';
import { ALL_REQUESTABLE_STUDENT_FIELDS, STUDENT_FIELD_LABELS } from '@/lib/student-edit-policy';

export function StudentEditRequestPanel({ student }: { student: any }) {
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [field, setField] = useState<string>('fullName');
  const [newVal, setNewVal] = useState('');
  const [reason, setReason] = useState('');
  const [docDataUri, setDocDataUri] = useState('');
  const [docName, setDocName] = useState('');
  const [schools, setSchools] = useState<Array<{ id: string; schoolCode: string; schoolName: string }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/schools/search?q=&limit=50')
      .then((r) => r.json())
      .then((d) => setSchools((d.schools || []).filter((s: any) => s.source === 'SCHOOL')))
      .catch(() => {});
  }, []);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/student/edit-requests', { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) setRequests(d.requests || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isSuperAdminOnly = ['schoolId', 'schoolName', 'board', 'academicSession'].includes(field);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    if (!newVal.trim()) {
      setErr('Enter the corrected new value.');
      return;
    }
    if (reason.trim().length < 5) {
      setErr('Enter a clear reason for this edit request.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/student/edit-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          changes: { [field]: newVal.trim() },
          reason: reason.trim(),
          supportingDocDataUri: docDataUri || undefined,
          supportingDocName: docName || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not submit request.');
      else {
        setMsg(d.message || 'Edit request submitted.');
        setNewVal('');
        setReason('');
        setDocDataUri('');
        setDocName('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-200 pb-3">
        <div>
          <h3 className="font-serif text-xl font-bold text-imperial-950 flex items-center gap-2">
            <Edit3 className="h-5 w-5 text-gold-600" /> Request Profile Detail Correction
          </h3>
          <p className="text-xs text-imperial-600">
            For data integrity, students cannot overwrite verified details directly. Submit an edit request here — school-approved fields go to your School, while <b>School Change / Board / Session</b> goes exclusively to Super Admin.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-1 px-2.5 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      <form onSubmit={submit} className="grid sm:grid-cols-2 gap-3 bg-ivory-50 p-4 rounded-xl border border-ivory-200 text-xs">
        <div>
          <label className="label">Field to Update</label>
          <select className="input py-1.5 bg-white" value={field} onChange={(e) => setField(e.target.value)}>
            {ALL_REQUESTABLE_STUDENT_FIELDS.map((f) => (
              <option key={f} value={f}>{STUDENT_FIELD_LABELS[f] || f}</option>
            ))}
          </select>
          {isSuperAdminOnly && (
            <div className="text-[10px] text-amber-800 font-semibold mt-1 flex items-center gap-1">
              <Lock className="h-3 w-3" /> Super Admin Approval Only
            </div>
          )}
        </div>
        <div>
          <label className="label">Current Value</label>
          <input
            className="input py-1.5 bg-ivory-100 text-imperial-600"
            readOnly
            value={String(student?.[field] ?? '—').slice(0, 100)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Proposed New Value *</label>
          {field === 'schoolId' && schools.length > 0 ? (
            <select className="input py-1.5 bg-white" value={newVal} onChange={(e) => setNewVal(e.target.value)} required>
              <option value="">— Select target approved school —</option>
              {schools.map((sch) => (
                <option key={sch.id} value={sch.id}>{sch.schoolName} ({sch.schoolCode})</option>
              ))}
            </select>
          ) : (
            <input
              className="input py-1.5 bg-white"
              type={field === 'dateOfBirth' ? 'date' : 'text'}
              placeholder={field === 'schoolId' ? 'Enter target School Code (e.g. IE-SCH-26-902142)' : `Enter corrected ${STUDENT_FIELD_LABELS[field] || field}`}
              value={newVal}
              onChange={(e) => setNewVal(e.target.value)}
              required
            />
          )}
        </div>
        <div className="sm:col-span-2">
          <label className="label">Supporting Document (Optional — PDF / JPG / PNG, max 3 MB)</label>
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            className="text-xs"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 3 * 1024 * 1024) { setErr('Document must be under 3 MB.'); return; }
              const reader = new FileReader();
              reader.onload = () => { setDocDataUri(String(reader.result || '')); setDocName(f.name); };
              reader.readAsDataURL(f);
            }}
          />
          {docName && <div className="text-[10px] text-emerald-700 font-semibold mt-0.5">Attached: {docName}</div>}
        </div>
        <div className="sm:col-span-2">
          <label className="label">Reason for Change *</label>
          <input
            className="input py-1.5 bg-white"
            placeholder="Explain why this detail needs to be corrected…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy} className="btn-gold py-2 px-5 text-xs font-bold">
            <Send className="h-3.5 w-3.5" /> {busy ? 'Submitting…' : 'Submit Edit Request'}
          </button>
        </div>
      </form>

      {/* Request History */}
      <div className="space-y-2">
        <div className="text-xs font-bold uppercase text-imperial-600">My Submitted Edit Requests ({requests.length})</div>
        {requests.length === 0 ? (
          <div className="text-xs text-imperial-500 py-3">No edit requests submitted yet.</div>
        ) : (
          <div className="divide-y divide-ivory-200 text-xs border rounded-xl overflow-hidden">
            {requests.map((r) => (
              <div key={r.id} className="p-3 bg-white flex flex-wrap justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-mono font-bold text-gold-700">
                    {r.requestCode}{' '}
                    {r.requiresSuperAdmin && <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-sans text-[9px] font-bold">Super Admin Only</span>}
                  </div>
                  <div className="text-imperial-800">
                    {Object.entries(r.changes || {}).map(([k, v]: [string, any]) => (
                      <div key={k}><b>{STUDENT_FIELD_LABELS[k] || k}:</b> {v.from || '—'} → <b className="text-emerald-700">{v.to}</b></div>
                    ))}
                  </div>
                  <div className="text-[10px] text-imperial-500">Reason: {r.reason}{r.reviewerRemarks ? ` • Remarks: ${r.reviewerRemarks}` : ''}</div>
                </div>
                <div className="text-right space-y-1">
                  <span className={r.status === 'APPROVED' ? 'badge-emerald' : r.status === 'REJECTED' ? 'badge-rose' : 'badge-amber'}>{r.status}</span>
                  <div className="text-[10px] text-imperial-400">{new Date(r.createdAt).toLocaleDateString('en-IN')}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
