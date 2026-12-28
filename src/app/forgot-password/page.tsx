'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, ArrowLeft, RefreshCw } from 'lucide-react';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'otp' | 'password' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (step !== 'done') return;
    const t = setTimeout(() => router.push('/login/student'), 3000);
    return () => clearTimeout(t);
  }, [step, router]);

  const strengthChecks = [
    { label: 'At least 8 characters', ok: newPassword.length >= 8 },
    { label: 'Uppercase letter (A–Z)', ok: /[A-Z]/.test(newPassword) },
    { label: 'Lowercase letter (a–z)', ok: /[a-z]/.test(newPassword) },
    { label: 'Number (0–9)', ok: /[0-9]/.test(newPassword) },
    { label: 'Special character (@, #, !, $...)', ok: /[^A-Za-z0-9]/.test(newPassword) },
    { label: 'Passwords match', ok: Boolean(newPassword) && newPassword === confirmPassword },
  ];
  const allStrong = strengthChecks.every((c) => c.ok);

  async function sendEmailOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request_email_otp', identifier: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not send OTP.');
      } else {
        setInfo(data.message);
        setCooldown(45);
        setStep('otp');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyEmailOtp(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_email_otp', identifier: email.trim(), code: otp.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid or expired OTP.');
      } else {
        setResetToken(data.resetToken);
        setInfo(data.message);
        setStep('password');
      }
    } catch {
      setError('Network error while verifying OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    if (!allStrong) {
      setError('Please meet all password strength requirements and confirm both passwords match.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'token',
          token: resetToken,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Password reset failed.');
      } else {
        setInfo('Your password has been updated successfully! Redirecting to the login page…');
        setStep('done');
      }
    } catch {
      setError('Network error while updating password.');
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
              <span className="badge-gold mb-2">Email OTP Recovery</span>
              <h1 className="font-serif text-3xl font-bold text-imperial-950">Reset Password</h1>
              <p className="text-xs text-imperial-600 mt-1">
                {step === 'email' && 'Enter your registered email address to receive a 6-digit OTP (valid 5 minutes).'}
                {step === 'otp' && 'Enter the 6-digit verification OTP sent to your email address.'}
                {step === 'password' && 'Create a strong new password for your account.'}
                {step === 'done' && 'Your password has been successfully updated.'}
              </p>
            </div>

            {/* Step Indicator */}
            {step !== 'done' && (
              <div className="flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                <span className={step === 'email' ? 'text-imperial-950 underline' : 'text-emerald-700'}>1. Email</span>
                <span className="text-imperial-300">→</span>
                <span className={step === 'otp' ? 'text-imperial-950 underline' : step === 'password' ? 'text-emerald-700' : 'text-imperial-400'}>2. Verify OTP</span>
                <span className="text-imperial-300">→</span>
                <span className={step === 'password' ? 'text-imperial-950 underline' : 'text-imperial-400'}>3. New Password</span>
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

            {step === 'email' && (
              <form onSubmit={sendEmailOtp} className="space-y-4">
                <div>
                  <label className="label">Registered Email Address *</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input
                      type="email"
                      required
                      className="input pl-9"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading || !email.trim()} className="btn-gold w-full py-2.5 disabled:opacity-50">
                  {loading ? 'Sending OTP…' : 'Send Email OTP'}
                </button>
              </form>
            )}

            {step === 'otp' && (
              <form onSubmit={verifyEmailOtp} className="space-y-4">
                <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-3 text-[11px] text-imperial-700">
                  Email: <strong className="font-mono">{email}</strong> &bull; OTP expires in <strong>5 minutes</strong>.
                </div>
                <div>
                  <label className="label">6-Digit Email OTP *</label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input
                      required
                      maxLength={6}
                      autoFocus
                      inputMode="numeric"
                      className="input pl-9 font-mono text-center tracking-[0.4em] text-base"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                      placeholder="000000"
                    />
                  </div>
                </div>
                <button type="submit" disabled={loading || otp.length !== 6} className="btn-gold w-full py-2.5 disabled:opacity-50">
                  {loading ? 'Verifying OTP…' : 'Verify OTP & Continue'}
                </button>
                <div className="flex items-center justify-between text-[11px]">
                  <button
                    type="button"
                    disabled={loading || cooldown > 0}
                    onClick={() => sendEmailOtp()}
                    className="inline-flex items-center gap-1 font-semibold text-gold-700 hover:underline disabled:text-imperial-400 disabled:no-underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                  </button>
                  <button type="button" onClick={() => { setStep('email'); setOtp(''); setError(null); }} className="text-imperial-500 hover:underline">
                    Change Email
                  </button>
                </div>
              </form>
            )}

            {step === 'password' && (
              <form onSubmit={submitNewPassword} className="space-y-3.5">
                <div>
                  <label className="label">New Password *</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input
                      required
                      type="password"
                      className="input pl-9"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a strong password"
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Confirm New Password *</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input
                      required
                      type="password"
                      className="input pl-9"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                    />
                  </div>
                </div>
                <div className="rounded-xl bg-ivory-100 border border-ivory-200 p-3 space-y-1 text-[11px]">
                  {strengthChecks.map((c) => (
                    <div key={c.label} className={c.ok ? 'text-emerald-700 font-medium' : 'text-imperial-500'}>
                      {c.ok ? '✓' : '○'} {c.label}
                    </div>
                  ))}
                </div>
                <button type="submit" disabled={loading || !allStrong} className="btn-gold w-full py-2.5 disabled:opacity-50">
                  {loading ? 'Updating Password…' : 'Update Password'}
                </button>
              </form>
            )}

            {step === 'done' && (
              <div className="space-y-2.5">
                <Link href="/login/student" className="btn-primary w-full py-2.5 text-center block">Go to Student Login</Link>
                <Link href="/login/school" className="btn-outline w-full py-2.5 text-center block">Go to School Login</Link>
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
