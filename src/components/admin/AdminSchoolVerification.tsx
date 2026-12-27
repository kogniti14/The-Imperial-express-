'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2, XCircle, Clock, AlertCircle, FileText, Download,
  Camera, ShieldCheck, History, ExternalLink,
} from 'lucide-react';
import { SCHOOL_STATUS_META } from '@/lib/school-validation';

const STATUS_BUTTONS = [
  { key: 'UNDER_REVIEW', label: 'Under Review', cls: 'bg-imperial-700 hover:bg-imperial-800 text-white' },
  { key: 'APPROVED', label: 'Verify & Approve', cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
  { key: 'ADDITIONAL_DOCS_REQUIRED', label: 'Request Docs', cls: 'bg-amber-500 hover:bg-amber-600 text-white' },
  { key: 'REJECTED', label: 'Reject', cls: 'bg-rose-600 hover:bg-rose-700 text-white' },
  { key: 'SUSPENDED', label: 'Suspend', cls: 'bg-slate-700 hover:bg-slate-800 text-white' },
];

export function AdminSchoolVerification({
  schoolId,
  notify,
  onStatusChanged,
}: {
  schoolId: string;
  notify: (m: string) => void;
  onStatusChanged?: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}/verification`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error || 'Could not load verification details.');
      else {
        setData(json);
        setRemarks(json.school?.remarks || '');
      }
    } catch {
      setError('Network error loading verification data.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => { load(); }, [load]);

  async function act(payload: Record<string, any>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/schools/${schoolId}/verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error || 'Action failed.');
      else {
        notify(json.message || 'Updated successfully.');
        await load();
        onStatusChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function logoAct(action: 'approve' | 'reject' | 'request_correction') {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/schools/${encodeURIComponent(schoolId)}/logo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          remarks:
            remarks.trim() ||
            (action === 'approve'
              ? 'Official school logo verified during registration review.'
              : action === 'request_correction'
                ? 'Please upload a clearer transparent PNG official school logo.'
                : 'Incorrect or unclear school logo.'),
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error || 'Logo action failed.');
      else {
        notify(json.message || 'School logo status updated.');
        await load();
        onStatusChanged?.();
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <div className="card p-8 text-center text-xs text-imperial-500">Loading school verification package…</div>;
  if (!data?.school) return <div className="card p-6 text-xs text-rose-700">{error || 'School not found.'}</div>;

  const s = data.school;
  const stMeta = SCHOOL_STATUS_META[s.status] || { label: s.status, badge: 'badge-navy' };

  return (
    <div className="space-y-5 text-xs">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Institutional Verification Summary */}
      <div className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ivory-200 pb-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-gold-700">Institutional Profile &amp; UDISE Review</div>
            <h3 className="font-serif text-2xl font-bold text-imperial-950">{s.schoolName}</h3>
            <div className="text-imperial-500 font-mono text-[11px] mt-0.5">
              School Code: <b className="text-imperial-950">{s.schoolCode}</b> · UDISE: <b className="text-imperial-950">{s.udiseCode || 'Not Provided (Legacy)'}</b> · Reg Code: <b className="text-imperial-950">{s.registrationCode || 'Not Provided'}</b>
            </div>
          </div>
          <span className={stMeta.badge}>{stMeta.label}</span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-ivory-50 rounded-xl p-4 border border-ivory-200 text-[11px]">
          <div><span className="text-imperial-500 block">Category / Management</span><b>{s.schoolCategory || '—'} / {s.managementType || '—'}</b></div>
          <div><span className="text-imperial-500 block">Board / Affiliation No.</span><b>{s.schoolBoard} {s.affiliationNumber ? `(${s.affiliationNumber})` : ''}</b></div>
          <div><span className="text-imperial-500 block">Year Established / Strength</span><b>{s.yearEstablished || '—'} · {s.totalStudentStrength} students</b></div>
          <div className="sm:col-span-2 lg:col-span-3"><span className="text-imperial-500 block">Full Address</span><b>{s.schoolAddress}{s.block ? `, Block ${s.block}` : ''}, {s.city}, {s.district}, {s.state} - {s.pinCode}</b></div>
          <div><span className="text-imperial-500 block">Principal / Headmaster</span><b>{s.principalName}</b> {s.principalContact ? `(${s.principalContact})` : ''}</div>
          <div><span className="text-imperial-500 block">Coordinator</span><b>{s.coordinatorName || s.user?.name || '—'}</b> {s.coordinatorContact ? `(${s.coordinatorContact})` : ''}</div>
          <div><span className="text-imperial-500 block">Official Email / Contact</span><b>{s.schoolEmail} · {s.schoolContactNumber}</b></div>
          <div><span className="text-imperial-500 block">Coordinator Email</span><b>{s.coordinatorEmail || s.user?.email || '—'}</b></div>
          <div><span className="text-imperial-500 block">Verified By / Date</span><b>{s.verifiedByName || '—'} {s.verifiedAt ? `(${new Date(s.verifiedAt).toLocaleDateString('en-IN')})` : ''}</b></div>
          <div><span className="text-imperial-500 block">Students / Registrations / Teachers</span><b>{s._count?.students || 0} / {s._count?.registrations || 0} / {s._count?.teachers || 0}</b></div>
        </div>

        {(data.classBreakdown || []).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {data.classBreakdown.map((c: any) => (
              <span key={c.classLevel} className="badge-navy">Class {c.classLevel}: {c.count}</span>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-gold-200 bg-ivory-50 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {s.hasLogo ? (
              <button
                type="button"
                onClick={() => setLightboxUrl(`/api/schools/${encodeURIComponent(schoolId)}/logo?mode=preview&v=${s.logoVersion || 0}`)}
                className="h-16 w-16 rounded-xl border-2 border-gold-300 bg-white p-1 overflow-hidden shrink-0 hover:scale-105 transition"
                title="Preview official school logo"
              >
                <img
                  src={`/api/schools/${encodeURIComponent(schoolId)}/logo?mode=preview&v=${s.logoVersion || 0}`}
                  alt={`${s.schoolName} logo`}
                  className="h-full w-full object-contain"
                />
              </button>
            ) : (
              <div className="h-16 w-16 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 flex items-center justify-center text-[9px] font-bold text-amber-800 text-center px-1 shrink-0">
                School Logo Pending
              </div>
            )}
            <div className="text-[11px] space-y-0.5">
              <div className="font-bold text-imperial-950 flex items-center gap-2">
                <span>Official School Logo (Dual Branding)</span>
                {s.hasLogo && s.logoStatus === 'APPROVED' ? (
                  <span className="badge-emerald text-[9px]">APPROVED v{s.logoVersion || 1}</span>
                ) : s.hasLogo && s.logoStatus === 'REJECTED' ? (
                  <span className="badge-rose text-[9px]">REJECTED</span>
                ) : (
                  <span className="badge-amber text-[9px]">School Logo Pending</span>
                )}
              </div>
              <div className="text-imperial-600">
                {s.hasLogo
                  ? `Uploaded${s.logoUploadedAt ? ` on ${new Date(s.logoUploadedAt).toLocaleDateString('en-IN')}` : ''}. Verify before approving dual-branded certificates.`
                  : 'Legacy school without an uploaded logo. Request upload before issuing dual-branded documents.'}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.hasLogo && (
              <>
                <button type="button" disabled={busy} onClick={() => logoAct('approve')} className="btn-primary py-1.5 px-3 text-[11px] bg-emerald-600 hover:bg-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve Logo
                </button>
                <button type="button" disabled={busy} onClick={() => logoAct('reject')} className="btn-outline py-1.5 px-3 text-[11px] text-rose-700 border-rose-300 hover:bg-rose-50">
                  <XCircle className="h-3.5 w-3.5" /> Reject Logo
                </button>
              </>
            )}
            <button type="button" disabled={busy} onClick={() => logoAct('request_correction')} className="btn-outline py-1.5 px-3 text-[11px] text-amber-800 border-amber-300 hover:bg-amber-50">
              Request Corrected Logo
            </button>
          </div>
        </div>

        <div className="rounded-lg bg-gold-50/70 border border-gold-200 px-3 py-2 text-[11px] text-imperial-700 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-gold-700 shrink-0" />
          <span>UDISE Code is validated for 11-digit format and uniqueness only. Verify authenticity manually against submitted documents before approving.</span>
        </div>

        {/* Status Transition Controls */}
        <div className="space-y-2.5 pt-2 border-t border-ivory-200">
          <label className="label">Internal Verification Remarks</label>
          <input
            type="text"
            className="input py-2 text-xs"
            placeholder="e.g. Recognition certificate and front/classroom photos verified."
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {STATUS_BUTTONS.map((btn) => (
              <button
                key={btn.key}
                type="button"
                disabled={busy}
                onClick={() => act({ action: 'set_status', status: btn.key, remarks })}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${btn.cls}`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* School Infrastructure Photographs Gallery */}
      <div className="card space-y-3">
        <div className="flex items-center gap-2">
          <Camera className="h-5 w-5 text-gold-700" />
          <h4 className="font-serif text-xl font-bold text-imperial-950">School Infrastructure Photographs ({(s.photos || []).length})</h4>
        </div>
        {(s.photos || []).length === 0 ? (
          <p className="text-imperial-500 py-4 text-center">No infrastructure photographs uploaded (legacy school record).</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {s.photos.map((p: any) => {
              const imgUrl = `/api/admin/schools/${schoolId}/media?type=photo&mediaId=${p.id}`;
              return (
                <div key={p.id} className="rounded-xl border border-ivory-300 bg-ivory-50/50 p-3 space-y-2">
                  <button type="button" onClick={() => setLightboxUrl(imgUrl)} className="block w-full overflow-hidden rounded-lg border border-ivory-300 bg-white">
                    <img src={imgUrl} alt={p.label} loading="lazy" className="w-full h-36 object-cover hover:scale-105 transition" />
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-imperial-950 truncate">{p.label}</span>
                    <span className={p.status === 'VERIFIED' ? 'badge-emerald text-[9px]' : p.status === 'REJECTED' ? 'badge-rose text-[9px]' : 'badge-amber text-[9px]'}>{p.status}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button type="button" disabled={busy} onClick={() => act({ action: 'verify_photo', photoId: p.id, status: 'VERIFIED' })} className="btn-outline flex-1 py-1 text-[10px] text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> Verify
                    </button>
                    <button type="button" disabled={busy} onClick={() => act({ action: 'verify_photo', photoId: p.id, status: 'REJECTED' })} className="btn-outline flex-1 py-1 text-[10px] text-rose-700">
                      <XCircle className="h-3 w-3" /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Private Verification Documents */}
      <div className="card space-y-3">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-gold-700" />
          <h4 className="font-serif text-xl font-bold text-imperial-950">Verification Documents ({(s.documents || []).length})</h4>
        </div>
        {(s.documents || []).length === 0 ? (
          <p className="text-imperial-500 py-4 text-center">No verification documents uploaded (legacy school record).</p>
        ) : (
          <div className="space-y-2">
            {s.documents.map((d: any) => {
              const viewUrl = `/api/admin/schools/${schoolId}/media?type=doc&mediaId=${d.id}`;
              const dlUrl = `${viewUrl}&download=1`;
              return (
                <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ivory-200 bg-ivory-50/70 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="font-bold text-imperial-950">{d.label}</div>
                    <div className="text-[10px] text-imperial-500 font-mono truncate">{d.fileName} · {Math.round(d.sizeBytes / 1024)} KB</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={d.status === 'VERIFIED' ? 'badge-emerald text-[9px]' : d.status === 'REJECTED' ? 'badge-rose text-[9px]' : 'badge-amber text-[9px]'}>{d.status}</span>
                    <a href={viewUrl} target="_blank" rel="noreferrer" className="btn-outline py-1 px-2 text-[10px] inline-flex items-center gap-1"><ExternalLink className="h-3 w-3" /> View</a>
                    <a href={dlUrl} className="btn-outline py-1 px-2 text-[10px] inline-flex items-center gap-1"><Download className="h-3 w-3" /> Download</a>
                    <button type="button" disabled={busy} onClick={() => act({ action: 'verify_document', docId: d.id, status: 'VERIFIED' })} className="btn-outline py-1 px-2 text-[10px] text-emerald-700">Verify</button>
                    <button type="button" disabled={busy} onClick={() => act({ action: 'verify_document', docId: d.id, status: 'REJECTED' })} className="btn-outline py-1 px-2 text-[10px] text-rose-700">Reject</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Verification History */}
      <div className="card space-y-2.5">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-gold-700" />
          <h4 className="font-serif text-xl font-bold text-imperial-950">Verification &amp; Approval History</h4>
        </div>
        {(s.verificationHistory || []).length === 0 ? (
          <p className="text-imperial-500 py-2">No verification history logged yet.</p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {s.verificationHistory.map((h: any) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ivory-50 border border-ivory-200 px-3 py-2 text-[11px]">
                <div>
                  <span className="font-bold text-imperial-950">{h.previousStatus ? `${h.previousStatus} → ` : ''}{h.newStatus}</span>
                  {h.remarks && <span className="text-imperial-600 ml-2">· {h.remarks}</span>}
                  <div className="text-[10px] text-imperial-400">by {h.actorName || 'system'}</div>
                </div>
                <span className="text-[10px] font-mono text-imperial-500">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {lightboxUrl && (
        <div onClick={() => setLightboxUrl(null)} className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 cursor-zoom-out">
          <img src={lightboxUrl} alt="School infrastructure full view" className="max-w-full max-h-[90vh] rounded-xl shadow-2xl border-2 border-white" />
        </div>
      )}
    </div>
  );
}
