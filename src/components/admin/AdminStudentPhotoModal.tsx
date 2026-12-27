'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { X, CheckCircle2, XCircle, Clock, AlertCircle, History } from 'lucide-react';
import { PassportPhotoUploader } from '@/components/PassportPhotoUploader';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';

export function AdminStudentPhotoModal({
  student,
  onClose,
  onUpdated,
  notify,
}: {
  student: any;
  onClose: () => void;
  onUpdated: () => void;
  notify: (msg: string) => void;
}) {
  const [meta, setMeta] = useState<any>(null);
  const [newPhoto, setNewPhoto] = useState('');
  const [status, setStatus] = useState<'VERIFIED' | 'PENDING' | 'REJECTED'>(
    (student.photoStatus || 'PENDING') as any
  );
  const [remarks, setRemarks] = useState(student.photoRemarks || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    const r = await fetch(`/api/students/${encodeURIComponent(student.studentUid)}/photo?meta=1`, { cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      setMeta(d);
      setStatus((d.photoStatus || 'PENDING') as any);
      setRemarks(d.photoRemarks || '');
    }
  }, [student.studentUid]);

  useEffect(() => { loadMeta(); }, [loadMeta]);

  async function savePhoto() {
    if (!newPhoto) { setErr('Upload a replacement passport photograph first.'); return; }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(student.studentUid)}/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upload',
          photoDataUri: newPhoto,
          photoStatus: status,
          remarks,
          reason: 'Admin panel photograph replacement',
        }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || 'Upload failed.');
      else {
        notify(d.message || 'Photograph updated across all modules!');
        setNewPhoto('');
        await loadMeta();
        onUpdated();
      }
    } finally { setBusy(false); }
  }

  async function updateStatus(nextStatus: 'VERIFIED' | 'PENDING' | 'REJECTED') {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(student.studentUid)}/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_status', photoStatus: nextStatus, remarks }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || 'Status update failed.');
      else {
        notify(d.message);
        await loadMeta();
        onUpdated();
      }
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-gold-300 shadow-2xl w-full max-w-2xl p-6 space-y-5 my-8">
        <div className="flex items-start justify-between gap-3 border-b border-ivory-200 pb-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-gold-700">Centralized Photo Management</div>
            <h3 className="font-serif text-2xl font-bold text-imperial-950">{student.fullName}</h3>
            <div className="font-mono text-xs text-imperial-500">{student.studentUid} · Class {student.currentClass}-{student.section || 'A'}</div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-ivory-200 text-imperial-600"><X className="h-5 w-5" /></button>
        </div>

        {err && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {err}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
          <StudentPhotoAvatar
            studentUid={student.studentUid}
            hasPhoto={meta?.hasPhoto ?? Boolean(student.hasPhoto ?? student.photoUrl)}
            photoUpdatedAt={meta?.photoUpdatedAt ?? student.photoUpdatedAt}
            photoStatus={meta?.photoStatus ?? student.photoStatus}
            name={student.fullName}
            size="xl"
            showStatus
          />
          <div className="flex-1 w-full space-y-3 text-xs">
            <div>
              <label className="label">Verification Remarks (optional)</label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Clear background, verified for Admit Card"
                className="input py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !(meta?.hasPhoto ?? Boolean(student.hasPhoto ?? student.photoUrl))} onClick={() => updateStatus('VERIFIED')} className="rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-3 py-1.5 inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Verify Photo
              </button>
              <button type="button" disabled={busy} onClick={() => updateStatus('PENDING')} className="rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold px-3 py-1.5 inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> Mark Pending
              </button>
              <button type="button" disabled={busy || !(meta?.hasPhoto ?? Boolean(student.hasPhoto ?? student.photoUrl))} onClick={() => updateStatus('REJECTED')} className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold px-3 py-1.5 inline-flex items-center gap-1">
                <XCircle className="h-3.5 w-3.5" /> Reject
              </button>
            </div>
            <p className="text-[11px] text-imperial-500">
              Replacing the photograph below preserves the previous copy inside Photo History and automatically updates Admit Cards, Attendance Sheets, Exam Portal, Results &amp; Student Dashboard.
            </p>
          </div>
        </div>

        <PassportPhotoUploader
          value={newPhoto}
          onChange={setNewPhoto}
          required={false}
          label="Upload Replacement Passport Photograph"
        />

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-outline py-2 px-4 text-xs">Close</button>
          <button type="button" disabled={busy || !newPhoto} onClick={savePhoto} className="btn-gold py-2 px-4 text-xs">
            {busy ? 'Saving…' : 'Save & Replace Photo'}
          </button>
        </div>

        {(meta?.history || []).length > 0 && (
          <div className="border-t border-ivory-200 pt-3 space-y-1.5 text-xs">
            <div className="font-bold text-imperial-800 flex items-center gap-1.5"><History className="h-3.5 w-3.5 text-gold-700" /> Photograph Update History</div>
            {meta.history.map((h: any) => (
              <div key={h.id} className="flex justify-between text-[11px] text-imperial-600 bg-ivory-50 rounded-lg px-3 py-1.5">
                <span><b>{h.status}</b> · {h.reason || '—'} · by {h.changedByName || 'system'}</span>
                <span className="font-mono text-[10px]">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
