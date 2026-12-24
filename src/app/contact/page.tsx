'use client';

import React, { useState } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Mail, Phone, MapPin, Send, CheckCircle2, AlertCircle } from 'lucide-react';

export default function ContactPage() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', school: '', subject: '', message: '' });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);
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
      }
    } catch {
      setFeedback({ type: 'err', text: 'Network error. Please try again.' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <PageHero badge="Academic Helpdesk" title="Contact Us" subtitle="Reach our Examination Council for school partnerships, student registrations, admit cards, or result queries." />
      <section className="py-14">
        <div className="container-page grid lg:grid-cols-3 gap-8">
          <div className="space-y-4">
            {[
              { icon: MapPin, label: 'Registered Office', value: 'Imperial Academic Bhawan, Plot 14, Institutional Area, Vasant Kunj, New Delhi – 110070' },
              { icon: Phone, label: 'Helpline', value: '+91 11 4088 2200 (Mon–Sat, 9 AM – 6 PM IST)' },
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

          <form onSubmit={submit} className="lg:col-span-2 card space-y-4">
            <h2 className="font-serif text-2xl font-bold text-imperial-950">Send an Enquiry</h2>
            {feedback && (
              <div className={`rounded-xl p-3.5 text-sm flex items-center gap-2 ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                {feedback.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                {feedback.text}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Full Name *</label><input required className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label className="label">Email Address *</label><input required type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><label className="label">Phone Number</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><label className="label">School (Optional)</label><input className="input" value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} /></div>
            </div>
            <div><label className="label">Subject *</label><input required className="input" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
            <div><label className="label">Message *</label><textarea required rows={4} className="input" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></div>
            <button type="submit" disabled={loading} className="btn-gold">
              <Send className="h-4 w-4" /> {loading ? 'Submitting…' : 'Submit Enquiry'}
            </button>
          </form>
        </div>
      </section>
    </PublicLayout>
  );
}
