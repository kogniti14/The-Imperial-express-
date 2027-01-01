'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Mail,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  getTicketSlaInfo,
} from '@/lib/support-constants';

export function AdminSupportPanel({ notify }: { notify: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<'tickets' | 'knowledge' | 'suggestions'>('tickets');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState('IN_PROGRESS');
  const [noteText, setNoteText] = useState('');
  const [kbForm, setKbForm] = useState({ title: '', category: 'GENERAL', content: '', keywords: '' });
  const [aiStatus, setAiStatus] = useState<any>(null);

  useEffect(() => {
    fetch('/api/admin/support/openai-status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.status) setAiStatus(d.status); })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (filterStatus) qs.set('status', filterStatus);
      if (filterCategory) qs.set('category', filterCategory);
      if (filterPriority) qs.set('priority', filterPriority);
      const res = await fetch(`/api/admin/support?${qs.toString()}`);
      const json = await res.json();
      setData(json);
    } finally {
      setLoading(false);
    }
  }, [search, filterStatus, filterCategory, filterPriority]);

  useEffect(() => {
    load();
  }, [load]);

  async function adminAction(payload: Record<string, any>, successMsg: string) {
    const res = await fetch('/api/admin/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (res.ok) {
      notify(successMsg);
      await load();
      return json;
    }
    notify(json.error || 'Action failed.');
    return null;
  }

  const m = data?.metrics || {};
  const tickets: any[] = data?.tickets || [];
  const selected = tickets.find((t) => t.id === selectedId) || tickets[0] || null;
  const kbArticles: any[] = data?.kbArticles || [];
  const suggestions: any[] = data?.suggestions || [];
  const staffUsers: any[] = data?.staffUsers || [];
  const pendingSugCount = suggestions.filter((s) => s.status === 'PENDING').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">AI Agentic Support Management</h2>
          <p className="text-xs text-imperial-600 mt-0.5">
            24–48 hour SLA tracking, dual email delivery logs, human escalation inbox &amp; admin-approved AI Knowledge Base.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3.5 text-xs shrink-0">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Live OpenAI Responses API Engine Status (Honest, Zero Secrets Exposed) */}
      {aiStatus && (
        <div className={`rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 ${
          aiStatus.configured && aiStatus.enabled
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            : 'bg-amber-50/70 border-amber-200 text-amber-950'
        }`}>
          <div className="space-y-0.5">
            <div className="font-bold flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${aiStatus.configured && aiStatus.enabled ? 'bg-emerald-600' : 'bg-amber-500'}`} />
              OpenAI Responses API: {aiStatus.configured && aiStatus.enabled ? `Connected (${aiStatus.model})` : 'Not Configured — Running Grounded Fallback Engine'}
            </div>
            <div className="text-[11px] opacity-85">
              File Search Vector Store: <b>{aiStatus.vectorStoreConfigured ? 'Connected' : 'Not Set'}</b> &bull;
              Today&apos;s Calls: <b>{aiStatus.dailyRequestsToday} / {aiStatus.dailyLimit}</b> &bull;
              Tokens Today: <b>{aiStatus.totalTokensToday}</b>
              {aiStatus.lastError && <span className="text-rose-700 font-semibold"> &bull; Last Error: {aiStatus.lastError}</span>}
            </div>
          </div>
          {!aiStatus.configured && (
            <span className="text-[10px] font-semibold bg-white/80 border border-amber-300 px-2.5 py-1 rounded-lg">
              Set OPENAI_API_KEY in Hostinger env to activate live ChatGPT
            </span>
          )}
        </div>
      )}

      {/* KPI Strip (Clickable Filters) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          { label: 'Total', val: m.total ?? 0, tone: 'bg-white', status: '' },
          { label: 'New', val: m.newTickets ?? 0, tone: 'bg-sky-50 border-sky-200', status: 'NEW' },
          { label: 'Open', val: m.open ?? 0, tone: 'bg-indigo-50 border-indigo-200', status: 'OPEN' },
          { label: 'In Progress', val: m.inProgress ?? 0, tone: 'bg-amber-50 border-amber-200', status: 'IN_PROGRESS' },
          { label: 'Awaiting User', val: m.awaitingUser ?? 0, tone: 'bg-purple-50 border-purple-200', status: 'AWAITING_USER' },
          { label: 'Resolved', val: m.resolved ?? 0, tone: 'bg-emerald-50 border-emerald-200', status: 'RESOLVED' },
          { label: 'Overdue >48h', val: m.overdue ?? 0, tone: (m.overdue || 0) > 0 ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-white', status: 'OPEN' },
          { label: 'Avg Res (hrs)', val: m.avgResolutionHours ?? 0, tone: 'bg-gold-50 border-gold-200', status: 'RESOLVED' },
        ].map((k) => {
          const isPrimary = k.label !== 'Overdue >48h' && k.label !== 'Avg Res (hrs)';
          const isActive = isPrimary && subTab === 'tickets' && filterStatus === k.status;
          return (
            <button
              key={k.label}
              type="button"
              onClick={() => { setSubTab('tickets'); setFilterStatus(k.status); }}
              className={`rounded-xl border border-ivory-300 p-3 text-left cursor-pointer hover:border-gold-400 hover:shadow-md transition ${k.tone} ${isActive ? 'ring-2 ring-gold-500' : ''}`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
              <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
            </button>
          );
        })}
      </div>

      {/* Satisfaction + Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ivory-300 pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('tickets')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              subTab === 'tickets' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'
            }`}
          >
            Support Tickets ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('knowledge')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              subTab === 'knowledge' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Approved Knowledge Base ({kbArticles.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('suggestions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              subTab === 'suggestions' ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> AI Suggestions ({pendingSugCount} pending)
          </button>
        </div>

        <div className="text-xs text-imperial-600">
          User Satisfaction:{' '}
          <b className="text-imperial-950">
            {m.satisfactionScore ? `${m.satisfactionScore} / 5 (${m.satisfactionCount} responses)` : 'No ratings yet'}
          </b>
        </div>
      </div>

      {/* TICKETS TAB */}
      {subTab === 'tickets' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                placeholder="Search Ticket ID, email, Student ID, School ID..."
                className="input py-2 pl-9 text-xs"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="input py-2 text-xs" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">All Statuses</option>
              {TICKET_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <select className="input py-2 text-xs" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
              <option value="">All Categories</option>
              {SUPPORT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <select className="input py-2 text-xs" value={filterPriority} onChange={(e) => setFilterPriority(e.target.value)}>
              <option value="">All Priorities</option>
              {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Ticket List */}
            <div className="lg:col-span-5 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
              {tickets.length === 0 ? (
                <div className="card text-sm text-imperial-500">No tickets match the current filters.</div>
              ) : (
                tickets.map((t) => {
                  const sla = getTicketSlaInfo(t);
                  const active = selected?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => { setSelectedId(t.id); setReplyStatus(t.status); }}
                      className={`w-full text-left rounded-xl border p-3.5 transition space-y-1.5 ${
                        active ? 'border-gold-500 bg-gold-50/60 shadow-sm' : 'border-ivory-300 bg-white hover:border-gold-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold text-imperial-950">{t.ticketNumber}</span>
                        <span className="badge-navy text-[10px]">{TICKET_STATUS_LABELS[t.status] || t.status}</span>
                      </div>
                      <div className="font-bold text-xs text-imperial-950 line-clamp-1">{t.subject}</div>
                      <div className="text-[11px] text-imperial-600 truncate">
                        {t.name} • {t.email}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                        <span className="rounded bg-ivory-200 px-1.5 py-0.5 font-semibold">{t.priority}</span>
                        <span className="text-imperial-500">{SUPPORT_CATEGORY_LABELS[t.category] || t.category}</span>
                        {sla.state === 'OVERDUE' && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 text-rose-800 px-1.5 py-0.5 font-bold ml-auto">
                            <AlertTriangle className="h-2.5 w-2.5" /> Overdue ({sla.elapsedLabel})
                          </span>
                        )}
                        {sla.state === 'APPROACHING_48H' && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 text-amber-800 px-1.5 py-0.5 font-bold ml-auto">
                            <Clock className="h-2.5 w-2.5" /> {sla.elapsedLabel}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Ticket Detail */}
            <div className="lg:col-span-7">
              {!selected ? (
                <div className="card text-sm text-imperial-500">Select a ticket to inspect conversation history, SLA, email status &amp; reply.</div>
              ) : (
                <div className="card space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ivory-200 pb-3">
                    <div>
                      <div className="font-mono text-xs font-bold text-gold-700">{selected.ticketNumber}</div>
                      <h3 className="font-serif text-xl font-bold text-imperial-950">{selected.subject}</h3>
                      <div className="text-xs text-imperial-600 mt-0.5">
                        {selected.name} • {selected.email} {selected.phone ? `• ${selected.phone}` : ''}
                      </div>
                      <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] text-imperial-600">
                        {selected.studentCode && <span className="badge-navy">Student: {selected.studentCode}</span>}
                        {selected.schoolCode && <span className="badge-navy">School: {selected.schoolCode}</span>}
                        {selected.userCategory && <span className="badge-gold">{selected.userCategory}</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => adminAction({ action: 'retry_emails', ticketId: selected.id }, 'Email notifications retried.')}
                      className="btn-outline py-1.5 px-3 text-[11px] shrink-0"
                    >
                      <Mail className="h-3.5 w-3.5" /> Retry Emails
                    </button>
                  </div>

                  {/* Email delivery & SLA status */}
                  <div className="grid sm:grid-cols-3 gap-2.5 text-[11px]">
                    <div className="rounded-lg bg-ivory-100 p-2.5">
                      <div className="text-imperial-500 font-semibold">User Email</div>
                      <div className={`font-bold mt-0.5 ${selected.userEmailStatus === 'SENT' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {selected.userEmailStatus}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ivory-100 p-2.5">
                      <div className="text-imperial-500 font-semibold">Admin Email (info@)</div>
                      <div className={`font-bold mt-0.5 ${selected.adminEmailStatus === 'SENT' ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {selected.adminEmailStatus}
                      </div>
                    </div>
                    <div className="rounded-lg bg-ivory-100 p-2.5">
                      <div className="text-imperial-500 font-semibold">Elapsed / Target</div>
                      <div className="font-bold text-imperial-950 mt-0.5">
                        {getTicketSlaInfo(selected).elapsedLabel} / {selected.slaTargetHours || 48}h
                      </div>
                    </div>
                  </div>

                  {/* Controls: Status, Priority, Assign */}
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-imperial-500 block mb-1">Status</label>
                      <select
                        className="input py-1.5 text-xs"
                        value={selected.status}
                        onChange={(e) => adminAction({ action: 'status', ticketId: selected.id, status: e.target.value }, 'Status updated.')}
                      >
                        {TICKET_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-imperial-500 block mb-1">Priority</label>
                      <select
                        className="input py-1.5 text-xs"
                        value={selected.priority}
                        onChange={(e) => adminAction({ action: 'priority', ticketId: selected.id, priority: e.target.value }, 'Priority updated.')}
                      >
                        {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-imperial-500 block mb-1">Assign Staff</label>
                      <select
                        className="input py-1.5 text-xs"
                        value={selected.assignedToId || ''}
                        onChange={(e) => {
                          const staff = staffUsers.find((u) => u.id === e.target.value);
                          adminAction(
                            { action: 'assign', ticketId: selected.id, assignedToId: staff?.id || '', assignedToName: staff?.name || '' },
                            staff ? `Assigned to ${staff.name}` : 'Unassigned.'
                          );
                        }}
                      >
                        <option value="">Unassigned</option>
                        {staffUsers.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
                      </select>
                    </div>
                  </div>

                  {/* AI Summary */}
                  {(selected.aiSummary || selected.troubleshootingSteps || selected.escalationReason) && (
                    <div className="rounded-xl border border-gold-200 bg-gold-50/60 p-3 text-xs space-y-1">
                      <div className="font-bold text-imperial-950 flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-gold-700" /> AI Escalation Context
                      </div>
                      {selected.aiSummary && <div><b>Summary:</b> {selected.aiSummary}</div>}
                      {selected.troubleshootingSteps && <div><b>Steps tried:</b> {selected.troubleshootingSteps}</div>}
                      {selected.escalationReason && <div><b>Escalation reason:</b> {selected.escalationReason}</div>}
                    </div>
                  )}

                  {/* Original Description */}
                  <div className="rounded-xl bg-ivory-100 p-3.5 text-xs whitespace-pre-line text-imperial-900">
                    {selected.message}
                  </div>

                  {/* Attachments */}
                  {selected.attachments?.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-imperial-700">Attachments ({selected.attachments.length})</div>
                      <div className="flex flex-wrap gap-2">
                        {selected.attachments.map((att: any) => (
                          <a
                            key={att.id}
                            href={att.dataUri}
                            download={att.fileName}
                            className="rounded-lg border border-ivory-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-imperial-800 hover:border-gold-400"
                          >
                            {att.fileName}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Replies & Internal Notes */}
                  {selected.replies?.length > 0 && (
                    <div className="space-y-2 border-t border-ivory-200 pt-3">
                      <div className="text-[11px] font-bold text-imperial-700">Conversation Thread</div>
                      {selected.replies.map((rp: any) => (
                        <div
                          key={rp.id}
                          className={`rounded-lg p-2.5 text-xs border ${
                            rp.isInternal
                              ? 'bg-amber-50 border-amber-200 text-amber-950'
                              : 'bg-white border-ivory-300 text-imperial-900'
                          }`}
                        >
                          <div className="flex justify-between text-[10px] text-imperial-500 mb-0.5">
                            <b>
                              {rp.senderName} ({rp.senderRole})
                              {rp.isInternal ? ' • INTERNAL NOTE (Hidden from user)' : ''}
                            </b>
                            <span>{new Date(rp.createdAt).toLocaleString('en-IN')}</span>
                          </div>
                          <div className="whitespace-pre-line">{rp.message}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Reply Form */}
                  <div className="space-y-2 border-t border-ivory-200 pt-3">
                    <textarea
                      rows={3}
                      placeholder="Reply to applicant (emails the user automatically)..."
                      className="input text-xs"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <select className="input py-1.5 text-xs w-auto" value={replyStatus} onChange={(e) => setReplyStatus(e.target.value)}>
                        {TICKET_STATUSES.map((s) => <option key={s.key} value={s.key}>Set: {s.label}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!replyText.trim()) return;
                          await adminAction(
                            { action: 'reply', ticketId: selected.id, message: replyText, status: replyStatus },
                            'Reply sent & user notified!'
                          );
                          setReplyText('');
                        }}
                        className="btn-primary py-1.5 px-4 text-xs"
                      >
                        <Send className="h-3.5 w-3.5" /> Send Reply
                      </button>
                    </div>
                  </div>

                  {/* Internal Note */}
                  <div className="flex gap-2 border-t border-ivory-200 pt-3">
                    <input
                      placeholder="Add internal admin note (never visible to user)..."
                      className="input py-1.5 text-xs flex-1"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!noteText.trim()) return;
                        await adminAction(
                          { action: 'internal_note', ticketId: selected.id, message: noteText },
                          'Internal note saved.'
                        );
                        setNoteText('');
                      }}
                      className="btn-outline py-1.5 px-3 text-xs shrink-0"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KNOWLEDGE BASE TAB */}
      {subTab === 'knowledge' && (
        <div className="grid lg:grid-cols-2 gap-6 items-start">
          <div className="card space-y-3">
            <h3 className="font-serif text-xl font-bold">Add Approved AI Knowledge Article</h3>
            <p className="text-xs text-imperial-600">
              Only admin-approved articles, official FAQs (all 57 built in), and published policies are used by THE IMPERIAL EXPRESS AI Support.
            </p>
            <input placeholder="Article Title / Question" className="input text-sm" value={kbForm.title} onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })} />
            <select className="input text-sm" value={kbForm.category} onChange={(e) => setKbForm({ ...kbForm, category: e.target.value })}>
              {SUPPORT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <input placeholder="Keywords (comma-separated)" className="input text-sm" value={kbForm.keywords} onChange={(e) => setKbForm({ ...kbForm, keywords: e.target.value })} />
            <textarea rows={4} placeholder="Verified Answer / Guidance" className="input text-sm" value={kbForm.content} onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })} />
            <button
              type="button"
              onClick={async () => {
                if (!kbForm.title.trim() || !kbForm.content.trim()) return;
                await adminAction({ action: 'create_kb', ...kbForm }, 'Knowledge article published!');
                setKbForm({ title: '', category: 'GENERAL', content: '', keywords: '' });
              }}
              className="btn-gold text-xs"
            >
              Publish to AI Knowledge Base
            </button>
          </div>
          <div className="space-y-3">
            {kbArticles.length === 0 ? (
              <div className="card text-sm text-imperial-500">
                No custom KB articles yet. The AI currently uses all 57 official FAQs and live database lookups.
              </div>
            ) : (
              kbArticles.map((art) => (
                <div key={art.id} className="card space-y-1.5">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <span className="badge-navy text-[10px] mr-2">{art.sourceType} v{art.version}</span>
                      <b className="text-sm">{art.title}</b>
                    </div>
                    <button
                      type="button"
                      onClick={() => adminAction({ action: 'delete_kb', kbId: art.id }, 'Article removed.')}
                      className="text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-xs text-imperial-600 whitespace-pre-line">{art.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* AI KNOWLEDGE SUGGESTIONS TAB */}
      {subTab === 'suggestions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-imperial-600">
              AI suggestions are extracted from resolved tickets and <b>never</b> become active until an administrator approves them.
            </p>
            <button
              type="button"
              onClick={() => adminAction({ action: 'generate_suggestions' }, 'Scanned resolved tickets for new suggestions.')}
              className="btn-primary py-2 px-3.5 text-xs shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" /> Scan Resolved Tickets
            </button>
          </div>
          {suggestions.length === 0 ? (
            <div className="card text-sm text-imperial-500">No AI knowledge suggestions yet.</div>
          ) : (
            suggestions.map((s) => (
              <div key={s.id} className="card space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="badge-gold">{s.status}</span>
                  <span className="text-imperial-500">{SUPPORT_CATEGORY_LABELS[s.suggestedCategory] || s.suggestedCategory}</span>
                </div>
                <div className="font-bold text-sm">{s.suggestedTitle}</div>
                <p className="text-xs text-imperial-700 whitespace-pre-line">{s.suggestedAnswer}</p>
                {s.status === 'PENDING' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => adminAction({ action: 'approve_suggestion', suggestionId: s.id }, 'Approved & added to AI Knowledge Base!')}
                      className="btn-primary py-1.5 px-3 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => adminAction({ action: 'reject_suggestion', suggestionId: s.id }, 'Suggestion rejected.')}
                      className="btn-outline py-1.5 px-3 text-xs"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
