'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Activity, CheckCircle2, AlertCircle, RefreshCw, GitBranch, HardDrive,
  Server, Database, Radio, ShieldAlert, Rocket,
} from 'lucide-react';

function fmtUptime(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0 ? `${h}h ${m}m ${s}s` : m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function fmtBytes(b?: number | null) {
  if (!b) return '—';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
}

function fmtTime(val?: string | null) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function AdminSystemControlPanel({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [liveFeed, setLiveFeed] = useState<any[]>([]);
  const [busyBackup, setBusyBackup] = useState(false);
  const [busySeed, setBusySeed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/admin/master/system-control');
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Unable to load system telemetry.');
      else {
        setData(d);
        setLiveFeed((prev) => (prev.length ? prev : d.realtimeEvents || []));
      }
    } catch {
      setError('Network error fetching System Control telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  // Real-time Server-Sent Events (SSE) subscription — zero manual refresh!
  useEffect(() => {
    const es = new EventSource('/api/events/stream');
    es.addEventListener('connected', (e) => {
      setSseConnected(true);
      try {
        const parsed = JSON.parse((e as MessageEvent).data);
        if (Array.isArray(parsed.recent)) setLiveFeed(parsed.recent);
      } catch { /* ignore */ }
    });
    es.addEventListener('update', (e) => {
      try {
        const ev = JSON.parse((e as MessageEvent).data);
        setLiveFeed((prev) => [ev, ...prev].slice(0, 25));
        load();
      } catch { /* ignore */ }
    });
    es.onerror = () => setSseConnected(false);
    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [load]);

  async function triggerBackup() {
    setBusyBackup(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/master/system-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_backup' }),
      });
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Backup failed.');
      else {
        notify(d.message || 'Database backup created!');
        load();
      }
    } finally {
      setBusyBackup(false);
    }
  }

  async function resolveIncident(id: string) {
    const res = await fetch('/api/admin/master/system-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resolve_incident', id }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Failed to resolve incident.');
    else {
      notify(d.message);
      load();
    }
  }

  if (loading && !data) {
    return <div className="card p-10 text-center text-sm text-imperial-500">Connecting to Live System Control Center…</div>;
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <Activity className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">Live Infrastructure · Super Admin Only</div>
              <h2 className="font-serif text-2xl font-bold">System Control Center</h2>
              <p className="text-xs text-ivory-300">Real-time SSE event stream, server &amp; DB health, GitHub sync, CI/CD deployments, automated backups, and incident monitoring.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase border ${sseConnected ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' : 'bg-amber-500/20 text-amber-200 border-amber-400/40'}`}>
              <Radio className={`h-3 w-3 ${sseConnected ? 'animate-pulse' : ''}`} />
              {sseConnected ? 'Live Stream Connected' : 'Reconnecting SSE'}
            </span>
            <button type="button" onClick={load} className="btn-outline py-1.5 px-3 text-xs bg-white/10 text-white border-white/20 inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            <button
              type="button"
              disabled={busySeed}
              onClick={async () => {
                setBusySeed(true);
                setError(null);
                try {
                  const res = await fetch('/api/admin/master/seed-catalog', { method: 'POST' });
                  const d = await res.json();
                  if (!res.ok) setError(d.error || 'Catalog initialization failed.');
                  else { notify(d.message); load(); }
                } finally { setBusySeed(false); }
              }}
              className="btn-gold py-1.5 px-3 text-xs"
            >
              {busySeed ? 'Populating…' : 'Initialize Full Catalog'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Live Telemetry KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          { label: 'Server Health', val: (data?.server?.status || '—').toUpperCase(), sub: `Uptime ${fmtUptime(data?.server?.uptimeSeconds || 0)}` },
          { label: 'DB Latency', val: `${data?.database?.latencyMs ?? 0} ms`, sub: `${data?.database?.type} · ${fmtBytes(data?.database?.fileSizeBytes)}` },
          { label: 'Memory (RSS)', val: `${data?.server?.memoryRssMb ?? 0} MB`, sub: `Heap ${data?.server?.memoryHeapMb ?? 0} MB` },
          { label: 'Active Users (15m)', val: data?.metrics?.activeUsers15m ?? 0, sub: `${data?.database?.totalUsers ?? 0} total accounts` },
          { label: 'Failed / Blocked (24h)', val: data?.metrics?.failedRequests24h ?? 0, sub: 'Security & API audit' },
          { label: 'Open Incidents', val: data?.metrics?.openIncidents ?? 0, sub: `${data?.metrics?.totalBackups ?? 0} backups saved` },
        ].map((k) => (
          <div key={k.label} className="card p-3.5">
            <div className="text-[10px] font-semibold uppercase text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
            <div className="text-[10px] text-imperial-400 mt-0.5">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* GitHub Sync & CI/CD */}
        <div className="card space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-gold-700" />
              <h3 className="font-serif text-xl font-bold text-imperial-950">GitHub Synchronization &amp; CI/CD</h3>
            </div>
            <span className={data?.git?.hasWorkflow ? 'badge-emerald' : 'badge-amber'}>
              {data?.git?.hasWorkflow ? 'WORKFLOW READY' : 'NO WORKFLOW'}
            </span>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5 bg-ivory-50 rounded-xl p-3 border border-ivory-200">
            <div><span className="text-imperial-500">Branch:</span> <b className="font-mono">{data?.git?.branch}</b></div>
            <div><span className="text-imperial-500">HEAD Commit:</span> <b className="font-mono">{data?.git?.headSha}</b></div>
            <div className="sm:col-span-2 truncate"><span className="text-imperial-500">Remote:</span> <span className="font-mono text-[11px]">{data?.git?.remoteUrl || '—'}</span></div>
            <div className="sm:col-span-2"><span className="text-imperial-500">Uncommitted files:</span> <b>{data?.git?.uncommittedCount ?? 0}</b></div>
          </div>
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {(data?.git?.recentCommits || []).map((c: any) => (
              <div key={c.sha} className="flex items-center justify-between gap-2 border-b border-ivory-200 py-1.5">
                <span className="truncate"><b className="font-mono text-gold-700 mr-1.5">{c.sha}</b>{c.message}</span>
                <span className="text-[10px] text-imperial-400 shrink-0">{fmtTime(c.date)}</span>
              </div>
            ))}
          </div>
          <div className="text-[11px] text-imperial-600 bg-gold-50/60 border border-gold-200 rounded-lg p-2.5">
            CI/CD pipeline ready at <code>.github/workflows/deploy.yml</code>. Push to <code>main</code> runs typecheck, build, smoke check, and optional Hostinger SSH atomic deploy with rollback. Run <code>npm run git:autosync</code> for safe local auto-sync.
          </div>
        </div>

        {/* Live Real-Time Event Feed (SSE) */}
        <div className="card space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 text-emerald-600" />
            <h3 className="font-serif text-xl font-bold text-imperial-950">Live Database &amp; Audit Stream (SSE)</h3>
          </div>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {liveFeed.length === 0 ? (
              <p className="text-imperial-500 py-6 text-center">Waiting for live application events…</p>
            ) : (
              liveFeed.map((ev: any) => (
                <div key={ev.id} className="flex items-center justify-between gap-2 rounded-lg border border-ivory-200 bg-ivory-50/70 px-3 py-2">
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-imperial-950 text-[11px]">{ev.type}</span>
                    <div className="text-[11px] text-imperial-600 truncate">{ev.summary}</div>
                  </div>
                  <span className="text-[10px] text-imperial-400 shrink-0">{fmtTime(ev.timestamp)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Backups & Deployments */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="card space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-gold-700" />
              <h3 className="font-serif text-xl font-bold text-imperial-950">Automated Database Backups</h3>
            </div>
            <button type="button" onClick={triggerBackup} disabled={busyBackup} className="btn-gold py-1.5 px-3 text-xs">
              {busyBackup ? 'Backing Up…' : 'Create Backup Now'}
            </button>
          </div>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {(data?.backups || []).map((b: any) => (
              <div key={b.id} className="flex items-center justify-between gap-2 rounded-lg border border-ivory-200 px-3 py-2">
                <div className="min-w-0">
                  <div className="font-mono font-semibold truncate">{b.fileName}</div>
                  <div className="text-[10px] text-imperial-500">{b.trigger} · {fmtBytes(b.sizeBytes)} · {fmtTime(b.createdAt)}</div>
                </div>
                <span className={b.status === 'SUCCESS' ? 'badge-emerald' : 'badge-amber'}>{b.status}</span>
              </div>
            ))}
            {(!data?.backups || data.backups.length === 0) && (
              <p className="text-imperial-500 py-4 text-center">No backups recorded yet. Click <b>Create Backup Now</b> or schedule <code>npm run db:backup</code> via cron.</p>
            )}
          </div>
        </div>

        <div className="card space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <Rocket className="h-5 w-5 text-gold-700" />
            <h3 className="font-serif text-xl font-bold text-imperial-950">Production Deployments &amp; Readiness</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'SSL / HTTPS URL', ok: data?.integrations?.sslEnforced ?? data?.server?.sslEnforced },
              { label: 'Firebase RTDB Auth', ok: data?.integrations?.firebaseConfigured },
              { label: 'Google OAuth 2.0', ok: data?.integrations?.googleOAuth },
              { label: 'Email (SMTP/Resend)', ok: data?.integrations?.emailReady },
              { label: 'SMS OTP Gateway', ok: data?.integrations?.smsReady },
              { label: 'Deploy Webhook Secret', ok: data?.integrations?.deployWebhookReady },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between rounded-lg border border-ivory-200 px-2.5 py-1.5">
                <span className="font-medium text-imperial-800">{item.label}</span>
                {item.ok ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <AlertCircle className="h-3.5 w-3.5 text-amber-500" />}
              </div>
            ))}
          </div>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pt-1">
            {(data?.deployments || []).map((dep: any) => (
              <div key={dep.id} className="flex items-center justify-between rounded-lg border border-ivory-200 px-3 py-1.5">
                <span className="font-mono">{dep.commitSha.slice(0, 7)} ({dep.branch}) · {dep.triggeredBy}</span>
                <span className={dep.status === 'SUCCESS' ? 'badge-emerald' : 'badge-amber'}>{dep.status}</span>
              </div>
            ))}
            {(!data?.deployments || data.deployments.length === 0) && (
              <p className="text-[11px] text-imperial-500">No GitHub Actions webhook deployments reported yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Incidents */}
      <div className="card space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-rose-600" />
          <h3 className="font-serif text-xl font-bold text-imperial-950">Detected Errors &amp; Incidents</h3>
        </div>
        {(data?.incidents || []).length === 0 ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> Zero active errors or incidents detected.
          </div>
        ) : (
          <div className="space-y-2">
            {data.incidents.map((inc: any) => (
              <div key={inc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ivory-200 px-3 py-2.5">
                <div>
                  <span className={inc.status === 'RESOLVED' ? 'badge-emerald mr-2' : 'badge-amber mr-2'}>{inc.severity} · {inc.status}</span>
                  <b>{inc.title}</b> <span className="text-imperial-400">({inc.source})</span>
                  <div className="text-[11px] text-imperial-600 mt-0.5">{inc.message}</div>
                </div>
                {inc.status !== 'RESOLVED' && (
                  <button type="button" onClick={() => resolveIncident(inc.id)} className="btn-outline py-1 px-3 text-xs">Mark Resolved</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
