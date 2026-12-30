'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck, ShieldAlert, CheckCircle2, XCircle, History,
  Building2, AlertTriangle, RefreshCw, Upload,
} from 'lucide-react';
import { SchoolLogoUploader } from '@/components/SchoolLogoUploader';
import { ALLOWED_COLLABORATION_ATTRIBUTIONS, DEFAULT_COLLABORATION_ATTRIBUTION } from '@/lib/collaboration-branding';

export function AdminSchoolLogoPanel({
  notify,
  focusSchoolId,
  onUpdated,
}: {
  notify: (m: string) => void;
  focusSchoolId?: string;
  onUpdated?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [schools, setSchools] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [mismatches, setMismatches] = useState<any[]>([]);
  const [activeSchoolId, setActiveSchoolId] = useState<string>(focusSchoolId || '');
  const [detail, setDetail] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [uploadUri, setUploadUri] = useState('');
  const [reason, setReason] = useState('');
  const [autoApprove, setAutoApprove] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attribution, setAttribution] = useState<string>(DEFAULT_COLLABORATION_ATTRIBUTION);
  const [savingAttr, setSavingAttr] = useState(false);

  useEffect(() => {
    fetch('/api/admin/branding/attribution', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.attribution) setAttribution(d.attribution); })
      .catch(() => {});
  }, []);

  async function saveAttribution() {
    setSavingAttr(true);
    try {
      const r = await fetch('/api/admin/branding/attribution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attribution }),
      });
      const d = await r.json();
      if (r.ok) notify(`Official collaboration attribution updated to "${d.attribution}".`);
      else setError(d.error || 'Could not save attribution wording.');
    } finally {
      setSavingAttr(false);
    }
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/schools/branding', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error || 'Unable to load dual branding data.');
      else {
        setSchools(json.schools || []);
        setSummary(json.summary || {});
        setMismatches(json.mismatches || []);
      }
    } catch {
      setError('Network error loading branding mappings.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (sid: string) => {
    if (!sid) { setDetail(null); setHistory([]); return; }
    const res = await fetch(`/api/admin/schools/branding?schoolId=${encodeURIComponent(sid)}`, { cache: 'no-store' });
    const json = await res.json();
    if (res.ok) {
      setDetail(json.school);
      setHistory(json.history || []);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (focusSchoolId) {
      setActiveSchoolId(focusSchoolId);
    }
  }, [focusSchoolId]);

  useEffect(() => {
    if (activeSchoolId) loadDetail(activeSchoolId);
  }, [activeSchoolId, loadDetail]);

  async function postLogoAction(sid: string, payload: Record<string, any>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/schools/${encodeURIComponent(sid)}/logo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Logo action failed.');
        return;
      }
      notify(json.message || 'School logo updated.');
      setUploadUri('');
      setReason('');
      await Promise.all([loadAll(), loadDetail(sid)]);
      onUpdated?.();
    } catch {
      setError('Network error updating school logo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 text-xs">
      {/* Global Collaboration Attribution Control */}
      <div className="card p-4 border-gold-300 bg-ivory-100/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-gold-700">Official Dual-Branding Standard</div>
            <h3 className="font-serif text-base font-bold text-imperial-950">Collaboration Attribution Wording (All PDFs &amp; Website Headers)</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select className="input py-1.5 text-xs w-auto" value={attribution} onChange={(e) => setAttribution(e.target.value)}>
              {ALLOWED_COLLABORATION_ATTRIBUTIONS.map((lbl) => (
                <option key={lbl} value={lbl}>{lbl}</option>
              ))}
            </select>
            <button type="button" disabled={savingAttr} onClick={saveAttribution} className="btn-gold py-1.5 px-4 text-xs">
              {savingAttr ? 'Saving…' : 'Save Wording'}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-ivory-300 bg-white p-3 flex flex-wrap items-center justify-center gap-3">
          <div className="h-9 w-9 rounded-lg border border-gold-300 p-1 flex items-center justify-center">
            <img src="/images/imperial-express-emblem.png" alt="THE IMPERIAL EXPRESS" className="h-full w-full object-contain" />
          </div>
          <div className="text-center px-2">
            <div className="h-px bg-gold-400/70 mb-1" />
            <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-imperial-800">{attribution}</div>
            <div className="h-px bg-gold-400/70 mt-1" />
          </div>
          <div className="h-9 px-3 rounded-lg border border-dashed border-imperial-300 flex items-center justify-center text-[10px] font-bold text-imperial-500">
            APPROVED SCHOOL / PARTNER LOGO
          </div>
        </div>
      </div>

      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <ShieldCheck className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">
                Strict Isolation · Historical Logo Preservation
              </div>
              <h2 className="font-serif text-2xl font-bold">School-Wise Automatic Dual Branding</h2>
              <p className="text-xs text-ivory-300">
                ONE STUDENT = ONE REGISTERED SCHOOL = ONE APPROVED SCHOOL LOGO (combined with THE IMPERIAL EXPRESS logo).
              </p>
            </div>
          </div>
          <button type="button" onClick={() => { loadAll(); if (activeSchoolId) loadDetail(activeSchoolId); }} className="btn-outline py-1.5 px-3 text-xs bg-white/10 text-white border-white/20">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Audit
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* KPI Summary (hidden when scoped inside a single school tab) */}
      {!focusSchoolId && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Total Schools', val: summary.totalSchools ?? 0 },
              { label: 'Approved Logos', val: summary.approvedLogos ?? 0 },
              { label: 'Pending / Missing', val: summary.pendingLogos ?? 0 },
              { label: 'Cross-School Mismatches', val: summary.mismatchesFound ?? 0 },
            ].map((k) => (
              <div key={k.label} className="card p-3.5">
                <div className="text-[10px] font-semibold uppercase text-imperial-500">{k.label}</div>
                <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
              </div>
            ))}
          </div>

          {/* Cross-School Mismatch Detector */}
          <div className={`card ${mismatches.length === 0 ? 'border-emerald-300 bg-emerald-50/40' : 'border-rose-300 bg-rose-50/50'}`}>
            <div className="flex items-center gap-2 font-bold">
              {mismatches.length === 0 ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="text-emerald-800">Cross-School Integrity Verified: 0 mismatched Student → School records detected.</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  <span className="text-rose-800">{mismatches.length} cross-school mapping mismatch(es) require review!</span>
                </>
              )}
            </div>
            {mismatches.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-[11px] text-left">
                  <thead><tr className="border-b border-rose-200"><th className="py-1.5">Entity</th><th>Ref</th><th>Student</th><th>Student School</th><th>Record School</th></tr></thead>
                  <tbody>
                    {mismatches.map((m) => (
                      <tr key={`${m.entity}-${m.recordId}`} className="border-b border-rose-100 font-mono">
                        <td className="py-1">{m.entity}</td>
                        <td>{m.reference}</td>
                        <td className="font-sans">{m.studentName} ({m.studentUid})</td>
                        <td>{m.studentSchoolId}</td>
                        <td className="text-rose-700 font-bold">{m.recordSchoolId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* School-wise Logo Mapping Table */}
          <div className="card p-0 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-[10px] uppercase">
                <tr>
                  <th className="px-4 py-3">Dual Brand Preview</th>
                  <th className="px-4 py-3">School / Code / UDISE</th>
                  <th className="px-4 py-3">Students / Certs</th>
                  <th className="px-4 py-3">Logo Status</th>
                  <th className="px-4 py-3">Version</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {loading ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-imperial-500">Loading school logo mappings…</td></tr>
                ) : schools.map((s) => (
                  <tr key={s.id} className={`hover:bg-gold-50/40 ${activeSchoolId === s.id ? 'bg-gold-50/60' : ''}`}>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-2">
                        <img src="/images/imperial-express-emblem.png" alt="Council" className="h-9 w-9 rounded-lg border border-gold-300 bg-white p-0.5 object-contain" />
                        <span className="text-gold-600 font-bold">×</span>
                        {s.hasLogo ? (
                          <img
                            src={`/api/schools/${encodeURIComponent(s.id)}/logo?mode=preview&v=${s.logoVersion || 0}`}
                            alt={s.schoolName}
                            className="h-9 w-9 rounded-lg border border-gold-300 bg-white p-0.5 object-contain"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-lg border border-dashed border-amber-400 bg-amber-50 flex items-center justify-center text-[7px] font-bold text-amber-700 text-center leading-tight px-0.5">
                            Pending
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-imperial-950">{s.schoolName}</div>
                      <div className="font-mono text-[10px] text-imperial-500">{s.schoolCode} {s.udiseCode ? `• UDISE: ${s.udiseCode}` : ''}</div>
                    </td>
                    <td className="px-4 py-3">{s._count?.students ?? 0} students · {s._count?.certificates ?? 0} certs</td>
                    <td className="px-4 py-3">
                      {s.logoStatus === 'APPROVED' && s.hasLogo ? (
                        <span className="badge-emerald">APPROVED</span>
                      ) : s.logoStatus === 'REJECTED' ? (
                        <span className="badge-rose">REJECTED</span>
                      ) : (
                        <span className="badge-amber">School Logo Pending</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono">v{s.logoVersion || 0}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => setActiveSchoolId(s.id)} className="btn-outline py-1 px-3 text-[11px]">
                        Inspect &amp; Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Selected School Logo Inspector & Upload/Approve/History */}
      {detail && (
        <div className="card border-2 border-gold-300 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-ivory-200 pb-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <img src="/images/imperial-express-emblem.png" alt="Imperial Express" className="h-14 w-14 rounded-xl border border-gold-300 bg-white p-1 object-contain" />
                <span className="font-bold text-gold-700">×</span>
                {detail.hasLogo ? (
                  <img
                    src={`/api/schools/${encodeURIComponent(detail.id)}/logo?mode=preview&v=${detail.logoVersion || 0}`}
                    alt={detail.schoolName}
                    className="h-14 w-14 rounded-xl border border-gold-300 bg-white p-1 object-contain"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 flex items-center justify-center text-[9px] font-bold text-amber-700 text-center px-1">
                    Logo Pending
                  </div>
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-gold-700" />
                  <h3 className="font-serif text-xl font-bold text-imperial-950">{detail.schoolName}</h3>
                </div>
                <div className="font-mono text-[11px] text-imperial-500">
                  ID: {detail.id} • Code: <b>{detail.schoolCode}</b> • Version: <b>v{detail.logoVersion || 0}</b>
                </div>
                <div className="mt-1">
                  {detail.logoStatus === 'APPROVED' && detail.hasLogo ? (
                    <span className="badge-emerald">APPROVED FOR DUAL BRANDING</span>
                  ) : detail.logoStatus === 'REJECTED' ? (
                    <span className="badge-rose">REJECTED</span>
                  ) : (
                    <span className="badge-amber">School Logo Pending Verification</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {detail.hasLogo && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => postLogoAction(detail.id, { action: 'approve', remarks: reason || 'Verified & approved by Admin' })}
                    className="btn-primary py-2 px-3.5 text-xs bg-emerald-600 hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve Logo
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => postLogoAction(detail.id, { action: 'reject', remarks: reason || 'Logo unclear or unauthorized' })}
                    className="btn-outline py-2 px-3.5 text-xs text-rose-700 border-rose-300 hover:bg-rose-50"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  postLogoAction(detail.id, {
                    action: 'request_correction',
                    remarks: reason || 'Please upload a clearer transparent PNG official school logo.',
                  })
                }
                className="btn-outline py-2 px-3.5 text-xs text-amber-800 border-amber-300 hover:bg-amber-50"
              >
                Request Corrected Logo
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <SchoolLogoUploader
              value={uploadUri}
              onChange={setUploadUri}
              label={`Upload / Replace Official Logo for ${detail.schoolCode}`}
              helper="Uploading a new logo automatically archives the previous version. Previously issued certificates, admit cards, and result cards preserve their original historical seal!"
            />
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="label">Audit Reason / Verification Remarks</label>
                <input
                  className="input py-2 text-xs"
                  placeholder="e.g. Official crest verified from school letterhead"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-imperial-800 pb-2 cursor-pointer">
                <input type="checkbox" className="accent-imperial-900" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} />
                Approve immediately
              </label>
            </div>
            {uploadUri && (
              <button
                type="button"
                disabled={busy}
                onClick={() => postLogoAction(detail.id, { action: 'upload', logoDataUri: uploadUri, reason, autoApprove })}
                className="btn-gold py-2 px-4 text-xs"
              >
                <Upload className="h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Save Official School Logo'}
              </button>
            )}
          </div>

          {/* Immutable Logo Change History */}
          <div className="space-y-2 pt-3 border-t border-ivory-200">
            <div className="flex items-center gap-2 font-bold text-imperial-950">
              <History className="h-4 w-4 text-gold-700" /> Logo Change History ({history.length})
            </div>
            {history.length === 0 ? (
              <p className="text-imperial-500">No logo change history yet.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {history.map((h) => (
                  <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ivory-50 border border-ivory-200 px-3 py-2 text-[11px]">
                    <div className="flex items-center gap-3">
                      <img
                        src={`/api/schools/${encodeURIComponent(detail.id)}/logo?historyId=${encodeURIComponent(h.id)}`}
                        alt={`v${h.version}`}
                        className="h-9 w-9 rounded-lg border border-ivory-300 bg-white p-0.5 object-contain"
                      />
                      <div>
                        <div className="font-bold text-imperial-950">v{h.version} — {h.status}</div>
                        <div className="text-imperial-600">{h.reason || 'Logo update'} · by {h.actorName || 'system'}</div>
                        <div className="font-mono text-[9px] text-imperial-400">sha256: {String(h.sha256 || '').slice(0, 16)}…</div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-imperial-500">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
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
