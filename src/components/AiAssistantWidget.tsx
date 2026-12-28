'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  LifeBuoy,
  Maximize2,
  MessageSquare,
  Minimize2,
  Paperclip,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALLOWED_ATTACHMENT_TYPES,
  MAX_TICKET_ATTACHMENT_BYTES,
  QUICK_ACTIONS,
  SLA_MESSAGE,
  SUPPORT_AGENT_NAME,
  SUPPORT_CATEGORIES,
  SUPPORT_WELCOME_MESSAGE,
  USER_CATEGORIES,
} from '@/lib/support-constants';

interface Msg {
  id: string;
  role: 'bot' | 'user';
  text: string;
  at: string;
  links?: Array<{ label: string; href: string }>;
  canEscalate?: boolean;
  showSatisfactionPrompt?: boolean;
  actionPerformed?: string;
  category?: string;
  subcategory?: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  summary?: string;
  troubleshootingSteps?: string;
  escalationReason?: string;
  rated?: 'HELPFUL' | 'NOT_HELPFUL' | 'RESOLVED' | 'UNRESOLVED';
}

interface AttachmentDraft {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUri: string;
}

function nowTime() {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function welcomeMsg(): Msg {
  return {
    id: 'welcome',
    role: 'bot',
    text: SUPPORT_WELCOME_MESSAGE,
    at: nowTime(),
  };
}

export function AiAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([welcomeMsg()]);
  const [escalating, setEscalating] = useState(false);
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [escSuccess, setEscSuccess] = useState<{ ticketNumber: string; note: string; emailStatus?: string } | null>(null);
  const [escForm, setEscForm] = useState({
    name: '',
    email: '',
    phone: '',
    userCategory: 'OTHER',
    studentCode: '',
    schoolCode: '',
    category: 'GENERAL',
    subcategory: '',
    priority: 'MEDIUM' as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT',
    subject: '',
    aiSummary: '',
    troubleshootingSteps: '',
    escalationReason: '',
  });
  const [attachment, setAttachment] = useState<AttachmentDraft | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, escalating, loading, escSuccess]);

  function openEscalation(fromMsg?: Msg) {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.text || '';
    setEscForm((prev) => ({
      ...prev,
      category: fromMsg?.category || prev.category || 'GENERAL',
      subcategory: fromMsg?.subcategory || prev.subcategory || '',
      priority: fromMsg?.priority || prev.priority || 'MEDIUM',
      subject: prev.subject || lastUser.slice(0, 100) || 'Support Assistance Request',
      aiSummary: fromMsg?.summary || messages.filter((m) => m.role === 'user').map((m) => m.text).join(' → ').slice(0, 1000),
      troubleshootingSteps: fromMsg?.troubleshootingSteps || '',
      escalationReason: fromMsg?.escalationReason || 'User requested human support escalation.',
    }));
    setTicketError(null);
    setEscalating(true);
  }

  async function ask(question: string) {
    const clean = question.trim();
    if (!clean || loading) return;

    const userMsg: Msg = { id: `u-${Date.now()}`, role: 'user', text: clean, at: nowTime() };
    const nextHistory = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-12)
      .map((m) => ({ role: (m.role === 'bot' ? 'assistant' : 'user') as 'assistant' | 'user', content: m.text }));

    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          sessionId: sessionId || undefined,
          history: nextHistory,
        }),
      });
      const data = await res.json();
      if (data.sessionId) setSessionId(data.sessionId);
      if (data.authenticatedUser) {
        setEscForm((prev) => ({
          ...prev,
          name: prev.name || data.authenticatedUser.name || '',
          email: prev.email || data.authenticatedUser.email || '',
          userCategory:
            prev.userCategory !== 'OTHER'
              ? prev.userCategory
              : data.authenticatedUser.role === 'STUDENT'
                ? 'STUDENT'
                : data.authenticatedUser.role === 'SCHOOL_COORDINATOR'
                  ? 'SCHOOL'
                  : 'OTHER',
        }));
      }

      const botMsg: Msg = {
        id: `b-${Date.now()}`,
        role: 'bot',
        text: data.reply || data.error || 'Please contact our support desk at info@theimperialexpress.com.',
        at: nowTime(),
        links: data.links,
        canEscalate: Boolean(data.canEscalate),
        showSatisfactionPrompt: Boolean(data.showSatisfactionPrompt),
        actionPerformed: data.actionPerformed,
        category: data.category,
        subcategory: data.subcategory,
        priority: data.priority,
        summary: data.summary,
        troubleshootingSteps: data.troubleshootingSteps,
        escalationReason: data.escalationReason,
      };
      setMessages((m) => [...m, botMsg]);

      if (data.shouldEscalate && data.escalationReason?.includes('explicitly requested')) {
        openEscalation(botMsg);
      }
    } catch {
      setMessages((m) => [
        ...m,
        {
          id: `err-${Date.now()}`,
          role: 'bot',
          text: 'Connection issue. Please try again or create a support ticket directly.',
          at: nowTime(),
          canEscalate: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function sendFeedback(msgId: string, kind: 'HELPFUL' | 'NOT_HELPFUL' | 'RESOLVED' | 'UNRESOLVED', msg: Msg) {
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, rated: kind } : m)));
    if (sessionId) {
      fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: 'feedback',
          sessionId,
          feedback: kind === 'HELPFUL' || kind === 'RESOLVED' ? 'HELPFUL' : 'NOT_HELPFUL',
        }),
      }).catch(() => null);
    }
    if (kind === 'UNRESOLVED' || kind === 'NOT_HELPFUL') {
      setMessages((prev) => [
        ...prev,
        {
          id: `esc-${Date.now()}`,
          role: 'bot',
          text: 'I understand that your issue has not been resolved yet. I apologise for the inconvenience. Please confirm your details below so I can create a support ticket immediately and notify our team.',
          at: nowTime(),
          canEscalate: true,
        },
      ]);
      openEscalation(msg);
    }
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_ATTACHMENT_TYPES.has(file.type)) {
      setTicketError('Allowed files: PNG, JPG, WEBP, or PDF.');
      return;
    }
    if (file.size > MAX_TICKET_ATTACHMENT_BYTES) {
      setTicketError('Attachment must be 3 MB or smaller.');
      return;
    }
    setTicketError(null);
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

  async function submitEscalation(e: React.FormEvent) {
    e.preventDefault();
    setTicketError(null);
    setSubmittingTicket(true);
    try {
      const conversationText = messages
        .filter((m) => m.id !== 'welcome')
        .map((m) => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`)
        .join('\n')
        .slice(0, 3500);

      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: escForm.name.trim(),
          email: escForm.email.trim(),
          phone: escForm.phone.trim() || undefined,
          userCategory: escForm.userCategory,
          studentCode: escForm.studentCode.trim() || undefined,
          schoolCode: escForm.schoolCode.trim() || undefined,
          category: escForm.category,
          subcategory: escForm.subcategory || undefined,
          priority: escForm.priority,
          subject: escForm.subject.trim() || 'Support Assistance Request',
          message: conversationText || escForm.subject.trim(),
          aiSummary: escForm.aiSummary || undefined,
          troubleshootingSteps: escForm.troubleshootingSteps || undefined,
          escalationReason: escForm.escalationReason || 'Escalated from AI Support Assistant.',
          sessionId: sessionId || undefined,
          attachments: attachment ? [attachment] : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTicketError(data.error || 'Could not create ticket. Please check your details.');
        return;
      }

      setEscSuccess({
        ticketNumber: data.ticket.ticketNumber,
        note: data.acknowledgement || SLA_MESSAGE,
        emailStatus: data.emailDelivery?.user,
      });
      setEscalating(false);
      setAttachment(null);
    } catch {
      setTicketError('Network error while submitting ticket. Please try again.');
    } finally {
      setSubmittingTicket(false);
    }
  }

  function clearChat() {
    if (sessionId) {
      fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'end', sessionId, endSession: true }),
      }).catch(() => null);
    }
    setMessages([welcomeMsg()]);
    setSessionId(null);
    setEscalating(false);
    setEscSuccess(null);
  }

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-50">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex items-center gap-2.5 rounded-full bg-imperial-950 border border-gold-400/70 px-4 py-3 text-sm font-semibold text-ivory-50 shadow-imperial-lg transition-all hover:scale-105 hover:border-gold-300"
          aria-label={`Open ${SUPPORT_AGENT_NAME}`}
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold-500 text-imperial-950">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="hidden sm:inline">AI Support</span>
          <MessageSquare className="sm:hidden h-4 w-4 text-gold-300" />
        </button>
      ) : (
        <div
          className={`rounded-2xl border border-gold-300/70 bg-white shadow-imperial-lg overflow-hidden flex flex-col transition-all ${
            expanded
              ? 'w-[calc(100vw-2rem)] sm:w-[480px] h-[calc(100vh-5rem)] max-h-[720px]'
              : 'w-[calc(100vw-2rem)] sm:w-[400px] h-[560px] max-h-[82vh]'
          }`}
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-imperial-950 px-4 py-3 text-ivory-50 border-b border-gold-500/40 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-500 text-imperial-950">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold leading-tight truncate">{SUPPORT_AGENT_NAME}</div>
                <div className="text-[10px] text-gold-300 flex items-center gap-1.5 mt-0.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  English • हिंदी • Hinglish • 24–48h SLA
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={clearChat}
                title="Clear / End Conversation"
                className="rounded-lg p-1.5 text-ivory-300 hover:bg-white/10 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Compact view' : 'Expand view'}
                className="hidden sm:inline-flex rounded-lg p-1.5 text-ivory-300 hover:bg-white/10 hover:text-white"
              >
                {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Close chat"
                className="rounded-lg p-1.5 text-ivory-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-ivory-100/70">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-imperial-900 text-white rounded-br-sm'
                      : 'bg-white border border-ivory-300 text-imperial-900 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {m.actionPerformed && (
                    <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-2.5 w-2.5" /> {m.actionPerformed}
                    </div>
                  )}
                  <div>{m.text}</div>

                  {m.links && m.links.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.links.map((l) => (
                        <Link
                          key={l.href + l.label}
                          href={l.href}
                          onClick={() => setOpen(false)}
                          className="inline-flex items-center gap-1 rounded-full bg-gold-100 px-2.5 py-1 text-[11px] font-semibold text-imperial-950 hover:bg-gold-200"
                        >
                          {l.label} <ArrowRight className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  )}

                  {m.showSatisfactionPrompt && !m.rated && (
                    <div className="mt-2.5 pt-2 border-t border-ivory-200 space-y-1.5">
                      <div className="text-[10px] font-semibold text-imperial-600">Was your issue resolved successfully?</div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => sendFeedback(m.id, 'RESOLVED', m)}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <ThumbsUp className="h-2.5 w-2.5" /> Yes, Resolved
                        </button>
                        <button
                          type="button"
                          onClick={() => sendFeedback(m.id, 'UNRESOLVED', m)}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-[10px] font-semibold text-rose-800 hover:bg-rose-100"
                        >
                          <ThumbsDown className="h-2.5 w-2.5" /> No, I Still Need Help
                        </button>
                      </div>
                    </div>
                  )}
                  {m.rated && (
                    <div className="mt-1.5 text-[10px] italic text-imperial-500">
                      {m.rated === 'RESOLVED' || m.rated === 'HELPFUL'
                        ? 'Glad we could help! Thank you for your feedback.'
                        : 'Thank you — escalating to human support.'}
                    </div>
                  )}
                  {m.canEscalate && !m.showSatisfactionPrompt && (
                    <button
                      type="button"
                      onClick={() => openEscalation(m)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-imperial-800 underline hover:text-gold-700"
                    >
                      <LifeBuoy className="h-3 w-3" /> Create Support Ticket
                    </button>
                  )}
                </div>
                <span className="text-[9px] text-imperial-400 mt-0.5 px-1">{m.at}</span>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-imperial-500 bg-white border border-ivory-200 rounded-2xl px-3.5 py-2 w-fit shadow-sm">
                <span className="inline-flex gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-gold-500 animate-bounce" />
                  <span className="h-1.5 w-1.5 rounded-full bg-gold-500 animate-bounce [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-gold-500 animate-bounce [animation-delay:300ms]" />
                </span>
                <span>Checking verified records…</span>
              </div>
            )}

            {escSuccess && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3.5 text-xs text-emerald-900 space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Ticket Created: <span className="font-mono">{escSuccess.ticketNumber}</span>
                </div>
                <p className="leading-relaxed">{escSuccess.note}</p>
                {escSuccess.emailStatus && (
                  <p className="text-[10px] text-emerald-700">
                    Notification status: {escSuccess.emailStatus === 'SENT' ? 'Confirmation email sent' : 'Ticket saved & logged (email server pending configuration)'}.
                  </p>
                )}
              </div>
            )}

            {escalating && (
              <form onSubmit={submitEscalation} className="rounded-xl bg-white border border-gold-300 p-3.5 space-y-2.5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-imperial-950">Create Support Ticket</div>
                  <button type="button" onClick={() => setEscalating(false)} className="text-imperial-400 hover:text-imperial-700">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-[10px] text-imperial-500 leading-snug">
                  Your conversation summary is attached automatically. Expected resolution: 24–48 hours.
                </p>
                {ticketError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] text-rose-700">
                    {ticketError}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <input required placeholder="Full Name *" className="input py-1.5 text-xs" value={escForm.name} onChange={(e) => setEscForm({ ...escForm, name: e.target.value })} />
                  <input required type="email" placeholder="Registered Email *" className="input py-1.5 text-xs" value={escForm.email} onChange={(e) => setEscForm({ ...escForm, email: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Phone (optional)" className="input py-1.5 text-xs" value={escForm.phone} onChange={(e) => setEscForm({ ...escForm, phone: e.target.value })} />
                  <select className="input py-1.5 text-xs" value={escForm.userCategory} onChange={(e) => setEscForm({ ...escForm, userCategory: e.target.value })}>
                    {USER_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Student ID (if any)" className="input py-1.5 text-xs" value={escForm.studentCode} onChange={(e) => setEscForm({ ...escForm, studentCode: e.target.value })} />
                  <input placeholder="School ID (if any)" className="input py-1.5 text-xs" value={escForm.schoolCode} onChange={(e) => setEscForm({ ...escForm, schoolCode: e.target.value })} />
                </div>
                <select className="input py-1.5 text-xs" value={escForm.category} onChange={(e) => setEscForm({ ...escForm, category: e.target.value })}>
                  {SUPPORT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
                <input required placeholder="Issue Subject *" className="input py-1.5 text-xs" value={escForm.subject} onChange={(e) => setEscForm({ ...escForm, subject: e.target.value })} />
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 text-imperial-700 hover:text-gold-700 cursor-pointer font-medium">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>{attachment ? attachment.fileName : 'Attach screenshot / PDF (≤3 MB)'}</span>
                    <input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" className="hidden" onChange={handleFilePick} />
                  </label>
                  {attachment && (
                    <button type="button" onClick={() => setAttachment(null)} className="text-rose-600 text-[10px] underline">Remove</button>
                  )}
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={submittingTicket} className="btn-primary py-1.5 px-3 text-xs flex-1">
                    {submittingTicket ? 'Submitting…' : 'Submit Ticket'}
                  </button>
                  <button type="button" onClick={() => setEscalating(false)} className="btn-outline py-1.5 px-3 text-xs">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* 8 Quick Actions */}
          <div className="px-3 pt-2 pb-1.5 bg-white border-t border-ivory-200 flex gap-1.5 overflow-x-auto shrink-0">
            {QUICK_ACTIONS.map((qa) => (
              <button
                key={qa.label}
                type="button"
                onClick={() => ask(qa.prompt)}
                className="shrink-0 rounded-full border border-imperial-200 bg-ivory-100 px-2.5 py-1 text-[10px] font-semibold text-imperial-800 hover:border-gold-400 hover:bg-gold-50"
              >
                {qa.label}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex items-center gap-2 p-2.5 bg-white border-t border-ivory-200 shrink-0"
          >
            <button
              type="button"
              onClick={() => openEscalation()}
              title="Create Support Ticket"
              className="rounded-lg border border-ivory-300 p-2 text-imperial-600 hover:border-gold-400 hover:text-gold-700"
            >
              <LifeBuoy className="h-4 w-4" />
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type in English, हिंदी, or Hinglish..."
              className="input py-2 text-xs flex-1"
            />
            <button type="submit" disabled={loading || !input.trim()} className="btn-primary px-3 py-2">
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
