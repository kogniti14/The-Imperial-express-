'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Wrench, ShieldAlert, CheckCircle2, AlertCircle, Clock, ExternalLink, RefreshCw, Power,
} from 'lucide-react';

function fmtDt(val?: string | null) {
  if (!val) return '—';
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function toLocalInput(val?: string | null) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminMaintenancePanel({ notify }: { notify: (msg: string) => void }) {
  const [status, setStatus] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [heading, setHeading] = useState('');
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [scheduledStartAt, setScheduledStartAt] = useState('');
  const [scheduledEndAt, setScheduledEndAt] = useState('');
  const [autoDeactivate, setAutoDeactivate] = useState(true);
  const [timezone, setTimezone] = useState('Asia/Kolkata');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/master/maintenance');
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Unable to load Maintenance Mode status.');
      else {
        setStatus(d.status);
        setHistory(d.history || []);
        setHeading(d.status.heading || '');
        setMessage(d.status.message || '');
        setReason(d.status.reason || '');
        setSupportEmail(d.status.supportEmail || '');
        setSupportPhone(d.status.supportPhone || '');
        setScheduledStartAt(toLocalInput(d.status.scheduledStartAt));
        setScheduledEndAt(toLocalInput(d.status.scheduledEndAt));
        setAutoDeactivate(Boolean(d.status.autoDeactivate));
        setTimezone(d.status.timezone || 'Asia/Kolkata');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function call(payload: Record<string, any>) {
    setError(null);
    const res = await fetch('/api/admin/master/maintenance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Action failed.');
    else {
      if (d.message) notify(d.message);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('ie:maintenance-changed'));
      }
      load();
    }
  }

  if (loading && !status) return <div className="card p-10 text-center text-sm text-imperial-500">Loading Website Maintenance Control…</div>;

  const badgeMap: Record<string, { label: string; cls: string }> = {
    ONLINE: { label: 'WEBSITE ONLINE', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
    SCHEDULED: { label: 'MAINTENANCE SCHEDULED', cls: 'bg-sky-100 text-sky-800 border-sky-300' },
    MAINTENANCE_ACTIVE: { label: 'MAINTENANCE MODE ACTIVE', cls: 'bg-amber-100 text-amber-900 border-amber-400' },
    EMERGENCY_ACTIVE: { label: 'EMERGENCY LOCKDOWN ACTIVE', cls: 'bg-rose-100 text-rose-900 border-rose-400' },
  };
  const badge = badgeMap[status?.state] || badgeMap.ONLINE;

  return (
    <div className="space-y-5">
      {/* Banner */}
      <div className={`rounded-2xl p-5 text-white border ${status?.emergencyLockdown ? 'bg-gradient-to-r from-rose-950 via-rose-900 to-imperial-950 border-rose-400/50' : status?.isLocked ? 'bg-gradient-to-r from-amber-950 via-imperial-900 to-imperial-950 border-amber-400/50' : 'bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 border-gold-500/30'}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
              {status?.emergencyLockdown ? <ShieldAlert className="h-6 w-6 text-rose-300" /> : <Wrench className="h-6 w-6 text-gold-400" />}
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">System Settings · Super Admin Only</div>
              <h2 className="font-serif text-2xl font-bold">Global Website Maintenance Mode</h2>
              <p className="text-xs text-ivory-300">Temporarily lock the entire public site, student/school portals &amp; normal admins while keeping exclusive Super Admin access.</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase ${badge.cls}`}>{badge.label}</span>
            <a href="/maintenance" target="_blank" rel="noreferrer" className="text-[11px] text-gold-300 hover:underline inline-flex items-center gap-1">
              Preview /maintenance <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* One-Click Actions + Access Matrix */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="card space-y-4 text-xs">
          <h3 className="font-serif text-xl font-bold text-imperial-950">Instant Availability Controls</h3>
          <div className="flex flex-wrap gap-2">
            {!status?.isLocked ? (
              <button
                type="button"
                onClick={() => call({ action: 'enable', reason, heading, message, scheduledEndAt: scheduledEndAt ? new Date(scheduledEndAt).toISOString() : null, autoDeactivate })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 font-bold"
              >
                <Power className="h-4 w-4" /> Enable Maintenance Mode
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => call({ action: 'disable' })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 font-bold"
                >
                  <CheckCircle2 className="h-4 w-4" /> Disable &amp; Restore Website
                </button>
                <button type="button" onClick={() => call({ action: 'extend', minutes: 30 })} className="btn-outline py-2 px-3 text-xs">+30 min</button>
                <button type="button" onClick={() => call({ action: 'extend', minutes: 60 })} className="btn-outline py-2 px-3 text-xs">+60 min</button>
              </>
            )}

            {!status?.emergencyLockdown && (
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm('Activate EMERGENCY LOCKDOWN? All public traffic, logins, student/school portals, and normal Admins will be blocked immediately. Only Super Admin keeps access.')) return;
                  call({ action: 'emergency_lockdown', reason: reason || 'Critical security incident — emergency lockdown' });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white px-4 py-2.5 font-bold"
              >
                <ShieldAlert className="h-4 w-4" /> Emergency Lockdown
              </button>
            )}
            <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            {[
              { who: 'Public Visitors', ok: !status?.isLocked },
              { who: 'Students & Parents', ok: !status?.isLocked },
              { who: 'Partner Schools', ok: !status?.isLocked },
              { who: 'Normal Admins / Staff', ok: !status?.isLocked },
              { who: 'Super Admin', ok: true },
              { who: 'Health & Webhooks', ok: true },
            ].map((row) => (
              <div key={row.who} className="flex items-center justify-between rounded-lg border border-ivory-200 px-3 py-2">
                <span className="font-medium text-imperial-800">{row.who}</span>
                <span className={row.ok ? 'badge-emerald text-[9px]' : 'badge-amber text-[9px]'}>{row.ok ? 'ALLOWED' : 'BLOCKED'}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Scheduling */}
        <div className="card space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-gold-700" />
            <h3 className="font-serif text-xl font-bold text-imperial-950">Schedule Maintenance Window</h3>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Start Date &amp; Time</label>
              <input type="datetime-local" className="input py-1.5 text-xs" value={scheduledStartAt} onChange={(e) => setScheduledStartAt(e.target.value)} />
            </div>
            <div>
              <label className="label">Expected Completion</label>
              <input type="datetime-local" className="input py-1.5 text-xs" value={scheduledEndAt} onChange={(e) => setScheduledEndAt(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 font-semibold text-imperial-800 cursor-pointer">
              <input type="checkbox" checked={autoDeactivate} onChange={(e) => setAutoDeactivate(e.target.checked)} />
              Automatically bring website back online at completion time
            </label>
            <input className="input py-1 text-xs w-36" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Asia/Kolkata" />
          </div>
          <button
            type="button"
            onClick={() => call({
              action: 'schedule',
              scheduledStartAt: scheduledStartAt ? new Date(scheduledStartAt).toISOString() : null,
              scheduledEndAt: scheduledEndAt ? new Date(scheduledEndAt).toISOString() : null,
              autoDeactivate,
              timezone,
              reason,
              heading,
              message,
            })}
            className="btn-gold w-full py-2 text-xs"
          >
            Save Scheduled Maintenance Window
          </button>
        </div>
      </div>

      {/* Customize Maintenance Page */}
      <div className="card space-y-3 text-xs">
        <h3 className="font-serif text-xl font-bold text-imperial-950">Customize Maintenance Page</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Heading</label>
            <input className="input py-1.5 text-xs" value={heading} onChange={(e) => setHeading(e.target.value)} />
          </div>
          <div>
            <label className="label">Internal / Displayed Reason</label>
            <input className="input py-1.5 text-xs" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Database upgrade / security patch" />
          </div>
        </div>
        <div>
          <label className="label">Announcement Message</label>
          <textarea rows={3} className="input py-1.5 text-xs" value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Support Email</label>
            <input className="input py-1.5 text-xs" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
          </div>
          <div>
            <label className="label">Support Phone</label>
            <input className="input py-1.5 text-xs" value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} />
          </div>
        </div>
        <button type="button" onClick={() => call({ action: 'update_content', heading, message, reason, supportEmail, supportPhone, timezone, autoDeactivate })} className="btn-primary py-2 px-5 text-xs">
          Save Maintenance Page Content
        </button>
      </div>

      {/* History */}
      <div className="table-wrap bg-white">
        <div className="px-4 py-3 border-b border-ivory-200 font-serif text-lg font-bold text-imperial-950">Maintenance &amp; Lockdown History</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-ivory-200 uppercase text-[10px] text-imperial-600">
            <tr>
              <th className="px-4 py-2.5">Timestamp</th>
              <th className="px-4 py-2.5">Mode</th>
              <th className="px-4 py-2.5">Action</th>
              <th className="px-4 py-2.5">Reason</th>
              <th className="px-4 py-2.5">Actor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {history.map((h) => (
              <tr key={h.id}>
                <td className="px-4 py-2 whitespace-nowrap">{fmtDt(h.createdAt)}</td>
                <td className="px-4 py-2"><span className={h.mode === 'EMERGENCY' ? 'badge-amber' : 'badge-navy'}>{h.mode}</span></td>
                <td className="px-4 py-2 font-mono font-bold">{h.action}</td>
                <td className="px-4 py-2 text-imperial-600">{h.reason || '—'}</td>
                <td className="px-4 py-2 text-imperial-500">{h.actor || '—'}</td>
              </tr>
            ))}
            {history.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-5 text-center text-imperial-500">No maintenance events recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
