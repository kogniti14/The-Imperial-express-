'use client';

import React, { useState } from 'react';
import {
  ShieldCheck, AlertTriangle, HardDrive, Cloud, CheckCircle2,
  RotateCcw, RefreshCw, Database, AlertCircle, Lock,
} from 'lucide-react';

function fmtBytes(b?: number | null) {
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
}

function fmtTime(val?: string | null) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function AdminDataProtectionPanel({
  data,
  onReload,
  notify,
  setError,
}: {
  data: any;
  onReload: () => Promise<void> | void;
  notify: (msg: string) => void;
  setError: (msg: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [restoreModal, setRestoreModal] = useState<null | {
    kind: 'local' | 'cloud';
    id: string;
    label: string;
  }>(null);
  const [confirmText, setConfirmText] = useState('');

  const integrity = data?.integrity;
  const persistence = integrity?.persistence;
  const cloudBackups: any[] = data?.cloudBackups?.backups || [];
  const localBackups: any[] = data?.backups || [];

  async function callApi(payload: Record<string, any>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/master/system-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Operation failed.');
        return null;
      }
      if (d.message) notify(d.message);
      await onReload();
      return d;
    } catch {
      setError('Network error executing backup/recovery action.');
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function verifyLocal(id: string) {
    setVerifyMsg(null);
    const res = await fetch('/api/admin/master/system-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify_backup', id }),
    });
    const d = await res.json();
    setVerifyMsg({
      id,
      ok: Boolean(d.ok),
      text: d.ok
        ? `VERIFIED · SHA-256 matched · SQLite: ${d.integrity?.result || 'ok'}`
        : d.error || 'Integrity verification failed.',
    });
  }

  async function executeRestore() {
    if (!restoreModal) return;
    const action = restoreModal.kind === 'cloud' ? 'restore_cloud_backup' : 'restore_local_backup';
    const payload =
      restoreModal.kind === 'cloud'
        ? { action, backupId: restoreModal.id, confirmText }
        : { action, id: restoreModal.id, confirmText };
    const d = await callApi(payload);
    if (d?.ok) {
      notify(`Restore completed safely (PRE_RESTORE safety backup taken first).`);
      setRestoreModal(null);
      setConfirmText('');
    }
  }

  const riskLevel = persistence?.riskLevel || 'HIGH_RISK';
  const riskClass =
    riskLevel === 'SAFE'
      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
      : riskLevel === 'PROTECTED_VAULT'
      ? 'bg-amber-50 border-amber-300 text-amber-950'
      : 'bg-rose-50 border-rose-300 text-rose-950';

  return (
    <div className="space-y-5">
      {/* Persistence Risk Alert */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${riskClass}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {riskLevel === 'SAFE' ? (
              <ShieldCheck className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className={`h-6 w-6 shrink-0 mt-0.5 ${riskLevel === 'HIGH_RISK' ? 'text-rose-700' : 'text-amber-700'}`} />
            )}
            <div className="space-y-1 text-xs">
              <div className="font-bold uppercase tracking-wider">
                {riskLevel === 'SAFE'
                  ? 'Persistent External Database Active'
                  : riskLevel === 'PROTECTED_VAULT'
                  ? 'SQLite Protected by Encrypted Cloud Vault'
                  : 'Action Required: High Data Loss Risk'}
              </div>
              <p className="leading-relaxed max-w-3xl">{persistence?.summary}</p>
              <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-semibold opacity-90">
                <span>DB Engine: {persistence?.dbEngine}</span>
                <span>•</span>
                <span>Cloud Vault: {persistence?.hasCloudVault ? `Active (${persistence?.firebaseAuthMode})` : 'Not Connected'}</span>
                <span>•</span>
                <span>Encryption Secret: {persistence?.usingFallbackKey ? 'MISSING (set JWT_SECRET!)' : 'Configured'}</span>
                <span>•</span>
                <span>External Backup Dir: {persistence?.isExternalBackupDir ? 'Yes' : 'Inside app folder'}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => callApi({ action: 'create_backup' })}
              className="btn-gold py-2 px-3.5 text-xs"
            >
              {busy ? 'Working…' : 'Create Verified Backup (Local + Cloud)'}
            </button>
          </div>
        </div>
      </div>

      {/* Data Integrity Anomaly Alert */}
      {integrity?.anomalies?.length > 0 && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900 space-y-1.5">
          <div className="font-bold flex items-center gap-2">
            <AlertCircle className="h-4 w-4" /> Unexpected Record Count Drop Detected!
          </div>
          <p>The following modules contain fewer records than your last verified baseline:</p>
          <ul className="list-disc pl-5 space-y-0.5 font-semibold">
            {integrity.anomalies.map((a: any) => (
              <li key={a.module}>
                {a.label}: {a.previous} → {a.current} ({a.delta})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Data Integrity Monitor (All 20 Modules) */}
      <div className="card space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-gold-700" />
            <div>
              <h3 className="font-serif text-xl font-bold text-imperial-950">Data Integrity Monitor (20 Modules)</h3>
              <p className="text-[11px] text-imperial-500">
                Baseline saved: {integrity?.baseline ? `${fmtTime(integrity.baseline.savedAt)} by ${integrity.baseline.savedBy}` : 'Not saved yet'}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => callApi({ action: 'refresh_baseline' })}
              className="btn-outline py-1.5 px-3 text-xs inline-flex items-center gap-1"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Save Verified Baseline
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
          {(integrity?.modules || []).map((m: any) => {
            const curr = integrity?.current?.[m.key] ?? 0;
            const prev = integrity?.baseline?.counts?.[m.key];
            const dropped = prev !== undefined && curr < prev;
            const gained = prev !== undefined && curr > prev;
            return (
              <div
                key={m.key}
                className={`rounded-xl border p-3 ${
                  dropped ? 'border-rose-300 bg-rose-50' : 'border-ivory-200 bg-ivory-50/70'
                }`}
              >
                <div className="text-[10px] font-semibold uppercase text-imperial-500 truncate">{m.label}</div>
                <div className="flex items-baseline justify-between gap-1 mt-1">
                  <span className="font-serif text-2xl font-bold text-imperial-950">{curr}</span>
                  {prev !== undefined && (
                    <span
                      className={`text-[10px] font-bold ${
                        dropped ? 'text-rose-700' : gained ? 'text-emerald-700' : 'text-imperial-400'
                      }`}
                    >
                      {dropped ? `${curr - prev}` : gained ? `+${curr - prev}` : 'OK'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Off-Site Encrypted Cloud Vault Backups */}
      <div className="card space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-emerald-700" />
            <div>
              <h3 className="font-serif text-xl font-bold text-imperial-950">Encrypted Cloud Vault History (Off-Site, 37 Tables)</h3>
              <p className="text-[11px] text-imperial-500">AES-256-GCM encrypted &amp; SHA-256 verified historical versions stored independently of Hostinger deploys.</p>
            </div>
          </div>
          {persistence?.hasCloudVault && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setRestoreModal({ kind: 'cloud', id: 'latest', label: 'Latest Encrypted Cloud Vault Snapshot' })}
              className="btn-outline py-1.5 px-3 text-xs inline-flex items-center gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Restore Latest Snapshot
            </button>
          )}
        </div>

        {!persistence?.hasCloudVault ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
            Firebase Cloud Vault credentials are not set on this server environment. Add <code>FIREBASE_DATABASE_URL</code>, <code>FIREBASE_SERVICE_ACCOUNT_JSON</code>, and a stable <code>JWT_SECRET</code> in Hostinger hPanel to activate automatic off-site versioned backups.
          </div>
        ) : cloudBackups.length === 0 ? (
          <p className="text-imperial-500 py-4 text-center">No versioned cloud snapshots yet. Click <b>Create Verified Backup (Local + Cloud)</b> above to create the first historical version.</p>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {cloudBackups.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ivory-200 bg-ivory-50/60 px-3 py-2">
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-imperial-950 truncate flex items-center gap-1.5">
                    <Lock className="h-3 w-3 text-emerald-700 shrink-0" /> {b.id}
                  </div>
                  <div className="text-[10px] text-imperial-500">
                    {fmtTime(b.savedAt)} · {b.trigger} · users={b.counts?.users ?? '—'} · regs={b.counts?.registrations ?? '—'} · sha256:{b.sha256 ? b.sha256.slice(0, 10) : '—'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRestoreModal({ kind: 'cloud', id: b.id, label: `${b.id} (${fmtTime(b.savedAt)})` })}
                  className="btn-outline py-1 px-2.5 text-[11px] inline-flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" /> Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Local WAL-Checkpointed SQLite Backups */}
      <div className="card space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-gold-700" />
          <div>
            <h3 className="font-serif text-xl font-bold text-imperial-950">Local Backup Files (WAL-Checkpointed &amp; Integrity Checked)</h3>
            <p className="text-[11px] text-imperial-500">Directory: <code>{persistence?.backupDir}</code> (retains last 30 verified copies)</p>
          </div>
        </div>
        {verifyMsg && (
          <div className={`rounded-lg border px-3 py-2 text-[11px] flex items-center gap-2 ${verifyMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
            {verifyMsg.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{verifyMsg.text}</span>
          </div>
        )}
        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {localBackups.length === 0 ? (
            <p className="text-imperial-500 py-4 text-center">No local backups recorded yet.</p>
          ) : (
            localBackups.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ivory-200 px-3 py-2">
                <div className="min-w-0">
                  <div className="font-mono font-semibold truncate">{b.fileName}</div>
                  <div className="text-[10px] text-imperial-500">
                    {b.trigger} · {fmtBytes(b.sizeBytes)} · {fmtTime(b.createdAt)} · sha256:{b.checksum ? b.checksum.slice(0, 10) : '—'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={b.status === 'SUCCESS' ? 'badge-emerald' : 'badge-amber'}>{b.status}</span>
                  {b.status === 'SUCCESS' && (
                    <>
                      <button type="button" disabled={busy} onClick={() => verifyLocal(b.id)} className="btn-outline py-1 px-2 text-[10px]">
                        Verify
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRestoreModal({ kind: 'local', id: b.id, label: b.fileName })}
                        className="btn-outline py-1 px-2 text-[10px] inline-flex items-center gap-1"
                      >
                        <RotateCcw className="h-3 w-3" /> Restore
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Zero Destructive Migration Policy Checklist */}
      <div className="card space-y-2 text-xs bg-ivory-50/60">
        <div className="font-serif text-lg font-bold text-imperial-950">Pre-Deploy Safety &amp; Migration Guardrails</div>
        <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
          {[
            'No DROP TABLE / DROP COLUMN / TRUNCATE allowed in migrations',
            'Automated pre-deploy safety gate: scripts/safe-migrate-check.mjs',
            'Daily scheduled backup & integrity workflow (02:00 UTC)',
            'Automatic PRE_RESTORE safety backup before every restore',
            'SHA-256 + AES-256-GCM integrity verification before restore',
            'Non-destructive additive schema sync (no --force-reset)',
          ].map((rule) => (
            <div key={rule} className="flex items-center gap-2 text-imperial-800">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> {rule}
            </div>
          ))}
        </div>
      </div>

      {/* Explicit Confirmation Modal */}
      {restoreModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-rose-200 max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-6 w-6 text-rose-600 shrink-0" />
              <div>
                <h4 className="font-serif text-xl font-bold text-imperial-950">Confirm Production Restore</h4>
                <p className="text-imperial-600 mt-1">
                  You are about to restore: <b className="font-mono break-all">{restoreModal.label}</b>
                </p>
                <p className="text-imperial-500 mt-1">
                  A <b>PRE_RESTORE</b> safety backup of your current database will be created automatically before restoring.
                </p>
              </div>
            </div>
            <div>
              <label className="label">Type RESTORE to confirm</label>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="RESTORE"
                className="input font-mono"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setRestoreModal(null); setConfirmText(''); }}
                className="btn-outline py-2 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || confirmText.trim() !== 'RESTORE'}
                onClick={executeRestore}
                className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold py-2 px-4 text-xs"
              >
                {busy ? 'Restoring…' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
