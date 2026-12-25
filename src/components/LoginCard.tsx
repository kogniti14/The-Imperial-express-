'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from './PublicLayout';
import { BrandLogo } from './BrandCrest';
import { Lock, Mail, AlertCircle, KeyRound, CheckCircle2, ShieldCheck } from 'lucide-react';

export function LoginCard({
  portal,
  title,
  subtitle,
}: {
  portal: 'student' | 'school' | 'admin';
  title: string;
  subtitle: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpSentMsg, setOtpSentMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password, portal, totpCode: mfaRequired ? totpCode : undefined }),
      });
      const data = await res.json();
      if (data.mfaRequired && !data.success) {
        setMfaRequired(true);
        if (res.ok) setOtpSentMsg(data.message || 'Enter the 6-digit code from your authenticator app.');
        else setError(data.error || 'Invalid authenticator code.');
      } else if (!res.ok) {
        setError(data.error || 'Login failed.');
      } else {
        router.push(data.redirectTo || '/');
        router.refresh();
      }
    } catch {
      setError('Unable to reach authentication server.');
    } finally {
      setLoading(false);
    }
  }

  async function sendOtp() {
    setLoading(true);
    setError(null);
    setOtpSentMsg(null);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', identifier }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Unable to send OTP.');
      else setOtpSentMsg(data.message);
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', identifier, code: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Invalid OTP.');
      else {
        router.push(data.redirectTo || '/');
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <section className="py-16 bg-gradient-to-b from-ivory-200/70 to-ivory-100">
        <div className="container-page max-w-md">
          <div className="card p-8 shadow-imperial-lg border-gold-200">
            <div className="text-center mb-6">
              <BrandLogo className="h-14 w-auto mx-auto mb-3" />
              <span className="badge-gold mb-2 uppercase">{portal} portal</span>
              <h1 className="font-serif text-3xl font-bold text-imperial-950">{title}</h1>
              <p className="text-xs text-imperial-600 mt-1">{subtitle}</p>
            </div>

            {portal === 'student' && (
              <div className="grid grid-cols-2 rounded-lg bg-ivory-200 p-1 mb-5 text-xs font-semibold">
                <button type="button" onClick={() => setMode('password')} className={`rounded-md py-1.5 ${mode === 'password' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}>Password Login</button>
                <button type="button" onClick={() => setMode('otp')} className={`rounded-md py-1.5 ${mode === 'otp' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}>OTP Login</button>
              </div>
            )}

            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {otpSentMsg && (
              <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> {otpSentMsg}
              </div>
            )}

            {mode === 'password' ? (
              <form onSubmit={handlePasswordLogin} className="space-y-4">
                <div>
                  <label className="label">
                    {portal === 'student' ? 'Email, Mobile, or Student ID (IE-STU-...)' : 'Email or Registered Mobile'}
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input
                      required
                      disabled={mfaRequired}
                      className="input pl-9"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={portal === 'student' ? 'IE-STU-26-XXXXXX or email' : 'name@example.com'}
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Password</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input
                      required
                      disabled={mfaRequired}
                      type="password"
                      className="input pl-9"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                {mfaRequired && (
                  <div className="rounded-xl border border-gold-300 bg-gold-50/60 p-3 space-y-2">
                    <label className="label flex items-center gap-1.5 text-imperial-900">
                      <ShieldCheck className="h-4 w-4 text-gold-700" /> Authenticator 6-Digit Code (MFA)
                    </label>
                    <input
                      required
                      maxLength={6}
                      autoFocus
                      className="input font-mono text-center tracking-widest text-base"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                    />
                    <button
                      type="button"
                      onClick={() => { setMfaRequired(false); setTotpCode(''); setOtpSentMsg(null); setError(null); }}
                      className="text-[11px] font-semibold text-imperial-600 hover:underline"
                    >
                      Use a different account
                    </button>
                  </div>
                )}

                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Verifying…' : mfaRequired ? 'Verify MFA & Sign In' : 'Sign In Securely'}
                </button>
              </form>
            ) : (
              <form onSubmit={verifyOtp} className="space-y-4">
                <div>
                  <label className="label">Email or Registered Mobile</label>
                  <input required className="input" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="name@example.com" />
                </div>
                <button type="button" onClick={sendOtp} disabled={loading || !identifier} className="btn-outline w-full text-xs">
                  Send One-Time Code (OTP)
                </button>
                <div>
                  <label className="label">6-Digit OTP</label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required className="input pl-9" value={otpCode} onChange={(e) => setOtpCode(e.target.value)} placeholder="Enter OTP" />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">Verify &amp; Login</button>
              </form>
            )}

            <div className="mt-5 flex items-center justify-between text-xs text-imperial-600 border-t border-ivory-200 pt-4">
              {portal === 'student' && <Link href="/register/student" className="font-semibold text-gold-700 hover:underline">New Student? Register →</Link>}
              {portal === 'school' && <Link href="/register/school" className="font-semibold text-gold-700 hover:underline">New School? Register →</Link>}
              {portal === 'admin' && <Link href="/login/student" className="hover:underline">Student Login</Link>}
              <Link href="/forgot-password" className="hover:underline font-medium">Forgot Password?</Link>
              <Link href="/contact" className="hover:underline">Need Help?</Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
