'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { ShieldAlert, Lock, CheckCircle2, AlertCircle } from 'lucide-react';

export default function ChangePasswordPage() {
  const router = useRouter();
  const [userInfo, setUserInfo] = useState<{ email: string; name: string; mustChangePassword: boolean } | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((d) => {
        if (!d.authenticated) router.push('/login');
        else setUserInfo({ email: d.user.email, name: d.user.name, mustChangePassword: d.user.mustChangePassword });
      });
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Choose a different password from your current password.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not update password.');
      else {
        setDone('Password updated securely! Redirecting to your dashboard…');
        setTimeout(() => {
          router.push(data.redirectTo || '/');
          router.refresh();
        }, 1200);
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
              {userInfo?.mustChangePassword && (
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-[11px] font-bold text-amber-900">
                  <ShieldAlert className="h-3.5 w-3.5" /> Password Update Required
                </div>
              )}
              <h1 className="font-serif text-3xl font-bold text-imperial-950">Update Password</h1>
              <p className="text-xs text-imperial-600 mt-1">
                {userInfo ? `Signed in as ${userInfo.name} (${userInfo.email})` : 'Verifying session…'}
              </p>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" /> {error}
              </div>
            )}
            {done && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> {done}
              </div>
            )}

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="label">Current / Temporary Password</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" className="input pl-9" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Enter current password" />
                </div>
              </div>
              <div>
                <label className="label">New Password (minimum 8 characters)</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" minLength={8} className="input pl-9" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Create a strong password" />
                </div>
              </div>
              <div>
                <label className="label">Confirm New Password</label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                  <input required type="password" minLength={8} className="input pl-9" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat new password" />
                </div>
              </div>
              <button type="submit" disabled={loading || !userInfo} className="btn-gold w-full py-2.5">
                {loading ? 'Updating…' : 'Save New Password & Continue'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
