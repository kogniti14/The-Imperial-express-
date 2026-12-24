'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, ArrowLeft } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', identifier }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not send reset code.');
      else {
        setInfo(data.message);
        setStep(2);
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset', identifier, code, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Password reset failed.');
      else {
        setInfo(data.message);
        setStep(3);
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <section className="py-16 bg-gradient-to-b from-ivory-200/70 to-ivory-100">
        <div className="container-page max-w-md">
          <div className="card p-8 shadow-imperial-lg border-gold-200 space-y-5">
            <div className="text-center">
              <BrandLogo className="h-14 w-auto mx-auto mb-3" />
              <span className="badge-gold mb-2">Account Recovery</span>
              <h1 className="font-serif text-3xl font-bold text-imperial-950">Reset Password</h1>
              <p className="text-xs text-imperial-600 mt-1">Verify your identity via a 6-digit one-time code to set a new password.</p>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {info && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> {info}
              </div>
            )}

            {step === 1 && (
              <form onSubmit={requestOtp} className="space-y-4">
                <div>
                  <label className="label">Email, Mobile, or Student ID</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required className="input pl-9" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="IE-STU-26-XXXXXX or email" />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Sending Code…' : 'Send Verification Code'}
                </button>
              </form>
            )}

            {step === 2 && (
              <form onSubmit={submitReset} className="space-y-4">
                <div>
                  <label className="label">6-Digit Verification Code</label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required maxLength={6} className="input pl-9 font-mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter OTP" />
                  </div>
                </div>
                <div>
                  <label className="label">New Password (min 8 chars)</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required type="password" minLength={8} className="input pl-9" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Create strong password" />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Updating Password…' : 'Reset Password'}
                </button>
              </form>
            )}

            {step === 3 && (
              <div className="text-center space-y-3">
                <Link href="/login/student" className="btn-primary w-full py-2.5">Go to Student Login</Link>
                <Link href="/login/school" className="btn-outline w-full py-2.5">Go to School Login</Link>
              </div>
            )}

            <div className="border-t border-ivory-200 pt-4 text-center">
              <Link href="/login/student" className="inline-flex items-center gap-1 text-xs font-semibold text-imperial-600 hover:text-gold-700">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
