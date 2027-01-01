'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';

export function AdminPaymentsPanel({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [view, setView] = useState<'transactions' | 'schools'>('transactions');
  const [onlinePayConfig, setOnlinePayConfig] = useState<any>(null);
  const [togglingPay, setTogglingPay] = useState(false);

  const loadPayConfig = useCallback(async () => {
    fetch('/api/public/payment-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setOnlinePayConfig(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadPayConfig();
  }, [loadPayConfig]);

  async function toggleOnlinePayment(nextEnabled: boolean) {
    setTogglingPay(true);
    try {
      const r = await fetch('/api/public/payment-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const d = await r.json();
      if (!r.ok) {
        notify?.(d.error || 'Could not update Online Payment setting.');
      } else {
        setOnlinePayConfig(d);
        notify?.(nextEnabled ? 'Online Payment ENABLED.' : 'Online Payment set to Coming Soon / Disabled.');
      }
    } finally {
      setTogglingPay(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (mode !== 'ALL') qs.set('mode', mode);
      if (status !== 'ALL') qs.set('status', status);
      if (q.trim()) qs.set('q', q.trim());
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await fetch(`/api/admin/payments?${qs.toString()}`);
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [mode, status, q, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  async function doAction(payload: Record<string, any>, msg: string) {
    const res = await fetch('/api/admin/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok) {
      notify(msg);
      await load();
    } else {
      notify(json.error || 'Action failed.');
    }
  }

  const s = data?.summary || {};
  const payments: any[] = data?.payments || [];
  const schoolReport: any[] = data?.schoolReport || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Payment Management</h2>
          <p className="text-xs text-imperial-600 mt-0.5 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Individual Registrations: <b>Online Only</b> • School Portal: <b>Online + Cash</b> (with unique receipt &amp; audit trail)
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3.5 text-xs shrink-0">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Online', val: formatCurrency(s.totalOnline || 0), tone: 'bg-sky-50 border-sky-200' },
          { label: 'Total Cash', val: formatCurrency(s.totalCash || 0), tone: 'bg-gold-50 border-gold-200' },
          { label: 'Total Collected', val: formatCurrency(s.totalCollected || 0), tone: 'bg-emerald-50 border-emerald-200' },
          { label: `Pending (${s.pendingCount || 0})`, val: formatCurrency(s.pendingAmount || 0), tone: 'bg-amber-50 border-amber-200' },
          { label: 'Failed Count', val: String(s.failedCount || 0), tone: 'bg-rose-50 border-rose-200' },
          { label: 'Refunds', val: formatCurrency(s.refundedAmount || 0), tone: 'bg-white' },
        ].map((k) => (
          <div key={k.label} className={`rounded-xl border border-ivory-300 p-3.5 ${k.tone}`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
            <div className="font-serif text-xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {/* View Switch & Filters */}
      {onlinePayConfig && (
        <div className={`rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 ${
          onlinePayConfig.enabled ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-amber-50 border-amber-300 text-amber-950'
        }`}>
          <div>
            <div className="font-bold">
              Online Payment Availability: {onlinePayConfig.enabled ? 'ENABLED' : 'COMING SOON / DISABLED'}
            </div>
            <div className="text-[11px] opacity-85">
              Gateway Credentials: <b>{onlinePayConfig.gatewayConfigured ? 'Configured' : 'Not Configured'}</b> &bull; Existing historical payment &amp; cash records are preserved.
            </div>
          </div>
          <button
            type="button"
            disabled={togglingPay}
            onClick={() => toggleOnlinePayment(!onlinePayConfig.enabled)}
            className={onlinePayConfig.enabled ? 'btn-outline py-1.5 px-3 text-xs border-rose-300 text-rose-700' : 'btn-primary py-1.5 px-3 text-xs bg-emerald-700 hover:bg-emerald-800'}
          >
            {onlinePayConfig.enabled ? 'Set to Coming Soon (Disable)' : 'Enable Online Payment'}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView('transactions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${view === 'transactions' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'}`}
          >
            All Transactions ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setView('schools')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${view === 'schools' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'}`}
          >
            School-wise Collection ({schoolReport.length})
          </button>
        </div>
      </div>

      {view === 'transactions' ? (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                placeholder="Search Student ID, School ID, receipt no., txn ID..."
                className="input py-2 pl-9 text-xs"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <select className="input py-2 text-xs" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="ALL">All Payment Modes</option>
              <option value="ONLINE">Online Only</option>
              <option value="CASH">Cash Only</option>
            </select>
            <select className="input py-2 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ALL">All Statuses</option>
              <option value="SUCCESS">Paid / Confirmed</option>
              <option value="PENDING_CASH_CONFIRMATION">Pending Cash Confirm</option>
              <option value="CREATED">Pending Online</option>
              <option value="FAILED">Failed</option>
              <option value="REFUNDED">Refunded</option>
            </select>
            <div className="flex gap-1.5">
              <input type="date" className="input py-1.5 text-[11px]" value={from} onChange={(e) => setFrom(e.target.value)} title="From date" />
              <input type="date" className="input py-1.5 text-[11px]" value={to} onChange={(e) => setTo(e.target.value)} title="To date" />
            </div>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Ref / Receipt</th>
                  <th className="px-4 py-3">Payer / Student / School</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Date / Collector</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {payments.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-6 text-center text-sm text-imperial-500">No transactions match the selected filters.</td></tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">
                        <div>{p.orderRef}</div>
                        <div className="text-imperial-500">{p.cashReceiptNumber || p.transactionRef || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <b>{p.payerName}</b>
                        <div className="text-imperial-500">{p.payerEmail}</div>
                        {(p.studentCode || p.registration?.student?.studentUid) && (
                          <div className="font-mono text-[10px] text-imperial-700">STU: {p.studentCode || p.registration?.student?.studentUid}</div>
                        )}
                        {(p.schoolCode || p.school?.schoolCode) && (
                          <div className="font-mono text-[10px] text-gold-700">SCH: {p.schoolCode || p.school?.schoolCode}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={p.paymentMode === 'CASH' ? 'badge-gold' : 'badge-navy'}>
                          {p.paymentMode || 'ONLINE'}
                        </span>
                        <div className="text-[10px] text-imperial-500 mt-0.5">{p.method || p.gateway}</div>
                      </td>
                      <td className="px-4 py-3 font-bold">{formatCurrency(p.amount)}</td>
                      <td className="px-4 py-3 text-xs text-imperial-600">
                        <div>{formatDate(p.collectionDate || p.createdAt)}</div>
                        {p.collectedByName && <div className="text-[10px]">By: {p.collectedByName}</div>}
                        {p.confirmedByName && <div className="text-[10px] text-emerald-700">Confirmed: {p.confirmedByName}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className={p.status === 'SUCCESS' ? 'badge-emerald' : p.status === 'REFUNDED' ? 'badge-navy' : p.status === 'PENDING_CASH_CONFIRMATION' ? 'badge-gold' : 'badge-rose'}>
                          {p.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {p.status === 'PENDING_CASH_CONFIRMATION' && (
                          <button
                            onClick={() => doAction({ action: 'confirm_cash', paymentId: p.id }, `Cash receipt ${p.cashReceiptNumber} confirmed!`)}
                            className="text-xs font-bold text-emerald-700 hover:underline"
                          >
                            Confirm Cash
                          </button>
                        )}
                        {p.status === 'SUCCESS' && (
                          <button
                            onClick={() => {
                              const reason = window.prompt('Refund reason:');
                              if (!reason) return;
                              doAction({ action: 'refund', paymentId: p.id, refundAmount: p.amount, reason }, 'Refund recorded.');
                            }}
                            className="text-xs font-bold text-rose-700 hover:underline"
                          >
                            Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
              <tr>
                <th className="px-4 py-3">School Code</th>
                <th className="px-4 py-3">School Name</th>
                <th className="px-4 py-3">Online Collected</th>
                <th className="px-4 py-3">Cash Collected</th>
                <th className="px-4 py-3">Pending</th>
                <th className="px-4 py-3">Total Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200">
              {schoolReport.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-imperial-500">No school-linked payments recorded yet.</td></tr>
              ) : (
                schoolReport.map((r) => (
                  <tr key={r.schoolCode}>
                    <td className="px-4 py-3 font-mono text-xs">{r.schoolCode}</td>
                    <td className="px-4 py-3 font-semibold">{r.schoolName}</td>
                    <td className="px-4 py-3">{formatCurrency(r.online)}</td>
                    <td className="px-4 py-3">{formatCurrency(r.cash)}</td>
                    <td className="px-4 py-3 text-amber-700">{formatCurrency(r.pending)}</td>
                    <td className="px-4 py-3 font-bold text-emerald-700">{formatCurrency(r.online + r.cash)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
