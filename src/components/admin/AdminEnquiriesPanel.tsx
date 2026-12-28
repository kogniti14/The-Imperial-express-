'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Mail, RefreshCw, Search, Send } from 'lucide-react';
import {
  ENQUIRY_CATEGORIES,
  ENQUIRY_CATEGORY_LABELS,
  ENQUIRY_STATUSES,
  ENQUIRY_STATUS_LABELS,
} from '@/lib/contact-constants';

export function AdminEnquiriesPanel({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [notesText, setNotesText] = useState('');

  const buildQs = useCallback(() => {
    const qs = new URLSearchParams();
    if (q.trim()) qs.set('q', q.trim());
    if (category !== 'ALL') qs.set('category', category);
    if (status !== 'ALL') qs.set('status', status);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    return qs;
  }, [q, category, status, from, to]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/enquiries?${buildQs().toString()}`);
      setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [buildQs]);

  useEffect(() => {
    load();
  }, [load]);

  async function doAction(payload: Record<string, any>, msg: string) {
    const res = await fetch('/api/admin/enquiries', {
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

  const c = data?.counts || {};
  const list: any[] = data?.enquiries || [];
  const staffUsers: any[] = data?.staffUsers || [];
  const selected = list.find((e) => e.id === selectedId) || list[0] || null;

  useEffect(() => {
    setNotesText(selected?.internalNotes || '');
  }, [selected?.id, selected?.internalNotes]);

  const exportUrl = `/api/admin/enquiries?${buildQs().toString()}&format=csv`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Contact Enquiries</h2>
          <p className="text-xs text-imperial-600">
            Automated two-way email tracking (admin info@theimperialexpress.com + visitor acknowledgement).
          </p>
        </div>
        <div className="flex gap-2">
          <a href={exportUrl} className="btn-outline py-2 px-3.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          <button type="button" onClick={load} className="btn-outline py-2 px-3.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Enquiries', val: c.total ?? 0, tone: 'bg-white' },
          { label: 'New / Received', val: c.newCount ?? 0, tone: 'bg-sky-50 border-sky-200' },
          { label: 'In Progress', val: c.inProgress ?? 0, tone: 'bg-amber-50 border-amber-200' },
          { label: 'Resolved / Closed', val: c.resolved ?? 0, tone: 'bg-emerald-50 border-emerald-200' },
        ].map((k) => (
          <div key={k.label} className={`rounded-xl border border-ivory-300 p-3.5 ${k.tone}`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            placeholder="Search Enquiry ID, visitor name, or email..."
            className="input py-2 pl-9 text-xs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select className="input py-2 text-xs" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="ALL">All Categories</option>
          {ENQUIRY_CATEGORIES.map((cat) => <option key={cat.key} value={cat.key}>{cat.label}</option>)}
        </select>
        <select className="input py-2 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="ALL">All Statuses</option>
          {ENQUIRY_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <div className="flex gap-1.5">
          <input type="date" className="input py-1.5 text-[11px]" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" className="input py-1.5 text-[11px]" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-2.5 max-h-[650px] overflow-y-auto pr-1">
          {list.length === 0 ? (
            <div className="card text-sm text-imperial-500">No contact enquiries match the current filters.</div>
          ) : (
            list.map((eq) => {
              const active = selected?.id === eq.id;
              return (
                <button
                  key={eq.id}
                  type="button"
                  onClick={() => setSelectedId(eq.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition space-y-1 ${
                    active ? 'border-gold-500 bg-gold-50/60 shadow-sm' : 'border-ivory-300 bg-white hover:border-gold-300'
                  }`}
                >
                  <div className="flex justify-between items-center text-[10px]">
                    <span className="font-mono font-bold text-imperial-950">{eq.enquiryNumber || eq.id.slice(0, 10)}</span>
                    <span className="badge-navy text-[10px]">{ENQUIRY_STATUS_LABELS[eq.status] || eq.status}</span>
                  </div>
                  <div className="font-bold text-xs text-imperial-950 truncate">{eq.subject}</div>
                  <div className="text-[11px] text-imperial-600 truncate">{eq.name} • {eq.email}</div>
                  <div className="text-[10px] text-gold-700 font-semibold">{ENQUIRY_CATEGORY_LABELS[eq.category] || eq.category}</div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {!selected ? (
            <div className="card text-sm text-imperial-500">Select an enquiry to view full details, email status, and respond.</div>
          ) : (
            <div className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ivory-200 pb-3">
                <div>
                  <div className="font-mono text-xs font-bold text-gold-700">{selected.enquiryNumber || selected.id}</div>
                  <h3 className="font-serif text-xl font-bold text-imperial-950">{selected.subject}</h3>
                  <div className="text-xs text-imperial-600 mt-0.5">
                    {selected.name} • {selected.email} {selected.phone ? `• ${selected.phone}` : ''}
                  </div>
                  {selected.school && <div className="text-xs text-imperial-500">School: {selected.school}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => doAction({ action: 'retry_emails', enquiryId: selected.id }, 'Both emails retried.')}
                  className="btn-outline py-1.5 px-3 text-[11px]"
                >
                  <Mail className="h-3.5 w-3.5" /> Retry Emails
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5 text-[11px]">
                <div className="rounded-lg bg-ivory-100 p-2.5">
                  <span className="text-imperial-500 font-semibold">Admin Email (info@): </span>
                  <b className={selected.adminEmailStatus === 'SENT' ? 'text-emerald-700' : 'text-amber-700'}>
                    {selected.adminEmailStatus}
                  </b>
                </div>
                <div className="rounded-lg bg-ivory-100 p-2.5">
                  <span className="text-imperial-500 font-semibold">Visitor Ack Email: </span>
                  <b className={selected.visitorEmailStatus === 'SENT' ? 'text-emerald-700' : 'text-amber-700'}>
                    {selected.visitorEmailStatus}
                  </b>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] font-bold uppercase text-imperial-500 block mb-1">Status</label>
                  <select
                    className="input py-1.5 text-xs"
                    value={selected.status}
                    onChange={(e) => doAction({ action: 'status', enquiryId: selected.id, status: e.target.value }, 'Status updated.')}
                  >
                    {ENQUIRY_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold uppercase text-imperial-500 block mb-1">Assign Staff</label>
                  <select
                    className="input py-1.5 text-xs"
                    value={selected.assignedToId || ''}
                    onChange={(e) => {
                      const st = staffUsers.find((u) => u.id === e.target.value);
                      doAction(
                        { action: 'assign', enquiryId: selected.id, assignedToId: st?.id || '', assignedToName: st?.name || '' },
                        st ? `Assigned to ${st.name}` : 'Unassigned.'
                      );
                    }}
                  >
                    <option value="">Unassigned</option>
                    {staffUsers.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
                  </select>
                </div>
              </div>

              <div className="rounded-xl bg-ivory-100 p-3.5 text-xs whitespace-pre-line text-imperial-900">
                {selected.message}
              </div>

              {selected.reply && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950">
                  <div className="font-bold text-[10px] uppercase text-emerald-700 mb-1">Sent Response</div>
                  <div className="whitespace-pre-line">{selected.reply}</div>
                </div>
              )}

              <div className="space-y-2 border-t border-ivory-200 pt-3">
                <textarea
                  rows={3}
                  placeholder="Write response to visitor (emails visitor automatically)..."
                  className="input text-xs"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!replyText.trim()) return;
                    await doAction(
                      { action: 'reply', enquiryId: selected.id, reply: replyText, status: 'RESPONDED' },
                      'Reply saved & sent to visitor!'
                    );
                    setReplyText('');
                  }}
                  className="btn-primary py-1.5 px-4 text-xs"
                >
                  <Send className="h-3.5 w-3.5" /> Send Reply
                </button>
              </div>

              <div className="space-y-2 border-t border-ivory-200 pt-3">
                <label className="text-[10px] font-bold uppercase text-imperial-500 block">Internal Admin Notes</label>
                <div className="flex gap-2">
                  <input
                    className="input py-1.5 text-xs flex-1"
                    placeholder="Private follow-up note..."
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => doAction({ action: 'notes', enquiryId: selected.id, internalNotes: notesText }, 'Internal notes saved.')}
                    className="btn-outline py-1.5 px-3 text-xs"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
