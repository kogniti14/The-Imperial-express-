'use client';

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, ExternalLink, FileCheck2, RefreshCw, ShieldAlert, Upload } from 'lucide-react';

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: 'Draft', cls: 'bg-slate-100 text-slate-700' },
  SUBMITTED: { label: 'Submitted', cls: 'bg-sky-100 text-sky-800' },
  PENDING_SCHOOL_VERIFICATION: { label: 'Pending School Verification', cls: 'bg-amber-100 text-amber-800' },
  CORRECTION_REQUIRED: { label: 'Correction Required', cls: 'bg-orange-100 text-orange-800' },
  RESUBMITTED: { label: 'Resubmitted for Verification', cls: 'bg-indigo-100 text-indigo-800' },
  APPROVED_ACTIVE: { label: 'Approved – Active', cls: 'bg-emerald-100 text-emerald-800' },
  REJECTED_BY_SCHOOL: { label: 'Rejected by School', cls: 'bg-rose-100 text-rose-800' },
  REFUND_PENDING: { label: 'Refund Pending', cls: 'bg-amber-100 text-amber-800' },
  REFUND_INITIATED: { label: 'Refund Initiated (24–48h)', cls: 'bg-sky-100 text-sky-800' },
  REFUND_PROCESSING: { label: 'Refund Processing', cls: 'bg-indigo-100 text-indigo-800' },
  REFUND_SUCCESSFUL: { label: 'Refund Successful', cls: 'bg-emerald-100 text-emerald-800' },
  REFUND_FAILED: { label: 'Refund Failed', cls: 'bg-rose-100 text-rose-800' },
};

export function StudentVerificationTracker({
  registrations,
  onUpdated,
}: {
  registrations: any[];
  onUpdated: () => void;
}) {
  const [resubmitId, setResubmitId] = useState<string | null>(null);
  const [fileDataUri, setFileDataUri] = useState('');
  const [fileName, setFileName] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  function pickFile(file: File | undefined) {
    setErr(null);
    if (!file) return;
    if (!['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
      setErr('Only PDF, JPG, JPEG, and PNG files are accepted.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setErr('File size must be under 4 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFileDataUri(String(reader.result || ''));
      setFileName(file.name);
    };
    reader.readAsDataURL(file);
  }

  async function submitCorrection(regId: string) {
    if (!fileDataUri) {
      setErr('Please upload your corrected School ID Card first.');
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch(`/api/student/registrations/${regId}/resubmit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolIdCardDataUri: fileDataUri, schoolIdCardFileName: fileName, note }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not resubmit correction.');
      else {
        setMsg(d.message || 'Resubmitted for school verification.');
        setResubmitId(null);
        setFileDataUri('');
        setFileName('');
        setNote('');
        onUpdated();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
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

      {registrations.length === 0 ? (
        <div className="card p-8 text-center text-sm text-imperial-500">
          No examination registrations yet. Register for an exam to track verification and admit card status here.
        </div>
      ) : (
        registrations.map((r) => {
          const appStatus = r.applicationStatus || (r.status === 'APPROVED' ? 'APPROVED_ACTIVE' : r.status === 'PENDING_SCHOOL_VERIFICATION' ? 'PENDING_SCHOOL_VERIFICATION' : 'DRAFT');
          const badge = STATUS_BADGE[appStatus] || { label: appStatus.replace(/_/g, ' '), cls: 'bg-slate-100 text-slate-700' };
          const rf = r.refundRequests?.[0];

          return (
            <div key={r.id} className="card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-serif text-lg font-bold text-imperial-950">{r.examination?.title}</div>
                  <div className="text-xs text-imperial-500 mt-0.5 space-x-2">
                    <span className="font-mono font-semibold text-gold-700">{r.regNumber}</span>
                    <span>&bull;</span>
                    <span>School: <b>{r.school?.schoolName || r.schoolName || '—'}</b>{r.school?.schoolCode ? ` (${r.school.schoolCode})` : ''}</span>
                    <span>&bull;</span>
                    <span>Applied {new Date(r.submittedAt || r.createdAt).toLocaleDateString('en-IN')}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${badge.cls}`}>{badge.label}</span>
                  <span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : r.paymentStatus === 'REFUNDED' ? 'badge-navy' : 'badge-amber'}>
                    Pay: {r.paymentStatus}
                  </span>
                </div>
              </div>

              {/* Exact workflow status messaging */}
              {r.schoolVerificationStatus === 'PENDING_SCHOOL_VERIFICATION' && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                  <Clock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Your examination registration has been successfully submitted. Your School ID Card and registration details have been forwarded to your school&apos;s portal for verification. Your examination registration will become active after school approval.
                  </span>
                </div>
              )}

              {r.schoolVerificationStatus === 'APPROVED' && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
                  <span>
                    Congratulations! Your school has successfully verified and approved your examination registration. Your examination registration is now active. You can access your examination-related information through your Student Dashboard.
                  </span>
                </div>
              )}

              {r.schoolVerificationStatus === 'CORRECTION_REQUIRED' && (
                <div className="rounded-xl bg-orange-50 border border-orange-200 p-3 text-xs text-orange-900 space-y-2">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-orange-700" />
                    <div>
                      <b>Correction Required by School:</b> {r.correctionNote || r.verificationRemarks}
                    </div>
                  </div>
                  {resubmitId === r.id ? (
                    <div className="bg-white rounded-lg border border-orange-200 p-3 space-y-2.5">
                      <label className="block text-[11px] font-bold text-imperial-900">
                        Upload Corrected School ID Card (PDF/JPG/PNG, max 4 MB)
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          onChange={(e) => pickFile(e.target.files?.[0])}
                          className="block mt-1 text-xs"
                        />
                      </label>
                      {fileName && <div className="text-[11px] text-emerald-700 font-semibold">Selected: {fileName}</div>}
                      <input
                        className="input text-xs py-1.5"
                        placeholder="Optional clarification message for your school…"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button type="button" disabled={busy} onClick={() => submitCorrection(r.id)} className="btn-primary py-1.5 px-3 text-xs">
                          <Upload className="h-3.5 w-3.5" /> {busy ? 'Submitting…' : 'Resubmit for Verification'}
                        </button>
                        <button type="button" onClick={() => setResubmitId(null)} className="btn-outline py-1.5 px-3 text-xs">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setResubmitId(r.id)} className="btn-primary py-1.5 px-3 text-xs">
                      <RefreshCw className="h-3.5 w-3.5" /> Upload Corrected School ID Card
                    </button>
                  )}
                </div>
              )}

              {r.schoolVerificationStatus === 'REJECTED' && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900 space-y-1.5">
                  <div className="font-semibold">
                    Your school has not approved your examination registration. Your application has therefore been rejected. A refund of your examination registration fee has been initiated and is expected to be processed within 24–48 hours.
                  </div>
                  {r.rejectionReason && <div><b>Rejection Reason:</b> {r.rejectionReason}</div>}
                  {rf && (
                    <div className="bg-white/80 rounded-lg border border-rose-200 p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span><b>Refund Ref:</b> <span className="font-mono">{rf.refundRef}</span> &bull; Amount: <b>₹{rf.amount}</b></span>
                      <span className="badge-navy">Refund Status: {rf.status}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Footer links */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ivory-200 text-[11px] text-imperial-600">
                <span>School Verification: <b>{String(r.schoolVerificationStatus || 'NOT_REQUIRED').replace(/_/g, ' ')}</b> &bull; Last updated {new Date(r.updatedAt).toLocaleDateString('en-IN')}</span>
                {r.hasSchoolIdCard && (
                  <a href={r.schoolIdCardUrl} target="_blank" rel="noopener noreferrer" className="text-gold-700 hover:underline font-semibold inline-flex items-center gap-1">
                    <FileCheck2 className="h-3.5 w-3.5" /> View Uploaded School ID Card <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
