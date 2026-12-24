'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { INDIAN_STATES, SCHOOL_BOARDS } from '@/lib/utils';
import { Building2, CheckCircle2, AlertCircle } from 'lucide-react';

export default function SchoolRegisterPage() {
  const [form, setForm] = useState({
    schoolName: '',
    schoolCode: '',
    principalName: '',
    coordinatorName: '',
    schoolEmail: '',
    schoolContactNumber: '',
    schoolAddress: '',
    city: '',
    district: '',
    state: 'Delhi (NCT)',
    pinCode: '',
    schoolWebsite: '',
    schoolBoard: 'CBSE',
    totalStudentStrength: '500',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<any>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/register/school', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Submission failed.');
      else setSubmitted(data.school);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <PageHero
        badge="Partner School Onboarding"
        title="Register Your School"
        subtitle="Create an institutional account to nominate students in bulk via Excel/CSV, manage admit cards, and track school rankings."
      />
      <section className="py-12">
        <div className="container-page max-w-4xl">
          {submitted ? (
            <div className="card text-center py-10 space-y-4 border-2 border-emerald-300">
              <CheckCircle2 className="h-14 w-14 text-emerald-600 mx-auto" />
              <span className="badge-amber">PENDING SUPER ADMIN APPROVAL</span>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">{submitted.schoolName}</h2>
              <p className="text-sm text-imperial-600 max-w-lg mx-auto">
                Your school application has been submitted and a confirmation email with all submitted details has been queued for <b className="text-imperial-950">{submitted.schoolEmail}</b>.<br />
                Your Auto-Generated Unique School Code: <b className="font-mono text-base text-imperial-950 bg-gold-100 px-2 py-0.5 rounded">{submitted.schoolCode}</b>.<br />
                <span className="block mt-2 text-xs text-rose-700 font-semibold">Portal access remains locked until the Super Admin verifies and approves your school. You will receive an approval email once unlocked.</span>
              </p>
              <div className="flex justify-center gap-3 pt-2">
                <Link href="/login/school" className="btn-primary">School Login</Link>
                <Link href="/" className="btn-outline">Return Home</Link>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="card p-6 sm:p-8 shadow-imperial space-y-6">
              <div className="flex items-center gap-3 border-b border-ivory-200 pb-4">
                <Building2 className="h-6 w-6 text-gold-600" />
                <div>
                  <h2 className="font-serif text-2xl font-bold text-imperial-950">Institutional Registration Form</h2>
                  <div className="text-xs text-imperial-500">All fields marked * are mandatory for verification</div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" /> {error}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2"><label className="label">School Name *</label><input required className="input" value={form.schoolName} onChange={(e) => setForm({ ...form, schoolName: e.target.value })} /></div>
                <div><label className="label">Unique School Code</label><input className="input bg-ivory-200 font-mono text-xs" readOnly value="Auto-generated upon submission" /></div>
                <div><label className="label">School Board *</label><select className="input" value={form.schoolBoard} onChange={(e) => setForm({ ...form, schoolBoard: e.target.value })}>{SCHOOL_BOARDS.map((b) => <option key={b}>{b}</option>)}</select></div>
                <div><label className="label">Principal Name *</label><input required className="input" value={form.principalName} onChange={(e) => setForm({ ...form, principalName: e.target.value })} /></div>
                <div><label className="label">Coordinator Name *</label><input required className="input" value={form.coordinatorName} onChange={(e) => setForm({ ...form, coordinatorName: e.target.value })} /></div>
                <div><label className="label">Official School Email *</label><input required type="email" className="input" value={form.schoolEmail} onChange={(e) => setForm({ ...form, schoolEmail: e.target.value })} /></div>
                <div><label className="label">Contact Number *</label><input required maxLength={10} className="input" placeholder="10-digit number" value={form.schoolContactNumber} onChange={(e) => setForm({ ...form, schoolContactNumber: e.target.value })} /></div>
                <div className="sm:col-span-2"><label className="label">School Address *</label><input required className="input" value={form.schoolAddress} onChange={(e) => setForm({ ...form, schoolAddress: e.target.value })} /></div>
                <div><label className="label">City *</label><input required className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
                <div><label className="label">District *</label><input required className="input" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} /></div>
                <div><label className="label">State *</label><select className="input" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>{INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}</select></div>
                <div><label className="label">PIN Code *</label><input required maxLength={6} className="input" value={form.pinCode} onChange={(e) => setForm({ ...form, pinCode: e.target.value })} /></div>
                <div><label className="label">School Website</label><input className="input" placeholder="https://" value={form.schoolWebsite} onChange={(e) => setForm({ ...form, schoolWebsite: e.target.value })} /></div>
                <div><label className="label">Total Student Strength *</label><input required type="number" min={10} className="input" value={form.totalStudentStrength} onChange={(e) => setForm({ ...form, totalStudentStrength: e.target.value })} /></div>
                <div className="sm:col-span-2"><label className="label">Create Coordinator Account Password *</label><input required type="password" minLength={6} className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
              </div>

              <button type="submit" disabled={loading} className="btn-gold w-full py-3">
                {loading ? 'Submitting Application…' : 'Submit School Registration'}
              </button>
            </form>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
