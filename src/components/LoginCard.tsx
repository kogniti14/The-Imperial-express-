'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from './PublicLayout';
import { BrandLogo } from './BrandCrest';
import { Lock, Mail, AlertCircle, KeyRound, CheckCircle2, ShieldCheck, Smartphone, RefreshCw } from 'lucide-react';

interface AuthConfig {
  emailLoginEnabled: boolean;
  googleLoginEnabled: boolean;
  googleConfigured: boolean;
  mobileOtpEnabled: boolean;
  forgotPasswordEnabled: boolean;
}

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
  const [authCfg, setAuthCfg] = useState<AuthConfig>({
    emailLoginEnabled: true,
    googleLoginEnabled: true,
    googleConfigured: false,
    mobileOtpEnabled: true,
    forgotPasswordEnabled: true,
  });

  const [mode, setMode] = useState<'password' | 'email_otp' | 'mobile_otp'>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);

  // Email OTP Login state
  const [otpEmail, setOtpEmail] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailLoginOtp, setEmailLoginOtp] = useState('');
  const [emailOtpCooldown, setEmailOtpCooldown] = useState(0);
  const [emailOtpMfaRequired, setEmailOtpMfaRequired] = useState(false);

  // Dual-Channel Mobile OTP state
  const [mobile, setMobile] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedMobile, setMaskedMobile] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [emailCode, setEmailCode] = useState('');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [maintNotice, setMaintNotice] = useState<{ isLocked: boolean; emergencyLockdown: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/auth-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setAuthCfg(d);
      })
      .catch(() => {});

    fetch('/api/public/maintenance-status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.isLocked) {
          setMaintNotice({ isLocked: true, emergencyLockdown: Boolean(d.emergencyLockdown) });
        }
      })
      .catch(() => {});

    fetch('/api/setup/bootstrap')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.needsSetup) setNeedsSetup(true);
      })
      .catch(() => {});

    if (typeof window !== 'undefined') {
      const errParam = new URLSearchParams(window.location.search).get('error');
      if (errParam) setError(errParam);
    }
  }, []);

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier,
          password,
          rememberMe,
          portal,
          totpCode: mfaRequired ? totpCode : undefined,
        }),
      });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        setError(
          res.status === 404
            ? 'Login API returned 404. Ensure Hostinger is running this app as a Node.js / Next.js server (npm run start), not static files.'
            : `Authentication server returned an unexpected response (HTTP ${res.status}). Check /api/health and server logs.`
        );
        return;
      }
      if (data.mfaRequired && !data.success) {
        setMfaRequired(true);
        if (res.ok) setStatusMsg(data.message || 'Enter the 6-digit code from your authenticator app.');
        else setError(data.error || 'Invalid authenticator code.');
      } else if (!res.ok) {
        setError(data.error || `Login failed (HTTP ${res.status}).`);
      } else {
        router.push(data.redirectTo || '/');
        router.refresh();
      }
    } catch (err) {
      setError(`Unable to reach authentication server (${err instanceof Error ? err.message : 'network error'}). Check /api/health.`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (emailOtpCooldown <= 0) return;
    const t = setTimeout(() => setEmailOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [emailOtpCooldown]);

  async function sendEmailLoginOtp(action: 'send' | 'resend' = 'send') {
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, email: otpEmail.trim(), portal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not send Email OTP.');
      } else {
        setEmailOtpSent(true);
        setEmailOtpCooldown(45);
        setStatusMsg(data.message);
      }
    } catch {
      setError('Network error while sending Email OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function verifyEmailLoginOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/email-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          email: otpEmail.trim(),
          code: emailLoginOtp.trim(),
          totpCode: emailOtpMfaRequired ? totpCode : undefined,
          portal,
        }),
      });
      const data = await res.json();
      if (data.mfaRequired && !data.success) {
        setEmailOtpMfaRequired(true);
        if (res.ok) setStatusMsg(data.message);
        else setError(data.error || 'Invalid authenticator code.');
      } else if (!res.ok) {
        setError(data.error || 'OTP verification failed.');
      } else {
        router.push(data.redirectTo || '/');
        router.refresh();
      }
    } catch {
      setError('Network error while verifying Email OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function sendMobileOtp() {
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/mobile-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', mobile }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to send OTP.');
      } else {
        setChallengeId(data.challengeId);
        setMaskedMobile(data.maskedMobile);
        setMaskedEmail(data.maskedEmail);
        setStatusMsg(data.message);
      }
    } catch {
      setError('Network error while sending OTP.');
    } finally {
      setLoading(false);
    }
  }

  async function resendMobileOtp() {
    if (!challengeId) return;
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/auth/mobile-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resend', challengeId }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not resend OTP.');
      else setStatusMsg(`${data.message} (Resends left: ${data.resendsRemaining})`);
    } finally {
      setLoading(false);
    }
  }

  async function verifyMobileOtp(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/mobile-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', challengeId, smsCode, emailCode }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Verification failed.');
      else {
        router.push(data.redirectTo || '/');
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  function handleGoogleSignIn() {
    setError(null);
    if (!authCfg.googleConfigured) {
      setError('Google OAuth 2.0 is not yet configured in server .env (add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET).');
      return;
    }
    window.location.href = `/api/auth/google?portal=${portal}`;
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

            {/* Method Toggle */}
            <div className={`grid ${authCfg.mobileOtpEnabled && portal !== 'admin' ? 'grid-cols-3' : 'grid-cols-2'} rounded-lg bg-ivory-200 p-1 mb-5 text-[11px] font-semibold gap-0.5`}>
              <button
                type="button"
                onClick={() => { setMode('password'); setError(null); setStatusMsg(null); }}
                className={`rounded-md py-1.5 ${mode === 'password' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}
              >
                Password
              </button>
              <button
                type="button"
                onClick={() => { setMode('email_otp'); setError(null); setStatusMsg(null); }}
                className={`rounded-md py-1.5 ${mode === 'email_otp' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}
              >
                Email OTP
              </button>
              {authCfg.mobileOtpEnabled && portal !== 'admin' && (
                <button
                  type="button"
                  onClick={() => { setMode('mobile_otp'); setError(null); setStatusMsg(null); }}
                  className={`rounded-md py-1.5 ${mode === 'mobile_otp' ? 'bg-white shadow text-imperial-950' : 'text-imperial-600'}`}
                >
                  Mobile OTP
                </button>
              )}
            </div>

            {maintNotice?.isLocked && (
              <div
                className={`mb-4 rounded-xl border p-3 text-xs flex items-start gap-2 ${
                  maintNotice.emergencyLockdown
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold uppercase tracking-wide">
                    {maintNotice.emergencyLockdown ? 'Emergency Lockdown Active' : 'Maintenance Mode Is ON'}
                  </div>
                  <p className="mt-0.5 leading-snug">
                    Only authorised <strong>Super Admin</strong> accounts can sign in right now. All public, student, school, and staff access is temporarily paused across web, tablet, and mobile.
                  </p>
                </div>
              </div>
            )}
            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" /> <span>{error}</span>
              </div>
            )}
            {needsSetup && (
              <div className="mb-4 rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-950 space-y-1.5">
                <div className="font-bold">Fresh Database Detected (0 Accounts)</div>
                <p>No Super Admin exists on this deployment yet.</p>
                <Link href="/setup" className="inline-block font-bold text-gold-800 underline">
                  Complete First-Time Super Admin Setup →
                </Link>
              </div>
            )}
            {statusMsg && (
              <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> <span>{statusMsg}</span>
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

                {!mfaRequired && (
                  <label className="flex items-center gap-2 text-xs text-imperial-700 cursor-pointer">
                    <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                    Remember me for 30 days on this device
                  </label>
                )}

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
                      onClick={() => { setMfaRequired(false); setTotpCode(''); setStatusMsg(null); setError(null); }}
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
            ) : mode === 'email_otp' ? (
              <div className="space-y-4">
                {!emailOtpSent ? (
                  <>
                    <div>
                      <label className="label">Registered Email Address</label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                        <input
                          type="email"
                          required
                          className="input pl-9"
                          value={otpEmail}
                          onChange={(e) => setOtpEmail(e.target.value)}
                          placeholder="name@example.com"
                        />
                      </div>
                      <p className="text-[11px] text-imperial-500 mt-1">
                        A 6-digit single-use login OTP will be sent to your registered email (valid 5 minutes).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => sendEmailLoginOtp('send')}
                      disabled={loading || !otpEmail.includes('@')}
                      className="btn-gold w-full py-2.5 disabled:opacity-50"
                    >
                      {loading ? 'Sending OTP…' : 'Send Email Login OTP'}
                    </button>
                  </>
                ) : (
                  <form onSubmit={verifyEmailLoginOtp} className="space-y-3.5">
                    <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-3 text-[11px] text-imperial-700">
                      OTP sent to: <strong className="font-mono">{otpEmail}</strong> (valid 5 minutes)
                    </div>
                    <div>
                      <label className="label">6-Digit Email Login OTP</label>
                      <div className="relative">
                        <KeyRound className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                        <input
                          required
                          maxLength={6}
                          inputMode="numeric"
                          disabled={emailOtpMfaRequired}
                          className="input pl-9 font-mono text-center tracking-[0.35em] text-base"
                          value={emailLoginOtp}
                          onChange={(e) => setEmailLoginOtp(e.target.value.replace(/\D/g, ''))}
                          placeholder="000000"
                        />
                      </div>
                    </div>
                    {emailOtpMfaRequired && (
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
                      </div>
                    )}
                    <button type="submit" disabled={loading || emailLoginOtp.length !== 6} className="btn-gold w-full py-2.5 disabled:opacity-50">
                      {loading ? 'Verifying OTP…' : emailOtpMfaRequired ? 'Verify MFA & Sign In' : 'Verify OTP & Sign In'}
                    </button>
                    <div className="flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() => sendEmailLoginOtp('resend')}
                        disabled={loading || emailOtpCooldown > 0}
                        className="inline-flex items-center gap-1 font-semibold text-gold-700 hover:underline disabled:text-imperial-400 disabled:no-underline"
                      >
                        <RefreshCw className="h-3 w-3" />
                        {emailOtpCooldown > 0 ? `Resend in ${emailOtpCooldown}s` : 'Resend OTP'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setEmailOtpSent(false); setEmailLoginOtp(''); setEmailOtpMfaRequired(false); setTotpCode(''); }}
                        className="text-imperial-500 hover:underline"
                      >
                        Change Email
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {!challengeId ? (
                  <>
                    <div>
                      <label className="label">Registered Mobile Number</label>
                      <div className="relative">
                        <Smartphone className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                        <input
                          required
                          className="input pl-9"
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value)}
                          placeholder="10-digit registered mobile"
                        />
                      </div>
                      <p className="text-[11px] text-imperial-500 mt-1">
                        Separate OTP codes will be sent to your registered mobile (SMS) and linked email.
                      </p>
                    </div>
                    <button type="button" onClick={sendMobileOtp} disabled={loading || mobile.replace(/\D/g, '').length < 10} className="btn-gold w-full py-2.5">
                      {loading ? 'Checking & Sending…' : 'Send Dual OTP Verification Codes'}
                    </button>
                  </>
                ) : (
                  <form onSubmit={verifyMobileOtp} className="space-y-3.5">
                    <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-3 text-[11px] text-imperial-700 space-y-0.5">
                      <div><b>SMS OTP sent to:</b> <span className="font-mono">{maskedMobile}</span></div>
                      <div><b>Email code sent to:</b> <span className="font-mono">{maskedEmail}</span></div>
                    </div>
                    <div>
                      <label className="label">6-Digit SMS OTP</label>
                      <div className="relative">
                        <KeyRound className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                        <input required maxLength={6} className="input pl-9 font-mono tracking-widest" value={smsCode} onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ''))} placeholder="SMS Code" />
                      </div>
                    </div>
                    <div>
                      <label className="label">6-Digit Email Verification Code</label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                        <input required maxLength={6} className="input pl-9 font-mono tracking-widest" value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} placeholder="Email Code" />
                      </div>
                    </div>
                    <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                      {loading ? 'Verifying Both Codes…' : 'Verify Both Codes & Sign In'}
                    </button>
                    <div className="flex items-center justify-between text-[11px]">
                      <button type="button" onClick={resendMobileOtp} disabled={loading} className="inline-flex items-center gap-1 font-semibold text-gold-700 hover:underline">
                        <RefreshCw className="h-3 w-3" /> Resend Codes
                      </button>
                      <button type="button" onClick={() => { setChallengeId(null); setSmsCode(''); setEmailCode(''); }} className="text-imperial-500 hover:underline">
                        Change Number
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Google OAuth 2.0 Direct Login */}
            {authCfg.googleLoginEnabled && portal !== 'admin' && (
              <div className="mt-5">
                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-ivory-300" />
                  <span className="flex-shrink mx-3 text-[10px] uppercase tracking-widest text-imperial-400 font-semibold">or</span>
                  <div className="flex-grow border-t border-ivory-300" />
                </div>
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="mt-2 w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-ivory-300 bg-white hover:bg-ivory-50 px-4 py-2.5 text-xs font-bold text-imperial-900 shadow-sm transition"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                  </svg>
                  Continue with Google
                </button>
              </div>
            )}

            <div className="mt-5 flex items-center justify-between text-xs text-imperial-600 border-t border-ivory-200 pt-4">
              {portal === 'student' && <Link href="/register/student" className="font-semibold text-gold-700 hover:underline">New Student? Register →</Link>}
              {portal === 'school' && <Link href="/register/school" className="font-semibold text-gold-700 hover:underline">New School? Register →</Link>}
              {portal === 'admin' && <Link href="/login/student" className="hover:underline">Student Login</Link>}
              {authCfg.forgotPasswordEnabled && <Link href="/forgot-password" className="hover:underline font-medium">Forgot Password?</Link>}
              <Link href="/contact" className="hover:underline">Need Help?</Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
