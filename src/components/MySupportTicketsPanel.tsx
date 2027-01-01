'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Paperclip,
  RotateCcw,
  Send,
  Star,
} from 'lucide-react';
import {
  ALLOWED_ATTACHMENT_TYPES,
  MAX_TICKET_ATTACHMENT_BYTES,
  SATISFACTION_RATINGS,
  SLA_MESSAGE,
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  getTicketSlaInfo,
} from '@/lib/support-constants';

export function MySupportTicketsPanel({
  tickets,
  defaultCategory = 'GENERAL',
  onRefresh,
  notify,
}: {
  tickets: any[];
  defaultCategory?: string;
  onRefresh: () => void | Promise<void>;
  notify?: (msg: string) => void;
}) {
  const [form, setForm] = useState({
    category: defaultCategory,
    subject: '',
    message: '',
    phone: '',
  });
  const [attachment, setAttachment] = useState<{ fileName: string; mimeType: string; sizeBytes: number; dataUri: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [feedbackDraft, setFeedbackDraft] = useState<Record<string, { rating: string; comment: string }>>({});
  const [ticketQuery, setTicketQuery] = useState('');

  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_ATTACHMENT_TYPES.has(file.type)) {
      setError('Allowed file types: PNG, JPG, WEBP, PDF.');
      return;
    }
    if (file.size > MAX_TICKET_ATTACHMENT_BYTES) {
      setError('File size must be 3 MB or less.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataUri: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  }

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: form.category,
          subject: form.subject,
          message: form.message,
          phone: form.phone || undefined,
          attachments: attachment ? [attachment] : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not submit ticket.');
        return;
      }
      const msg = data.duplicatePrevented
        ? data.message
        : `Ticket ${data.ticket.ticketNumber} created! Expected resolution: 24–48 hours.`;
      setSuccess(msg);
      notify?.(msg);
      setForm({ category: defaultCategory, subject: '', message: '', phone: '' });
      setAttachment(null);
      await onRefresh();
    } catch {
      setError('Network error while submitting ticket.');
    } finally {
      setSubmitting(false);
    }
  }

  async function ticketAction(id: string, payload: Record<string, any>, doneMsg: string) {
    const res = await fetch(`/api/support/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      notify?.(doneMsg);
      await onRefresh();
    }
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      <form onSubmit={createTicket} className="card space-y-4">
        <div>
          <h3 className="font-serif text-2xl font-bold text-imperial-950">Raise Support Ticket</h3>
          <p className="text-xs text-imperial-600 mt-1 leading-relaxed">{SLA_MESSAGE}</p>
        </div>

        {error && <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">{error}</div>}
        {success && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> {success}
          </div>
        )}

        <div>
          <label className="label">Issue Category</label>
          <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {SUPPORT_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="label">Subject</label>
          <input required className="input" placeholder="Brief summary of your issue" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </div>

        <div>
          <label className="label">Phone Number (optional)</label>
          <input className="input" placeholder="For faster callback if needed" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </div>

        <div>
          <label className="label">Detailed Description</label>
          <textarea required rows={4} className="input" placeholder="Describe the issue (do NOT include passwords, OTPs, or card/UPI PINs)." value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-imperial-700 hover:text-gold-700 cursor-pointer font-semibold">
            <Paperclip className="h-4 w-4" />
            <span>{attachment ? attachment.fileName : 'Attach screenshot or PDF (max 3 MB)'}</span>
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" className="hidden" onChange={pickFile} />
          </label>
          {attachment && (
            <button type="button" onClick={() => setAttachment(null)} className="text-rose-600 underline text-[11px]">Remove</button>
          )}
        </div>

        <button type="submit" disabled={submitting} className="btn-gold">
          {submitting ? 'Submitting…' : 'Submit Support Ticket'}
        </button>
      </form>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-xl font-bold text-imperial-950">
            My Support Tickets ({tickets.length})
          </h3>
          <input
            type="text"
            className="input py-1.5 text-xs max-w-xs"
            placeholder="Search by Ticket ID or Subject…"
            value={ticketQuery}
            onChange={(e) => setTicketQuery(e.target.value)}
          />
        </div>
        {tickets.length === 0 ? (
          <div className="card text-sm text-imperial-500">
            No support tickets submitted yet. If you have a query, try the AI Support chat button in the bottom-right corner or submit a ticket here.
          </div>
        ) : (
          tickets
            .filter((t: any) => {
              if (!ticketQuery.trim()) return true;
              const q = ticketQuery.trim().toLowerCase();
              return [t.ticketNumber, t.subject, t.category, t.status].some((v) => String(v || '').toLowerCase().includes(q));
            })
            .map((t: any) => {
            const sla = getTicketSlaInfo(t);
            const fb = feedbackDraft[t.id] || { rating: '', comment: '' };
            const isResolved = t.status === 'RESOLVED' || t.status === 'CLOSED';
            return (
              <div key={t.id} className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-imperial-950">{t.ticketNumber}</span>
                  <div className="flex items-center gap-1.5">
                    <span className="badge-navy text-[10px]">{TICKET_STATUS_LABELS[t.status] || t.status}</span>
                    {!isResolved && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          sla.state === 'OVERDUE'
                            ? 'bg-rose-100 text-rose-800'
                            : sla.state === 'APPROACHING_48H'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-ivory-200 text-imperial-700'
                        }`}
                      >
                        <Clock className="h-2.5 w-2.5" /> {sla.elapsedLabel} / {sla.targetHours}h
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-semibold text-gold-700">{SUPPORT_CATEGORY_LABELS[t.category] || t.category}</div>
                  <div className="font-bold text-sm text-imperial-950 mt-0.5">{t.subject}</div>
                  <p className="text-xs text-imperial-600 mt-1 whitespace-pre-line">{t.message}</p>
                </div>

                {t.replies?.filter((rp: any) => !rp.isInternal).length > 0 && (
                  <div className="space-y-2 border-t border-ivory-200 pt-2.5">
                    {t.replies
                      .filter((rp: any) => !rp.isInternal)
                      .map((rp: any) => (
                        <div key={rp.id} className="rounded-lg bg-ivory-100 p-2.5 text-xs">
                          <div className="flex justify-between text-[10px] text-imperial-500 mb-0.5">
                            <b className="text-imperial-800">{rp.senderName}</b>
                            <span>{new Date(rp.createdAt).toLocaleString('en-IN')}</span>
                          </div>
                          <div className="whitespace-pre-line text-imperial-800">{rp.message}</div>
                        </div>
                      ))}
                  </div>
                )}

                {/* User reply box */}
                {!isResolved && (
                  <div className="flex gap-2 pt-1">
                    <input
                      placeholder="Reply to this ticket..."
                      className="input py-1.5 text-xs flex-1"
                      value={replyText[t.id] || ''}
                      onChange={(e) => setReplyText({ ...replyText, [t.id]: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const msg = (replyText[t.id] || '').trim();
                        if (!msg) return;
                        await ticketAction(t.id, { action: 'reply', message: msg }, 'Reply added.');
                        setReplyText({ ...replyText, [t.id]: '' });
                      }}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Post-resolution confirmation & satisfaction feedback */}
                {isResolved && (
                  <div className="border-t border-ivory-200 pt-3 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {!t.userConfirmedResolved && (
                        <button
                          type="button"
                          onClick={() => ticketAction(t.id, { action: 'confirm_resolved' }, 'Thank you for confirming resolution!')}
                          className="btn-primary py-1 px-3 text-[11px]"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Confirm Issue Resolved
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => ticketAction(t.id, { action: 'reopen' }, 'Ticket reopened.')}
                        className="btn-outline py-1 px-3 text-[11px]"
                      >
                        <RotateCcw className="h-3 w-3" /> Reopen Ticket
                      </button>
                    </div>

                    {!t.satisfactionRating ? (
                      <div className="rounded-lg bg-gold-50/70 border border-gold-200 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-imperial-900 flex items-center gap-1">
                          <Star className="h-3.5 w-3.5 text-gold-600" /> Rate Your Support Experience
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {SATISFACTION_RATINGS.map((r) => (
                            <button
                              key={r.key}
                              type="button"
                              onClick={() => setFeedbackDraft({ ...feedbackDraft, [t.id]: { ...fb, rating: r.key } })}
                              className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border ${
                                fb.rating === r.key
                                  ? 'bg-imperial-950 text-gold-300 border-imperial-950'
                                  : 'bg-white text-imperial-700 border-ivory-300'
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                        </div>
                        {fb.rating && (
                          <div className="flex gap-2">
                            <input
                              placeholder="Optional feedback..."
                              className="input py-1 text-xs flex-1"
                              value={fb.comment}
                              onChange={(e) => setFeedbackDraft({ ...feedbackDraft, [t.id]: { ...fb, comment: e.target.value } })}
                            />
                            <button
                              type="button"
                              onClick={() => ticketAction(t.id, { action: 'feedback', rating: fb.rating, comment: fb.comment }, 'Feedback submitted!')}
                              className="btn-gold py-1 px-3 text-[11px]"
                            >
                              Submit
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        Your Rating: {t.satisfactionRating.replace(/_/g, ' ')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
