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
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  QUICK_ACTIONS,
  SUPPORT_AGENT_NAME,
} from '@/lib/support-constants';

interface IntakeState {
  name?: string;
  email?: string;
  phone?: string;
  stage: 'ASK_NAME' | 'ASK_EMAIL' | 'ASK_MOBILE' | 'CONFIRM_PREFILLED' | 'READY';
  prefilled?: boolean;
}

interface DialogueContext {
  activeTopic?: string | null;
  followUpSent?: boolean;
  lastRef?: string | null;
  schoolCode?: string | null;
  studentCode?: string | null;
}

interface Msg {
  id: string;
  role: 'bot' | 'user';
  text: string;
  at: string;
  links?: Array<{ label: string; href: string }>;
  showSatisfactionPrompt?: boolean;
  actionPerformed?: string;
  rated?: 'RESOLVED' | 'UNRESOLVED';
}

const FALLBACK_WELCOME =
  'Welcome to THE IMPERIAL EXPRESS Support!\nI am your AI Support Assistant. I am here to help you with registration, payments, examinations, results, certificates, and any technical issues related to our website.\nBefore we begin, I would like to know a few details so I can assist you properly.';

function nowTime() {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function AiAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [intake, setIntake] = useState<IntakeState>({ stage: 'ASK_NAME' });
  const [context, setContext] = useState<DialogueContext>({});
  const [messages, setMessages] = useState<Msg[]>([]);
  const [createdTicket, setCreatedTicket] = useState<{
    ticketNumber: string;
    acknowledgement: string;
    emailDelivery: { user: string; admin: string };
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, createdTicket]);

  // Fetch exact welcome message + verified prefill state once chat opens
  useEffect(() => {
    if (!open || initialized) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/assistant', { method: 'GET', cache: 'no-store' });
        const data = await res.json();
        if (!active) return;
        const initIntake: IntakeState = data.intake || { stage: 'ASK_NAME' };
        setIntake(initIntake);
        setMessages([
          {
            id: 'welcome',
            role: 'bot',
            text: data.welcomeMessage || FALLBACK_WELCOME,
            at: nowTime(),
          },
          {
            id: 'init-q',
            role: 'bot',
            text: data.initialPrompt || 'May I know your full name, please?',
            at: nowTime(),
          },
        ]);
      } catch {
        if (!active) return;
        setMessages([
          { id: 'welcome', role: 'bot', text: FALLBACK_WELCOME, at: nowTime() },
          { id: 'init-q', role: 'bot', text: 'May I know your full name, please?', at: nowTime() },
        ]);
      } finally {
        if (active) setInitialized(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, initialized]);

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg: Msg = { id: `u-${Date.now()}`, role: 'user', text: clean, at: nowTime() };
    const nextHistory = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-16)
      .map((m) => ({
        role: (m.role === 'bot' ? 'assistant' : 'user') as 'assistant' | 'user',
        content: m.text,
      }));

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
          intake,
          context,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((m) => [
          ...m,
          {
            id: `err-${Date.now()}`,
            role: 'bot',
            text: data.error || 'Could not reach support server. Please try again.',
            at: nowTime(),
          },
        ]);
        return;
      }

      if (data.sessionId) setSessionId(data.sessionId);
      if (data.intake) setIntake(data.intake);
      if (data.context) setContext(data.context);
      if (data.createdTicket) setCreatedTicket(data.createdTicket);

      setMessages((m) => [
        ...m,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          text: data.reply || 'Please try rephrasing your issue.',
          at: nowTime(),
          links: data.links,
          showSatisfactionPrompt: Boolean(data.showSatisfactionPrompt),
          actionPerformed: data.actionPerformed,
        },
      ]);
    } catch {
      setMessages((m) => [
        ...m,
        {
          id: `net-${Date.now()}`,
          role: 'bot',
          text: 'Network error. Please check your connection and send your message again.',
          at: nowTime(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSatisfaction(msgId: string, resolved: boolean) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, rated: resolved ? 'RESOLVED' : 'UNRESOLVED' } : m))
    );
    if (resolved) {
      sendMessage('Yes, My Issue Is Resolved');
    } else {
      sendMessage('No, I Still Need Help');
    }
  }

  function resetChat() {
    if (sessionId) {
      fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'end', sessionId, endSession: true }),
      }).catch(() => null);
    }
    setSessionId(null);
    setIntake({ stage: 'ASK_NAME' });
    setContext({});
    setCreatedTicket(null);
    setMessages([]);
    setInitialized(false);
  }

  const inputPlaceholder =
    intake.stage === 'ASK_NAME'
      ? 'Enter your full name...'
      : intake.stage === 'ASK_EMAIL'
        ? 'Enter your email address...'
        : intake.stage === 'ASK_MOBILE'
          ? 'Enter 10-digit mobile number...'
          : intake.stage === 'CONFIRM_PREFILLED'
            ? 'Reply "Yes" to confirm or enter update...'
            : 'Describe your issue in Hindi, English, or Hinglish...';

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
          <span className="hidden sm:inline">Ask Support</span>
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
                  {intake.stage === 'READY'
                    ? 'Active • Hindi • English • Hinglish'
                    : 'Step ' + (intake.stage === 'ASK_NAME' ? '1/3: Name' : intake.stage === 'ASK_EMAIL' ? '2/3: Email' : intake.stage === 'ASK_MOBILE' ? '3/3: Mobile' : 'Confirm Details')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={resetChat}
                title="Start New Conversation"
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

          {/* Recorded User Details Bar */}
          {intake.stage === 'READY' && intake.name && (
            <div className="bg-emerald-50 border-b border-emerald-200 px-3.5 py-1.5 flex items-center justify-between gap-2 text-[10px] text-emerald-900 shrink-0">
              <span className="truncate font-semibold">
                <CheckCircle2 className="h-3 w-3 inline mr-1 text-emerald-600" />
                {intake.name} • {intake.phone}
              </span>
              <button
                type="button"
                onClick={() => sendMessage('update email')}
                className="underline font-bold text-emerald-800 shrink-0"
              >
                Edit
              </button>
            </div>
          )}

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
                      <div className="text-[10px] font-semibold text-imperial-700">
                        क्या आपकी समस्या का समाधान हो गया है?
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSatisfaction(m.id, true)}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                        >
                          <ThumbsUp className="h-2.5 w-2.5" /> Yes, My Issue Is Resolved
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSatisfaction(m.id, false)}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-[10px] font-semibold text-rose-800 hover:bg-rose-100"
                        >
                          <ThumbsDown className="h-2.5 w-2.5" /> No, I Still Need Help
                        </button>
                      </div>
                    </div>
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
                <span>Thinking…</span>
              </div>
            )}

            {createdTicket && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3.5 text-xs text-emerald-950 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Support Ticket Created: <span className="font-mono">{createdTicket.ticketNumber}</span>
                </div>
                <p className="text-[11px] leading-relaxed">{createdTicket.acknowledgement}</p>
                {createdTicket.emailDelivery.user === 'SENT' && (
                  <div className="text-[10px] text-emerald-800 font-medium">
                    A confirmation email has been sent to your email address.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick Actions appear ONLY after compulsory details are recorded */}
          {intake.stage === 'READY' && (
            <div className="px-3 pt-2 pb-1.5 bg-white border-t border-ivory-200 flex gap-1.5 overflow-x-auto shrink-0">
              {QUICK_ACTIONS.map((qa) => (
                <button
                  key={qa.label}
                  type="button"
                  onClick={() => sendMessage(qa.prompt)}
                  className="shrink-0 rounded-full border border-imperial-200 bg-ivory-100 px-2.5 py-1 text-[10px] font-semibold text-imperial-800 hover:border-gold-400 hover:bg-gold-50"
                >
                  {qa.label}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex items-center gap-2 p-2.5 bg-white border-t border-ivory-200 shrink-0"
          >
            {intake.stage === 'READY' && (
              <button
                type="button"
                onClick={() => sendMessage('I want to talk to a human support executive')}
                title="Create Support Ticket"
                className="rounded-lg border border-ivory-300 p-2 text-imperial-600 hover:border-gold-400 hover:text-gold-700"
              >
                <LifeBuoy className="h-4 w-4" />
              </button>
            )}
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={inputPlaceholder}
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
