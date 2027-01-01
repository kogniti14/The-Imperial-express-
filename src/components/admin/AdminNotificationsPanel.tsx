'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  BulkActionToolbar,
  SelectAllCheckbox,
  exportRowsToCsv,
  useRowSelection,
} from '@/components/ui/UniversalBulkSelection';

const STATUS_BADGE: Record<string, string> = {
  ACCEPTED_BY_PROVIDER: 'bg-sky-100 text-sky-800',
  SENT: 'bg-sky-100 text-sky-800',
  DELIVERED: 'bg-emerald-100 text-emerald-800',
  OPENED: 'bg-purple-100 text-purple-800',
  FAILED: 'bg-rose-100 text-rose-800',
  BOUNCED: 'bg-rose-200 text-rose-900',
  SUPPRESSED: 'bg-rose-200 text-rose-900',
  LOGGED_NOT_CONFIGURED: 'bg-amber-100 text-amber-800',
};

export function AdminNotificationsPanel({ notify }: { notify?: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<'logs' | 'templates'>('logs');
  const [loading, setLoading] = useState(true);
  const [providerStatus, setProviderStatus] = useState<{ configured: boolean; provider: string; from: string }>({
    configured: false,
    provider: 'NONE',
    from: 'info@theimperialexpress.com',
  });
  const [summary, setSummary] = useState({
    total: 0,
    acceptedByProvider: 0,
    delivered: 0,
    opened: 0,
    failedOrBounced: 0,
    notConfigured: 0,
  });
  const [logs, setLogs] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [editingTpl, setEditingTpl] = useState<any>(null);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [testEmailTo, setTestEmailTo] = useState('info@theimperialexpress.com');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const sel = useRowSelection(logs.map((l) => l.id), logs.length);

  async function runBulkLogs(actionId: string) {
    if (actionId === 'EXPORT') {
      const target = logs.filter((l) => sel.isSelected(l.id));
      exportRowsToCsv(
        'Selected-Email-Logs.csv',
        ['Recipient', 'Event Type', 'Ref ID', 'Subject', 'Provider', 'Status', 'Accepted At', 'Delivered At', 'Opened At'],
        target.map((l) => [l.recipient, l.eventType || l.templateCode || '', l.relatedId || '', l.subject || '', l.provider || '', l.status, l.acceptedAt || '', l.deliveredAt || '', l.openedAt || ''])
      );
      setMsg(`Exported ${target.length} email log(s).`);
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_retry', logIds: sel.selectedIds }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Bulk retry failed.');
      else {
        setMsg(`Retried: ${d.succeeded} accepted${d.failed?.length ? `, ${d.failed.length} skipped/failed` : ''}.`);
        sel.clearSelection();
        await loadLogs();
      }
    } finally {
      setBusy(false);
    }
  }

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ view: 'logs' });
      if (q.trim()) sp.set('q', q.trim());
      if (statusFilter) sp.set('status', statusFilter);
      const r = await fetch(`/api/admin/notifications?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        if (d.providerStatus) setProviderStatus(d.providerStatus);
        if (d.summary) setSummary(d.summary);
        setLogs(Array.isArray(d.logs) ? d.logs : []);
      }
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter]);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/admin/notifications?view=templates', { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        if (d.providerStatus) setProviderStatus(d.providerStatus);
        setTemplates(Array.isArray(d.templates) ? d.templates : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'logs') loadLogs();
    else loadTemplates();
  }, [subTab, loadLogs, loadTemplates]);

  async function retryLog(logId: string) {
    setErr(null);
    setMsg(null);
    const r = await fetch('/api/admin/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'retry_log', logId }),
    });
    const d = await r.json();
    if (!r.ok || !d.success) setErr(d.error || `Retry outcome: ${d.deliveryStage || 'FAILED'}`);
    else {
      const text = `Email re-dispatched (${d.deliveryStage}).`;
      setMsg(text);
      notify?.(text);
    }
    await loadLogs();
  }

  async function sendTestEmail() {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test_email', to: testEmailTo }),
      });
      const d = await r.json();
      if (!r.ok || !d.success) {
        setErr(d.error || `Test email status: ${d.deliveryStage}`);
      } else {
        setMsg(`Test email accepted by ${d.provider} (Stage: ${d.deliveryStage}${d.providerMessageId ? `, ID: ${d.providerMessageId}` : ''}).`);
      }
      await loadLogs();
    } finally {
      setBusy(false);
    }
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTpl) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_template',
          code: editingTpl.code,
          subject: editingTpl.subject,
          body: editingTpl.body,
          isActive: editingTpl.isActive,
        }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not save template.');
      else {
        setMsg(`Template "${editingTpl.code}" saved successfully.`);
        setEditingTpl(null);
        await loadTemplates();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <Mail className="h-6 w-6 text-gold-600" /> Email Notification Center &amp; Templates
          </h2>
          <p className="text-xs text-imperial-600">
            Separate tracking for <b>Accepted by Provider</b>, <b>Delivered</b> (via webhook), and <b>Opened</b>. Sender: <b>{providerStatus.from}</b>
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setSubTab('logs')} className={subTab === 'logs' ? 'btn-primary text-xs' : 'btn-outline text-xs'}>
            <Mail className="h-3.5 w-3.5" /> Delivery Logs
          </button>
          <button type="button" onClick={() => setSubTab('templates')} className={subTab === 'templates' ? 'btn-primary text-xs' : 'btn-outline text-xs'}>
            <FileText className="h-3.5 w-3.5" /> Email Templates
          </button>
        </div>
      </div>

      {!providerStatus.configured && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 text-xs text-amber-900 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <b>Email provider not configured yet on server.</b> Add <code>RESEND_API_KEY</code> (recommended) or <code>SMTP_HOST / SMTP_USER / SMTP_PASS</code> in Hostinger environment variables. Until then, emails are recorded safely as <b>LOGGED_NOT_CONFIGURED</b> and never falsely shown as Sent.
          </div>
        </div>
      )}

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      {subTab === 'logs' && (
        <div className="space-y-4">
          {/* 3-Stage Distinct Lifecycle KPIs (Clickable Filters) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
            {[
              { label: 'Total Logged', val: summary.total, cls: 'text-imperial-950', filterVal: '' },
              { label: '1. Accepted by Provider', val: summary.acceptedByProvider, cls: 'text-sky-700', filterVal: 'ACCEPTED_BY_PROVIDER' },
              { label: '2. Delivered', val: summary.delivered, cls: 'text-emerald-700', filterVal: 'DELIVERED' },
              { label: '3. Opened', val: summary.opened, cls: 'text-purple-700', filterVal: 'OPENED' },
              { label: 'Failed / Bounced', val: summary.failedOrBounced, cls: 'text-rose-700', filterVal: 'FAILED' },
              { label: 'Not Configured', val: summary.notConfigured, cls: 'text-amber-700', filterVal: 'LOGGED_NOT_CONFIGURED' },
            ].map((k) => {
              const isActive = statusFilter === k.filterVal;
              return (
                <button
                  key={k.label}
                  type="button"
                  onClick={() => setStatusFilter(k.filterVal)}
                  className={`card p-3 cursor-pointer hover:border-gold-400 hover:shadow-md transition text-center ${isActive ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
                >
                  <div className="text-[10px] font-bold uppercase text-imperial-500">{k.label}</div>
                  <div className={`text-2xl font-bold mt-0.5 tabular-nums ${k.cls}`}>{k.val}</div>
                  <div className="text-[9px] text-imperial-400">Filter →</div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-3" />
                <input className="input pl-8 py-2 text-xs" placeholder="Search email, Ticket ID, event, subject…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <select className="input py-2 text-xs max-w-[200px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">All Statuses</option>
                <option value="ACCEPTED_BY_PROVIDER">Accepted by Provider</option>
                <option value="DELIVERED">Delivered</option>
                <option value="OPENED">Opened</option>
                <option value="FAILED">Failed</option>
                <option value="BOUNCED">Bounced</option>
                <option value="LOGGED_NOT_CONFIGURED">Not Configured</option>
              </select>
              <button type="button" onClick={loadLogs} className="btn-outline py-2 px-3 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="flex gap-2">
              <input className="input py-1.5 text-xs w-52" value={testEmailTo} onChange={(e) => setTestEmailTo(e.target.value)} placeholder="test@example.com" />
              <button type="button" disabled={busy} onClick={sendTestEmail} className="btn-gold py-1.5 px-3 text-xs">
                <Send className="h-3.5 w-3.5" /> Send Test
              </button>
            </div>
          </div>

          <BulkActionToolbar
            selectedCount={sel.effectiveCount}
            pageCount={logs.length}
            onClear={sel.clearSelection}
            busy={busy}
            onAction={runBulkLogs}
            actions={[
              { id: 'EXPORT', label: 'Export Selected', variant: 'default' },
              { id: 'RETRY', label: 'Retry Failed Selected', variant: 'gold' },
            ]}
          />

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="p-3 w-10">
                    <SelectAllCheckbox
                      checked={sel.isAllOnPageSelected}
                      indeterminate={sel.isIndeterminate}
                      onChange={sel.toggleAllOnPage}
                    />
                  </th>
                  <th className="p-3">Recipient &amp; Ref</th>
                  <th className="p-3">Event &amp; Subject</th>
                  <th className="p-3">Provider</th>
                  <th className="p-3">Accepted / Delivered / Opened</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {!loading && logs.length === 0 && (
                  <tr><td colSpan={7} className="p-8 text-center text-imperial-500">No email notifications logged yet.</td></tr>
                )}
                {logs.map((lg) => (
                  <tr key={lg.id} className={`hover:bg-ivory-100/50 ${sel.isSelected(lg.id) ? 'bg-gold-50/60' : ''}`}>
                    <td className="p-3">
                      <input
                        type="checkbox"
                        aria-label={`Select log ${lg.recipient}`}
                        checked={sel.isSelected(lg.id)}
                        onChange={() => sel.toggleOne(lg.id)}
                        className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
                      />
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-imperial-950">{lg.recipient}</div>
                      {lg.relatedId && <div className="font-mono text-[10px] text-gold-700 font-bold">{lg.relatedId}</div>}
                      {lg.userType && <span className="text-[9px] text-imperial-400">{lg.userType}</span>}
                    </td>
                    <td className="p-3 max-w-xs">
                      <div className="font-semibold text-imperial-900 truncate">{lg.subject || '—'}</div>
                      <div className="text-[10px] text-imperial-500">{lg.eventType || lg.templateCode || 'EMAIL'}</div>
                      {lg.error && <div className="text-[10px] text-rose-700 mt-0.5 truncate" title={lg.error}>{lg.error}</div>}
                    </td>
                    <td className="p-3 text-[10px] font-mono">
                      <div>{lg.provider || '—'}</div>
                      {lg.providerMessageId && <div className="text-imperial-400 truncate max-w-[100px]" title={lg.providerMessageId}>{lg.providerMessageId}</div>}
                    </td>
                    <td className="p-3 text-[10px] space-y-0.5 whitespace-nowrap">
                      <div><b>A:</b> {lg.acceptedAt ? new Date(lg.acceptedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</div>
                      <div className="text-emerald-700"><b>D:</b> {lg.deliveredAt ? new Date(lg.deliveredAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</div>
                      <div className="text-purple-700"><b>O:</b> {lg.openedAt ? new Date(lg.openedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${STATUS_BADGE[lg.status] || 'bg-slate-100 text-slate-700'}`}>
                        {lg.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {['FAILED', 'LOGGED_NOT_CONFIGURED'].includes(lg.status) && !['EMAIL_OTP', 'PASSWORD_RESET'].includes(lg.eventType || lg.templateCode || '') && (
                        <button type="button" onClick={() => retryLog(lg.id)} className="text-xs font-bold text-gold-700 hover:underline inline-flex items-center gap-1">
                          <RotateCcw className="h-3 w-3" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'templates' && (
        <div className="grid md:grid-cols-2 gap-3">
          {templates.map((tpl) => (
            <div key={tpl.code} className="card space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-imperial-950">{tpl.name}</div>
                  <div className="font-mono text-[10px] text-gold-700">{tpl.code}</div>
                </div>
                <span className={tpl.isActive ? 'badge-emerald text-[10px]' : 'badge-amber text-[10px]'}>
                  {tpl.isActive ? 'Active' : 'Disabled'}
                </span>
              </div>
              <div className="text-imperial-700 font-semibold truncate">{tpl.subject}</div>
              <p className="text-[11px] text-imperial-500 line-clamp-2 whitespace-pre-line">{tpl.body}</p>
              <div className="flex justify-end pt-1">
                <button type="button" onClick={() => setEditingTpl({ ...tpl })} className="btn-outline py-1 px-2.5 text-[11px]">
                  <Eye className="h-3 w-3" /> Edit / Preview
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editingTpl && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveTemplate} className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-imperial-950">{editingTpl.name}</h3>
                <div className="font-mono text-[10px] text-gold-700">{editingTpl.code}</div>
              </div>
              <label className="flex items-center gap-1.5 font-bold">
                <input type="checkbox" checked={Boolean(editingTpl.isActive)} onChange={(e) => setEditingTpl({ ...editingTpl, isActive: e.target.checked })} /> Enabled
              </label>
            </div>
            <div>
              <label className="label">Email Subject</label>
              <input className="input" required value={editingTpl.subject || ''} onChange={(e) => setEditingTpl({ ...editingTpl, subject: e.target.value })} />
            </div>
            <div>
              <label className="label">Email Body (keep placeholders like &#123;&#123;ticketId&#125;&#125;, &#123;&#123;name&#125;&#125;)</label>
              <textarea rows={8} className="input font-mono text-[11px]" required value={editingTpl.body || ''} onChange={(e) => setEditingTpl({ ...editingTpl, body: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditingTpl(null)} className="btn-outline px-4 py-2 text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-gold px-4 py-2 text-xs font-bold">{busy ? 'Saving…' : 'Save Template'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
