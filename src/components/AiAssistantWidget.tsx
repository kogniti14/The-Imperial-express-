'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { MessageSquare, X, Send, Sparkles, ArrowRight, LifeBuoy } from 'lucide-react';

interface Msg {
  role: 'bot' | 'user';
  text: string;
  links?: Array<{ label: string; href: string }>;
  canEscalate?: boolean;
}

const QUICK_PROMPTS = [
  'What are the exam fees?',
  'Show exam dates & schedule',
  'How to register my school?',
  'Where can I verify certificates?',
];

export function AiAssistantWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [escForm, setEscForm] = useState({ name: '', email: '', subject: '' });
  const [escSuccess, setEscSuccess] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: 'bot',
      text: 'Welcome to THE IMPERIAL EXPRESS Helpdesk Assistant. Ask me about Olympiad dates, fees, registration, admit cards, results, or certificate verification.',
    },
  ]);

  async function ask(question: string) {
    if (!question.trim()) return;
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: question }),
      });
      const data = await res.json();
      setMessages((m) => [
        ...m,
        {
          role: 'bot',
          text: data.reply || 'Please contact our support desk for assistance.',
          links: data.links,
          canEscalate: data.canEscalate,
        },
      ]);
    } catch {
      setMessages((m) => [...m, { role: 'bot', text: 'Connection issue. Please try again or visit Contact Us.', canEscalate: true }]);
    } finally {
      setLoading(false);
    }
  }

  async function submitEscalation(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: escForm.name,
          email: escForm.email,
          subject: escForm.subject || 'Escalated Support Enquiry',
          message: messages.filter((m) => m.role === 'user').map((m) => m.text).join(' | '),
          category: 'GENERAL',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setEscSuccess(`Ticket created: ${data.ticket.ticketNumber}. Our team will respond via email.`);
        setEscalating(false);
      }
    } catch {
      // handled silently
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex items-center gap-2.5 rounded-full bg-imperial-950 border border-gold-400/60 px-4 py-3 text-sm font-semibold text-ivory-50 shadow-imperial-lg transition-all hover:scale-105 hover:border-gold-300"
          aria-label="Open Imperial Support Assistant"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gold-500 text-imperial-950">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="hidden sm:inline">Ask Support</span>
          <MessageSquare className="sm:hidden h-4 w-4 text-gold-300" />
        </button>
      ) : (
        <div className="w-[340px] sm:w-[380px] rounded-2xl border border-gold-300/60 bg-white shadow-imperial-lg overflow-hidden flex flex-col max-h-[540px]">
          <div className="flex items-center justify-between bg-imperial-950 px-4 py-3.5 text-ivory-50 border-b border-gold-500/40">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gold-500 text-imperial-950">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold leading-none">Imperial Assistant</div>
                <div className="text-[11px] text-gold-300 mt-0.5">Verified Portal Knowledge</div>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-1 text-ivory-200 hover:bg-white/10">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-ivory-100/70">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-imperial-900 text-white rounded-br-sm'
                      : 'bg-white border border-ivory-300 text-imperial-900 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {m.text}
                  {m.links && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {m.links.map((l) => (
                        <Link
                          key={l.href}
                          href={l.href}
                          onClick={() => setOpen(false)}
                          className="inline-flex items-center gap-1 rounded-full bg-gold-100 px-2.5 py-1 text-[11px] font-semibold text-imperial-950 hover:bg-gold-200"
                        >
                          {l.label} <ArrowRight className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  )}
                  {m.canEscalate && (
                    <button
                      type="button"
                      onClick={() => setEscalating(true)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-imperial-700 underline hover:text-gold-700"
                    >
                      <LifeBuoy className="h-3 w-3" /> Escalate to Human Support
                    </button>
                  )}
                </div>
              </div>
            ))}
            {escSuccess && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-medium">
                {escSuccess}
              </div>
            )}
            {loading && <div className="text-xs text-imperial-500 italic">Checking verified records…</div>}

            {escalating && (
              <form onSubmit={submitEscalation} className="rounded-xl bg-white border border-gold-300 p-3 space-y-2">
                <div className="text-xs font-bold text-imperial-900">Create Support Ticket</div>
                <input required placeholder="Your Name" className="input py-1.5 text-xs" value={escForm.name} onChange={(e) => setEscForm({ ...escForm, name: e.target.value })} />
                <input required type="email" placeholder="Your Email" className="input py-1.5 text-xs" value={escForm.email} onChange={(e) => setEscForm({ ...escForm, email: e.target.value })} />
                <input required placeholder="Subject" className="input py-1.5 text-xs" value={escForm.subject} onChange={(e) => setEscForm({ ...escForm, subject: e.target.value })} />
                <div className="flex gap-2">
                  <button type="submit" className="btn-primary py-1.5 px-3 text-xs flex-1">Submit Ticket</button>
                  <button type="button" onClick={() => setEscalating(false)} className="btn-outline py-1.5 px-3 text-xs">Cancel</button>
                </div>
              </form>
            )}
          </div>

          <div className="px-3 pt-2 pb-1 bg-white border-t border-ivory-200 flex gap-1.5 overflow-x-auto">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => ask(q)}
                className="shrink-0 rounded-full border border-imperial-200 bg-ivory-100 px-2.5 py-1 text-[11px] font-medium text-imperial-700 hover:border-gold-400 hover:bg-gold-50"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex items-center gap-2 p-3 bg-white border-t border-ivory-200"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question..."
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
