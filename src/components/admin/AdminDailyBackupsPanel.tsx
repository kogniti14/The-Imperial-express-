'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Clock, Database, Download, Mail, Play, RefreshCw, ShieldAlert, ShieldCheck, X,
} from 'lucide-react';

export function AdminDailyBackupsPanel({ notify }: { notify?: (m: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [manualDate, setManualDate] = useState('');
  const [selectedRun, setSelectedRun] = useState<any>(null);
  const [restoreTestResult, setRestoreTestResult] = useState<any>(null);
  const [restoreTarget, setRestoreTarget] = useState<any>(null);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [cfgForm, setCfgForm] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (runId?: string) => {
    setLoading(true);
    try {
      const url = runId ? `/api/admin/daily-backups?runId=${encodeURIComponent(runId)}` : '/api/admin/daily-backups';
      const r = await fetch(url);
      const d = await r.json();
      if (r.ok) {
        setData(d);
        if (!manualDate && d.todayIst) setManualDate(d.todayIst);
        if (d.config) setCfgForm(d.config);
        if (d.selectedRunDetails) setSelectedRun(d.selectedRunDetails);
      }
    } finally {
      setLoading(false);
    }
  }, [manualDate]);

  useEffect(() => {
    load();
  }, [load]);

  async function callAction(payload: Record<string, unknown>, successMsg?: string) {
    setRunning(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await fetch('/api/admin/daily-backups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Operation failed.');
      } else {
        const text = successMsg || 'Operation completed.';
        setMsg(text);
        notify?.(text);
        await load(selectedRun?.id);
      }
      return d;
    } finally {
      setRunning(false);
    }
  }

  async function handleRunNow() {
    await callAction({ action: 'RUN_NOW', reportDate: manualDate }, `Daily backup & reports generated for ${manualDate}.`);
  }

  async function handleStagingTest(backupRecordId?: string) {
    const res = await callAction({ action: 'STAGING_RESTORE_TEST', backupRecordId }, 'Isolated staging restore verification completed.');
    if (res && typeof res === 'object' && 'integrity' in res) {
      setRestoreTestResult(res);
    }
  }

  async function handleLiveRestore() {
    if (!restoreTarget) return;
    const res = await callAction(
      { action: 'RESTORE_LIVE_DB', backupRecordId: restoreTarget.id, confirmation: confirmPhrase },
      'Live database restored safely (PRE_RESTORE backup preserved).'
    );
    if (res?.ok) {
      setRestoreTarget(null);
      setConfirmPhrase('');
    }
  }

  const runs: any[] = data?.runs || [];
  const backups: any[] = data?.backupRecords || [];
  const latestRun = runs[0] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <Database className="h-6 w-6 text-gold-600" /> Daily Reports &amp; Data Backup Management
          </h2>
          <p className="text-sm text-imperial-600">
            Automated 9:00 PM IST school-wise PDF/Excel reports, consolidated Super Admin archive, encrypted independent backups &amp; disaster recovery.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className="input text-xs w-36" value={manualDate} onChange={(e) => setManualDate(e.target.value)} />
          <button disabled={running} onClick={handleRunNow} className="btn-primary text-xs inline-flex items-center gap-1.5">
            <Play className="h-3.5 w-3.5" /> {running ? 'Running...' : 'Run Now (Generate + Backup)'}
          </button>
          <button disabled={running} onClick={() => handleStagingTest()} className="btn-secondary text-xs inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" /> Test Staging Restore
          </button>
          <button onClick={() => load()} className="btn-secondary text-xs inline-flex items-center gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> {err}</div>}

      {/* Status Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-4">
          <div className="text-xs font-semibold text-imperial-500 uppercase flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Daily Schedule</div>
          <div className="text-xl font-bold text-imperial-950 mt-1">
            {cfgForm ? `${String(cfgForm.scheduleHourIst).padStart(2, '0')}:${String(cfgForm.scheduleMinuteIst).padStart(2, '0')} IST` : '21:00 IST'}
          </div>
          <div className="text-[11px] text-imperial-600">Current IST: {data?.istNow || '—'}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-imperial-500 uppercase">Email Delivery</div>
          <div className={`text-lg font-bold mt-1 ${data?.emailConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
            {data?.emailConfigured ? 'Provider Configured' : 'Pending SMTP/Resend'}
          </div>
          <div className="text-[11px] text-imperial-600">Target: {cfgForm?.adminEmail || 'info@theimperialexpress.com'}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-imperial-500 uppercase">Cloud Vault Storage</div>
          <div className={`text-lg font-bold mt-1 ${data?.supabaseVaultConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
            {data?.supabaseVaultConfigured ? 'AES-256 Connected' : 'Local Encrypted Only'}
          </div>
          <div className="text-[11px] text-imperial-600">Retention: {cfgForm?.retentionDays ?? 90} days</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-imperial-500 uppercase">Latest Run Status</div>
          <div className="text-lg font-bold text-imperial-950 mt-1">{latestRun?.status || 'No runs yet'}</div>
          <div className="text-[11px] text-imperial-600">
            {latestRun ? `${latestRun.runCode} (${latestRun.reportDate})` : 'Click Run Now or wait for 9:00 PM IST'}
          </div>
        </div>
      </div>

      {/* Staging Restore Test Result */}
      {restoreTestResult && (
        <div className={`card p-4 border ${restoreTestResult.ok ? 'border-emerald-300 bg-emerald-50/60' : 'border-rose-300 bg-rose-50/60'}`}>
          <div className="flex items-start justify-between">
            <div>
              <div className="font-bold text-sm text-imperial-950">
                Isolated Staging Restore Test: {restoreTestResult.ok ? 'PASSED (Integrity & Student→School Links Verified)' : 'FAILED'}
              </div>
              <div className="text-xs font-mono text-imperial-700 mt-1">
                File: {restoreTestResult.backupFile} &bull; SHA-256: {restoreTestResult.sha256} &bull; Integrity: {restoreTestResult.integrity?.result} &bull; Orphan Links: {restoreTestResult.orphanStudentSchoolLinks}
              </div>
              <div className="text-xs text-imperial-700 mt-1">
                Restored Counts: Schools {restoreTestResult.restoredCounts?.schools} | Students {restoreTestResult.restoredCounts?.students} | Payments {restoreTestResult.restoredCounts?.payments} | Registrations {restoreTestResult.restoredCounts?.registrations} | Results {restoreTestResult.restoredCounts?.results} | Certs {restoreTestResult.restoredCounts?.certificates}
              </div>
            </div>
            <button onClick={() => setRestoreTestResult(null)}><X className="h-4 w-4" /></button>
          </div>
        </div>
      )}

      {/* Daily Runs History */}
      <div className="card overflow-x-auto p-0">
        <div className="p-4 border-b flex items-center justify-between">
          <h3 className="font-bold text-imperial-950">Daily Report &amp; Backup Run History</h3>
          <button onClick={() => callAction({ action: 'CLEANUP_EXPIRED' }, 'Expired artifacts cleaned safely.')} className="text-xs text-imperial-600 hover:underline">
            Cleanup Expired Artifacts
          </button>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-white uppercase">
            <tr>
              <th className="p-3">Run / Date</th>
              <th className="p-3">Trigger</th>
              <th className="p-3">Schools / Students</th>
              <th className="p-3">Backup</th>
              <th className="p-3">Admin Email</th>
              <th className="p-3">Status</th>
              <th className="p-3">Downloads</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {runs.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-imperial-500">No daily backup runs recorded yet. Click &quot;Run Now&quot; to run your first verified backup.</td></tr>
            )}
            {runs.map((run) => {
              const adminArts = (run.artifacts || []).filter((a: any) => a.scope !== 'SCHOOL' && a.scope !== 'DB_BACKUP_ENC');
              return (
                <tr key={run.id} className="hover:bg-imperial-50/50">
                  <td className="p-3">
                    <div className="font-mono font-bold text-imperial-950">{run.runCode}</div>
                    <div className="text-[10px] text-imperial-500">{run.reportDate}{run.missedExecution ? ' (Catch-Up)' : ''}</div>
                  </td>
                  <td className="p-3">{run.trigger}</td>
                  <td className="p-3">{run.schoolsSucceeded}/{run.totalSchools} Schools &bull; {run.totalStudents} Students</td>
                  <td className="p-3">
                    <div className={run.backupStatus === 'SUCCESS' ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>{run.backupStatus}</div>
                    <div className="text-[10px] text-imperial-500">{run.cloudVaultSynced ? 'Cloud Synced' : 'Local Only'}</div>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${run.adminEmailStatus === 'SENT' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {run.adminEmailStatus}
                    </span>
                  </td>
                  <td className="p-3 font-semibold">{run.status}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {adminArts.map((art: any) => (
                        <a
                          key={art.id}
                          href={`/api/daily-reports/download/${art.id}`}
                          className="px-1.5 py-0.5 rounded border border-imperial-300 text-[10px] hover:bg-imperial-100 inline-flex items-center gap-0.5"
                          title={art.fileName}
                        >
                          <Download className="h-2.5 w-2.5" />
                          {art.scope === 'ADMIN_CONSOLIDATED' ? `Cons ${art.format}` :
                           art.scope === 'ADMIN_STUDENT_DB' ? `SDB ${art.format}` :
                           art.scope === 'ADMIN_SCHOOL_PDF_ZIP' ? 'PDF ZIP' : 'XLSX ZIP'}
                        </a>
                      ))}
                    </div>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1">
                    <button onClick={() => load(run.id)} className="px-2 py-1 rounded bg-imperial-900 text-white text-[10px]">Inspect Schools</button>
                    <button onClick={() => callAction({ action: 'RETRY_FAILED', runId: run.id }, 'Retried failed operations.')} className="px-2 py-1 rounded border border-amber-400 text-amber-800 text-[10px]">Retry</button>
                    <button onClick={() => callAction({ action: 'RESEND_ADMIN', runId: run.id }, 'Consolidated report resend triggered.')} className="px-2 py-1 rounded border border-imperial-300 text-[10px]">
                      <Mail className="h-3 w-3 inline" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected Run School-wise Delivery Inspector */}
      {selectedRun && (
        <div className="card p-4 space-y-3 border-gold-300">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-imperial-950">School-Wise Report &amp; Email Inspector — {selectedRun.runCode} ({selectedRun.reportDate})</h3>
            <button onClick={() => setSelectedRun(null)}><X className="h-4 w-4" /></button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-900 text-white">
                <tr>
                  <th className="p-2.5">Report ID</th>
                  <th className="p-2.5">School (ID)</th>
                  <th className="p-2.5">Recipient Email</th>
                  <th className="p-2.5">Students</th>
                  <th className="p-2.5">Email Status</th>
                  <th className="p-2.5">Downloads</th>
                  <th className="p-2.5 text-right">Resend</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(selectedRun.schoolDeliveries || []).map((sd: any) => (
                  <tr key={sd.id}>
                    <td className="p-2.5 font-mono text-[10px]">{sd.reportCode}</td>
                    <td className="p-2.5 font-semibold">{sd.schoolName} <span className="text-imperial-500 font-mono">({sd.schoolCode})</span></td>
                    <td className="p-2.5">{sd.recipientEmail}</td>
                    <td className="p-2.5">{sd.studentCount} (+{sd.newStudentsToday})</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${sd.emailStatus === 'SENT' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                        {sd.emailStatus}
                      </span>
                      {sd.emailError && <div className="text-[10px] text-rose-600 mt-0.5">{sd.emailError}</div>}
                    </td>
                    <td className="p-2.5 space-x-1">
                      {sd.pdfArtifactId && <a href={`/api/daily-reports/download/${sd.pdfArtifactId}`} className="px-2 py-0.5 rounded border text-[10px]">PDF</a>}
                      {sd.excelArtifactId && <a href={`/api/daily-reports/download/${sd.excelArtifactId}`} className="px-2 py-0.5 rounded border text-[10px]">XLSX</a>}
                    </td>
                    <td className="p-2.5 text-right">
                      <button onClick={() => callAction({ action: 'RESEND_SCHOOL', dailySchoolReportId: sd.id }, `Resent report to ${sd.recipientEmail}.`)} className="px-2 py-1 rounded bg-imperial-900 text-white text-[10px]">
                        Resend
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Independent Database Backups & Recovery */}
      <div className="card overflow-x-auto p-0">
        <div className="p-4 border-b">
          <h3 className="font-bold text-imperial-950">Independent Database Backup History &amp; Disaster Recovery</h3>
          <p className="text-xs text-imperial-600">Every restoration requires explicit Super Admin confirmation and automatically creates a PRE_RESTORE safety backup first.</p>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-900 text-white">
            <tr>
              <th className="p-3">Backup File</th>
              <th className="p-3">Trigger</th>
              <th className="p-3">Size</th>
              <th className="p-3">SHA-256</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Recovery Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {backups.slice(0, 15).map((bk) => (
              <tr key={bk.id}>
                <td className="p-3 font-mono text-[11px]">{bk.fileName}</td>
                <td className="p-3">{bk.trigger}</td>
                <td className="p-3">{Math.round((bk.sizeBytes || 0) / 1024)} KB</td>
                <td className="p-3 font-mono text-[10px]">{bk.checksum ? bk.checksum.slice(0, 14) : '—'}</td>
                <td className="p-3 font-semibold text-emerald-700">{bk.status}</td>
                <td className="p-3 text-right space-x-2">
                  <button onClick={() => handleStagingTest(bk.id)} className="px-2 py-1 rounded border border-emerald-400 text-emerald-800 text-[10px]">Verify in Staging</button>
                  <button onClick={() => { setRestoreTarget(bk); setConfirmPhrase(''); }} className="px-2 py-1 rounded border border-rose-400 text-rose-800 text-[10px]">Restore Live</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Schedule & Retention Config */}
      {cfgForm && (
        <div className="card p-5 space-y-4">
          <h3 className="font-bold text-imperial-950">Schedule, Report Sections &amp; Retention Configuration</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
            <label className="block">
              <span className="text-xs font-semibold text-imperial-700">Schedule Hour (IST 0-23)</span>
              <input type="number" min={0} max={23} className="input mt-1" value={cfgForm.scheduleHourIst} onChange={(e) => setCfgForm({ ...cfgForm, scheduleHourIst: Number(e.target.value) })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-imperial-700">Schedule Minute (IST 0-59)</span>
              <input type="number" min={0} max={59} className="input mt-1" value={cfgForm.scheduleMinuteIst} onChange={(e) => setCfgForm({ ...cfgForm, scheduleMinuteIst: Number(e.target.value) })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-imperial-700">Retention Days</span>
              <input type="number" min={7} max={3650} className="input mt-1" value={cfgForm.retentionDays} onChange={(e) => setCfgForm({ ...cfgForm, retentionDays: Number(e.target.value) })} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-imperial-700">Official Consolidated Email</span>
              <input type="email" className="input mt-1" value={cfgForm.adminEmail} onChange={(e) => setCfgForm({ ...cfgForm, adminEmail: e.target.value })} />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            {[
              ['enabled', 'Enable Daily Automatic Execution'],
              ['sendSchoolEmails', 'Auto-Email Individual Schools'],
              ['sendAdminEmail', 'Auto-Email Consolidated Admin'],
              ['includeParentDetails', 'Include Parent / Guardian Details'],
              ['includePaymentDetails', 'Include Payment Details'],
              ['includeExamDetails', 'Include Exam / Result Details'],
              ['includeActivityLog', 'Include Daily Activity Log'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input type="checkbox" checked={Boolean(cfgForm[key])} onChange={(e) => setCfgForm({ ...cfgForm, [key]: e.target.checked })} />
                {label}
              </label>
            ))}
          </div>
          <button onClick={() => callAction({ action: 'UPDATE_CONFIG', ...cfgForm }, 'Daily backup configuration saved.')} className="btn-primary text-xs">
            Save Configuration
          </button>
        </div>
      )}

      {/* Controlled Live Restore Confirmation Modal */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-center gap-2 text-rose-700 font-bold">
              <ShieldAlert className="h-5 w-5" /> Controlled Live Database Restore
            </div>
            <p className="text-xs text-imperial-700">
              You are about to restore <strong className="font-mono">{restoreTarget.fileName}</strong>. A mandatory <strong>PRE_RESTORE</strong> backup of the current live database will be created automatically before restoring.
            </p>
            <label className="block text-xs">
              <span className="font-semibold">Type <span className="font-mono text-rose-700">RESTORE_LIVE_DB</span> to confirm:</span>
              <input className="input mt-1 font-mono" value={confirmPhrase} onChange={(e) => setConfirmPhrase(e.target.value)} placeholder="RESTORE_LIVE_DB" />
            </label>
            <div className="flex justify-end gap-2">
              <button onClick={() => setRestoreTarget(null)} className="btn-secondary text-xs">Cancel</button>
              <button disabled={confirmPhrase !== 'RESTORE_LIVE_DB' || running} onClick={handleLiveRestore} className="px-4 py-2 rounded-lg bg-rose-700 text-white text-xs font-bold disabled:opacity-40">
                Confirm Live Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
