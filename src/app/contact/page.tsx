'use client';

import React, { useMemo, useState } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Mail, Phone, MapPin, Send, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  getFieldState,
  isValidEmail,
  isValidIndianMobile,
  isValidText,
  scrollToFirstMissing,
  type RequirementItem,
} from '@/lib/smart-validation';
import {
  PendingRequirementsBanner,
  SmartField,
  getSmartInputClass,
} from '@/components/SmartValidation';

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', school: '', subject: '', message: '' });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const touch = (k: string) => setTouched((t) => ({ ...t, [k]: true }));

  const requirements: RequirementItem[] = useMemo(
    () => [
      { id: 'contact-name', label: 'Full Name', valid: isValidText(form.name, 2), error: 'Full Name is required.' },
      { id: 'contact-email', label: 'Email Address', valid: isValidEmail(form.email), error: 'Please enter a valid email address.' },
      { id: 'contact-subject', label: 'Subject', valid: isValidText(form.subject, 3), error: 'Subject is required (min 3 characters).' },
      { id: 'contact-message', label: 'Message', valid: isValidText(form.message, 10), error: 'Please enter your message (min 10 characters).' },
    ],
    [form]
  );

  const missing = requirements.filter((r) => !r.valid);
  const phoneState = form.phone.trim()
    ? getFieldState(isValidIndianMobile(form.phone), true, submitAttempted)
    : 'neutral';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitAttempted(true);
    if (missing.length > 0 || (form.phone.trim() && !isValidIndianMobile(form.phone))) {
      scrollToFirstMissing(missing);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) setFeedback({ type: 'err', text: data.error || 'Could not send enquiry.' });
      else {
        setFeedback({ type: 'ok', text: data.message });
        setForm({ name: '', email: '', phone: '', school: '', subject: '', message: '' });
        setTouched({});
        setSubmitAttempted(false);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error. Please try again.' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <PageHero
        badge="Academic & Grievance Helpdesk"
        title="Contact Us"
        subtitle="Reach our Examination Council for school partnerships, student registrations, admit cards, privacy requests, or result queries."
      />
      <section className="py-14">
        <div className="container-page grid lg:grid-cols-3 gap-8">
          <div className="space-y-4">
            {[
              { icon: MapPin, label: 'Registered Office', value: 'Greater Noida West, Uttar Pradesh – 201306' },
              { icon: Phone, label: 'Helpline', value: '+91 9217106881 (Mon–Sat, 9 AM – 6 PM IST)' },
              { icon: Mail, label: 'Official Email', value: 'info@theimperialexpress.com' },
            ].map((c) => (
              <div key={c.label} className="card flex items-start gap-3.5">
                <div className="rounded-lg bg-gold-100 p-2.5 text-gold-700 shrink-0"><c.icon className="h-5 w-5" /></div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-imperial-500">{c.label}</div>
                  <div className="text-sm font-medium text-imperial-950 mt-0.5">{c.value}</div>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={submit} noValidate className="lg:col-span-2 card space-y-4">
            <h2 className="font-serif text-2xl font-bold text-imperial-950">Send an Enquiry</h2>

            {feedback && (
              <div className={`rounded-xl p-3.5 text-sm flex items-center gap-2 ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                {feedback.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                {feedback.text}
              </div>
            )}

            {submitAttempted && missing.length > 0 && <PendingRequirementsBanner missing={missing} />}

            <div className="grid sm:grid-cols-2 gap-4">
              <SmartField
                id="contact-name"
                label="Full Name"
                state={getFieldState(isValidText(form.name, 2), Boolean(touched.name), submitAttempted)}
                error="Full Name is required."
              >
                <input
                  id="contact-name"
                  className={getSmartInputClass(getFieldState(isValidText(form.name, 2), Boolean(touched.name), submitAttempted))}
                  value={form.name}
                  onBlur={() => touch('name')}
                  onChange={(e) => { touch('name'); setForm({ ...form, name: e.target.value }); }}
                />
              </SmartField>

              <SmartField
                id="contact-email"
                label="Email Address"
                state={getFieldState(isValidEmail(form.email), Boolean(touched.email), submitAttempted)}
                error="Please enter a valid email address."
              >
                <input
                  id="contact-email"
                  type="email"
                  className={getSmartInputClass(getFieldState(isValidEmail(form.email), Boolean(touched.email), submitAttempted))}
                  value={form.email}
                  onBlur={() => touch('email')}
                  onChange={(e) => { touch('email'); setForm({ ...form, email: e.target.value }); }}
                />
              </SmartField>

              <SmartField
                id="contact-phone"
                label="Phone Number (Optional)"
                required={false}
                state={phoneState}
                error="Please enter a valid 10-digit Indian mobile number."
              >
                <input
                  id="contact-phone"
                  maxLength={10}
                  inputMode="numeric"
                  className={getSmartInputClass(phoneState)}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
                />
              </SmartField>

              <div>
                <label className="label">School (Optional)</label>
                <input className="input" value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} />
              </div>
            </div>

            <SmartField
              id="contact-subject"
              label="Subject"
              state={getFieldState(isValidText(form.subject, 3), Boolean(touched.subject), submitAttempted)}
              error="Subject is required (min 3 characters)."
            >
              <input
                id="contact-subject"
                className={getSmartInputClass(getFieldState(isValidText(form.subject, 3), Boolean(touched.subject), submitAttempted))}
                value={form.subject}
                onBlur={() => touch('subject')}
                onChange={(e) => { touch('subject'); setForm({ ...form, subject: e.target.value }); }}
              />
            </SmartField>

            <SmartField
              id="contact-message"
              label="Message"
              state={getFieldState(isValidText(form.message, 10), Boolean(touched.message), submitAttempted)}
              error="Please enter your message (min 10 characters)."
            >
              <textarea
                id="contact-message"
                rows={4}
                className={getSmartInputClass(getFieldState(isValidText(form.message, 10), Boolean(touched.message), submitAttempted))}
                value={form.message}
                onBlur={() => touch('message')}
                onChange={(e) => { touch('message'); setForm({ ...form, message: e.target.value }); }}
              />
            </SmartField>

            <button type="submit" disabled={loading} className="btn-gold">
              <Send className="h-4 w-4" /> {loading ? 'Submitting…' : 'Submit Enquiry'}
            </button>
          </form>
        </div>
      </section>
    </PublicLayout>
  );
}
