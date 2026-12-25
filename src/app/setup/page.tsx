'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { ShieldCheck, Lock, Mail, User, AlertCircle, CheckCircle2 } from 'lucide-react';

export default function InitialSetupPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [name, setName] = useState('Super Administrator');
  const [email, setEmail] = useState('controller@theimperialexpress.com');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/setup/bootstrap')
      .then((r) => r.json())
      .then((d) => setNeedsSetup(Boolean(d.needsSetup)))
      .catch(() => setError('Unable to check database status.'))
      .finally(() => setChecking(false));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/setup/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, confirmPassword }),
      });
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Setup failed.');
      else {
        setDone(d.message);
        setTimeout(() => {
          router.push(d.redirectTo || '/admin');
          router.refresh();
        }, 900);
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
              <span className="badge-gold mb-2 inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" /> First-Time Setup
              </span>
              <h1 className="font-serif text-3xl font-bold text-imperial-950">Create Super Admin</h1>
              <p className="text-xs text-imperial-600 mt-1">
                Initialize the master Super Admin account for this fresh deployment. This page locks permanently right after setup.
              </p>
            </div>

            {checking && <p className="text-center text-xs text-imperial-500">Checking database initialization state…</p>}

            {!checking && !needsSetup && !done && (
              <div className="space-y-4 text-center">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                  This platform is already initialized with registered accounts. Initial setup is permanently locked.
                </div>
                <Link href="/login" className="btn-gold w-full py-2.5">Go to Sign In</Link>
              </div>
            )}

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

            {!checking && needsSetup && !done && (
              <form onSubmit={submit} className="space-y-4">
                <div>
                  <label className="label">Full Name</label>
                  <div className="relative">
                    <User className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required className="input pl-9" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="label">Super Admin Email</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required type="email" className="input pl-9" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className="label">Create Strong Password (min 8 characters)</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required type="password" minLength={8} className="input pl-9" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Choose a strong password" />
                  </div>
                </div>
                <div>
                  <label className="label">Confirm Password</label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-imperial-400 absolute left-3 top-3" />
                    <input required type="password" minLength={8} className="input pl-9" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Repeat password" />
                  </div>
                </div>
                <button type="submit" disabled={loading} className="btn-gold w-full py-2.5">
                  {loading ? 'Creating Super Admin…' : 'Create Super Admin & Open Panel'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
