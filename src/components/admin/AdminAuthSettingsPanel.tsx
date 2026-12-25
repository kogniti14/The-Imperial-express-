'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, CheckCircle2, AlertCircle, RefreshCw, KeyRound } from 'lucide-react';

export function AdminAuthSettingsPanel({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/master/auth-settings');
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Failed to load authentication settings.');
      else {
        setData(d);
        setForm(d.settings || {});
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/admin/master/auth-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Save failed.');
    else {
      notify(d.message);
      load();
    }
  }

  if (loading && !data) return <div className="card p-10 text-center text-sm text-imperial-500">Loading Authentication &amp; Security Settings…</div>;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <KeyRound className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">Settings · Super Admin Only</div>
              <h2 className="font-serif text-2xl font-bold">Authentication &amp; Security</h2>
              <p className="text-xs text-ivory-300">Control Google OAuth 2.0, Email &amp; Password, Dual-Channel Mobile OTP, Forgot Password, providers, and live auth logs.</p>
            </div>
          </div>
          <button type="button" onClick={load} className="btn-outline text-xs py-1.5 px-3 bg-white/10 text-white border-white/20 inline-flex items-center gap-1">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <form onSubmit={save} className="card space-y-4 text-xs">
          <h3 className="font-serif text-xl font-bold text-imperial-950">Login Methods &amp; Policies</h3>
          <div className="space-y-2.5">
            {[
              { key: 'emailLoginEnabled', label: 'Email & Password Login (with Remember Me)' },
              { key: 'googleLoginEnabled', label: 'Google Direct Sign-In (OAuth 2.0)' },
              { key: 'allowGoogleRegistration', label: 'Allow New Student Registration via Google (Never grants Admin)' },
              { key: 'mobileOtpEnabled', label: 'Mobile Number Login with Dual SMS + Email OTP' },
              { key: 'forgotPasswordEnabled', label: 'Forgot Password (Reset Link + Dual OTP)' },
            ].map((item) => (
              <label key={item.key} className="flex items-center justify-between gap-2 rounded-xl border border-ivory-200 px-3 py-2.5 cursor-pointer hover:bg-ivory-50">
                <span className="font-semibold text-imperial-900">{item.label}</span>
                <input type="checkbox" checked={Boolean(form[item.key])} onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })} />
              </label>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-3 pt-2">
            <div>
              <label className="label">OTP Expiry (min)</label>
              <input type="number" min={2} max={30} className="input py-1.5 text-xs" value={form.otpExpiryMinutes || 10} onChange={(e) => setForm({ ...form, otpExpiryMinutes: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Max OTP Resends</label>
              <input type="number" min={1} max={10} className="input py-1.5 text-xs" value={form.otpMaxResends || 3} onChange={(e) => setForm({ ...form, otpMaxResends: Number(e.target.value) })} />
            </div>
            <div>
              <label className="label">Reset Link (min)</label>
              <input type="number" min={5} max={120} className="input py-1.5 text-xs" value={form.resetTokenExpiryMinutes || 30} onChange={(e) => setForm({ ...form, resetTokenExpiryMinutes: Number(e.target.value) })} />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Email Provider</label>
              <select className="input py-1.5 text-xs" value={form.emailProvider || 'SMTP'} onChange={(e) => setForm({ ...form, emailProvider: e.target.value })}>
                <option value="SMTP">SMTP (Nodemailer)</option>
                <option value="RESEND">Resend API</option>
              </select>
            </div>
            <div>
              <label className="label">SMS OTP Provider</label>
              <select className="input py-1.5 text-xs" value={form.smsProvider || 'NONE'} onChange={(e) => setForm({ ...form, smsProvider: e.target.value })}>
                <option value="NONE">None / Log Only</option>
                <option value="MSG91">MSG91 (India)</option>
                <option value="TWILIO">Twilio</option>
              </select>
            </div>
          </div>

          <button type="submit" className="btn-gold w-full py-2.5 text-xs">Save Authentication Settings</button>
        </form>

        <div className="card space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-gold-700" />
            <h3 className="font-serif text-xl font-bold text-imperial-950">Provider Readiness (.env Status)</h3>
          </div>
          {[
            { ok: data?.providers?.googleOAuth, label: 'Google OAuth 2.0 (GOOGLE_CLIENT_ID / SECRET)' },
            { ok: data?.providers?.smtp, label: 'Email via SMTP (SMTP_HOST / USER / PASS)' },
            { ok: data?.providers?.resend, label: 'Email via Resend (RESEND_API_KEY)' },
            { ok: data?.providers?.msg91, label: 'SMS via MSG91 (SMS_PROVIDER=MSG91, SMS_API_KEY)' },
            { ok: data?.providers?.twilio, label: 'SMS via Twilio (TWILIO_ACCOUNT_SID / TOKEN / FROM)' },
          ].map((p) => (
            <div key={p.label} className="flex items-center justify-between gap-2 rounded-lg border border-ivory-200 px-3 py-2">
              <span className="font-medium text-imperial-900">{p.label}</span>
              {p.ok ? <span className="badge-emerald inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> READY</span> : <span className="badge-amber">NOT SET</span>}
            </div>
          ))}
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
              <div className="text-[10px] uppercase font-bold text-rose-700">Total Failed Logins</div>
              <div className="font-serif text-2xl font-bold text-rose-900">{data?.stats?.failedLogins ?? 0}</div>
            </div>
            <div className="rounded-xl bg-ivory-100 border border-ivory-300 p-3">
              <div className="text-[10px] uppercase font-bold text-imperial-600">Recent OTP Challenges</div>
              <div className="font-serif text-2xl font-bold text-imperial-950">{data?.stats?.otpChallenges ?? 0}</div>
            </div>
          </div>
        </div>
      </div>

      {/* OTP Delivery Status */}
      <div className="table-wrap bg-white">
        <div className="px-4 py-3 border-b border-ivory-200 font-serif text-lg font-bold text-imperial-950">Dual-Channel OTP Delivery Status</div>
        <table className="w-full text-xs text-left">
          <thead className="bg-ivory-200 uppercase text-[10px] text-imperial-600">
            <tr>
              <th className="px-4 py-2.5">Purpose</th>
              <th className="px-4 py-2.5">User</th>
              <th className="px-4 py-2.5">SMS Status</th>
              <th className="px-4 py-2.5">Email Status</th>
              <th className="px-4 py-2.5">Resends / Attempts</th>
              <th className="px-4 py-2.5">State</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {(data?.otpChallenges || []).map((c: any) => (
              <tr key={c.id}>
                <td className="px-4 py-2 font-mono font-bold text-[11px]">{c.purpose}</td>
                <td className="px-4 py-2">{c.userName} <span className="text-imperial-400">({c.userEmail})</span></td>
                <td className="px-4 py-2"><span className={c.smsStatus === 'SENT' ? 'badge-emerald' : 'badge-amber'}>{c.smsStatus}</span></td>
                <td className="px-4 py-2"><span className={c.emailStatus === 'SENT' ? 'badge-emerald' : 'badge-amber'}>{c.emailStatus}</span></td>
                <td className="px-4 py-2">{c.resendCount} / {c.attempts}</td>
                <td className="px-4 py-2">{c.consumed ? <span className="badge-emerald">USED</span> : new Date(c.expiresAt) < new Date() ? <span className="badge-navy">EXPIRED</span> : <span className="badge-gold">ACTIVE</span>}</td>
              </tr>
            ))}
            {(!data?.otpChallenges || data.otpChallenges.length === 0) && (
              <tr><td colSpan={6} className="px-4 py-5 text-center text-imperial-500">No dual-channel OTP challenges issued yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
