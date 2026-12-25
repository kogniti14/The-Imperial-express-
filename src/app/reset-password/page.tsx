'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { Lock, AlertCircle, CheckCircle2 } from 'lucide-react';

export default function ResetPasswordPage() {
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setToken(new URLSearchParams(window.location.search).get('token') || '');
    }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      setError('Invalid or missing password reset token link.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'token', token, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not reset password.');
      else setDone(data.message);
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
              <span className="badge-gold mb-2">Secure Password Reset</span>
              <h1 className="font-serif text-3xl font-bold text-imperial-950">Create New Password</h1>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {done ? (
              <div className="space-y-4 text-center">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" /> {done}
                </div>
                <Link href="/login/student" className="btn-gold w-full py-2.5">Sign In Now</Link>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" minLength={8} className="input pl-9" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (min 8 characters)" />
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" minLength={8} className="input pl-9" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" />
                </div>
                <button type="submit" disabled={loading || !token} className="btn-gold w-full py-2.5">
                  {loading ? 'Updating…' : 'Set New Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
