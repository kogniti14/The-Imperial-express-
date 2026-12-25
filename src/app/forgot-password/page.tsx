'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, ArrowLeft, Smartphone } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [channel, setChannel] = useState<'email_link' | 'mobile_otp'>('email_link');
  const [identifier, setIdentifier] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedMobile, setMaskedMobile] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function requestEmailLink(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request_email_link', identifier }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not process request.');
      else setInfo(data.message);
    } finally {
      setLoading(false);
    }
  }

  async function requestMobileOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request_mobile_otp', identifier }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not send reset codes.');
      else {
        setChallengeId(data.challengeId);
        setMaskedMobile(data.maskedMobile);
        setMaskedEmail(data.maskedEmail);
        setInfo(data.message);
      }
    } finally {
      setLoading(false);
    }
  }

  async function submitMobileReset(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'dual_otp', challengeId, smsCode, emailCode, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Password reset failed.');
      else {
        setInfo(data.message);
        setDone(true);
      }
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
              <p className="text-xs text-imperial-600 mt-1">Recover access securely using an email reset link or dual mobile + email OTP verification.</p>
            </div>

            {!done && (
              <div className="grid grid-cols-2 rounded-lg bg-ivory-200 p-1 text-xs font-semibold">
                <button type="button" onClick={() => { setChannel('email_link'); setError(null); setInfo(null); setChallengeId(null); }} className={`rounded-md py-1.5 ${channel === 'email_link' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}>Email Reset Link</button>
                <button type="button" onClick={() => { setChannel('mobile_otp'); setError(null); setInfo(null); }} className={`rounded-md py-1.5 ${channel === 'mobile_otp' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}>Mobile + Email OTP</button>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" /> <span>{error}</span>
              </div>
            )}
            {info && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> <span>{info}</span>
              </div>
            )}

            {done ? (
              <div className="space-y-3">
                <Link href="/login/student" className="btn-primary w-full py-2.5">Go to Student Login</Link>
                <Link href="/login/school" className="btn-outline w-full py-2.5">Go to School Login</Link>
              </div>
            ) : channel === 'email_link' ? (
              <form onSubmit={requestEmailLink} className="space-y-4">
                <div>
                  <label className="label">Registered Email Address or Student ID</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required className="input pl-9" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@example.com" />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Sending Reset Link…' : 'Send Password Reset Link'}
                </button>
              </form>
            ) : !challengeId ? (
              <form onSubmit={requestMobileOtp} className="space-y-4">
                <div>
                  <label className="label">Registered Mobile Number</label>
                  <div className="relative">
                    <Smartphone className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required className="input pl-9" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="10-digit registered mobile" />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Sending Codes…' : 'Send SMS & Email Reset Codes'}
                </button>
              </form>
            ) : (
              <form onSubmit={submitMobileReset} className="space-y-3">
                <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-3 text-[11px] text-imperial-700">
                  <div><b>SMS OTP:</b> <span className="font-mono">{maskedMobile}</span></div>
                  <div><b>Email Code:</b> <span className="font-mono">{maskedEmail}</span></div>
                </div>
                <div className="relative">
                  <KeyRound className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required maxLength={6} className="input pl-9 font-mono" value={smsCode} onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ''))} placeholder="6-digit SMS OTP" />
                </div>
                <div className="relative">
                  <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required maxLength={6} className="input pl-9 font-mono" value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} placeholder="6-digit Email Code" />
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" minLength={8} className="input pl-9" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 8 chars)" />
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" minLength={8} className="input pl-9" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" />
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Updating Password…' : 'Verify & Reset Password'}
                </button>
              </form>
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
