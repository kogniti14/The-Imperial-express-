'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  BadgeDollarSign, CheckCircle2, AlertCircle, RefreshCw, ShieldCheck,
  ExternalLink, Trash2, Plus, BarChart3, Sliders, Activity, Eye, Unplug,
} from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

type SubTab = 'overview' | 'placements' | 'analytics' | 'compliance';

const STATUS_BADGE: Record<string, string> = {
  NOT_CONNECTED: 'bg-slate-100 text-slate-700 border-slate-200',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-800 border-amber-300',
  APPROVED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  DISAPPROVED: 'bg-rose-100 text-rose-800 border-rose-300',
  SUSPENDED: 'bg-rose-100 text-rose-800 border-rose-300',
};

function fmtMoney(val: number | null | undefined, currency = 'INR') {
  if (val === null || val === undefined) return '—';
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(val);
  } catch {
    return `${currency} ${val.toFixed(2)}`;
  }
}

export function AdminMonetizationPanel({ notify }: { notify: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Config form state
  const [publisherId, setPublisherId] = useState('');
  const [adClientId, setAdClientId] = useState('');
  const [verificationMetaTag, setVerificationMetaTag] = useState('');
  const [adsTxtContent, setAdsTxtContent] = useState('');
  const [approvalStatus, setApprovalStatus] = useState('NOT_CONNECTED');
  const [adsEnabled, setAdsEnabled] = useState(false);
  const [autoAdsEnabled, setAutoAdsEnabled] = useState(false);
  const [manualAdsEnabled, setManualAdsEnabled] = useState(false);
  const [childDirectedMode, setChildDirectedMode] = useState(true);
  const [requireConsent, setRequireConsent] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [adFrequency, setAdFrequency] = useState('BALANCED');
  const [pageControls, setPageControls] = useState<Record<string, boolean>>({});

  // Diagnostics state
  const [diagChecks, setDiagChecks] = useState<Array<{ label: string; ok: boolean; detail: string }> | null>(null);

  // New Manual Ad Unit form
  const [unitForm, setUnitForm] = useState({
    name: '',
    slotId: '',
    placement: 'BETWEEN_SECTIONS',
    format: 'auto',
    pageScope: 'ALL_ELIGIBLE',
    deviceTarget: 'ALL',
    fullWidthResponsive: true,
  });

  // Analytics state
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [analytics, setAnalytics] = useState<any>(null);
  const [syncing, setSyncing] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/monetization/adsense');
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Unable to load Google AdSense configuration.');
      } else {
        setData(d);
        const c = d.config;
        setPublisherId(c.publisherId || '');
        setAdClientId(c.adClientId || '');
        setVerificationMetaTag(c.verificationMetaTag || '');
        setAdsTxtContent(c.adsTxtContent || '');
        setApprovalStatus(c.approvalStatus || 'NOT_CONNECTED');
        setAdsEnabled(Boolean(c.adsEnabled));
        setAutoAdsEnabled(Boolean(c.autoAdsEnabled));
        setManualAdsEnabled(Boolean(c.manualAdsEnabled));
        setChildDirectedMode(Boolean(c.childDirectedMode));
        setRequireConsent(Boolean(c.requireConsent));
        setPreviewMode(Boolean(c.previewMode));
        setAdFrequency(c.adFrequency || 'BALANCED');
        setPageControls(c.pageControls || {});
      }
    } catch {
      setError('Network error loading Google AdSense panel.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAnalytics = useCallback(async (r: string) => {
    try {
      const res = await fetch(`/api/admin/monetization/adsense/analytics?range=${r}`);
      const d = await res.json();
      if (res.ok) setAnalytics(d);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (subTab === 'analytics') loadAnalytics(range);
  }, [subTab, range, loadAnalytics]);

  async function saveConfig(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    const res = await fetch('/api/admin/monetization/adsense', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_config',
        publisherId,
        adClientId,
        verificationMetaTag,
        adsTxtContent,
        approvalStatus,
        adsEnabled,
        autoAdsEnabled,
        manualAdsEnabled,
        childDirectedMode,
        requireConsent,
        previewMode,
        adFrequency,
      }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Failed to save configuration.');
    else {
      notify(d.message || 'Saved!');
      loadConfig();
    }
  }

  async function runDiagnostics() {
    setError(null);
    const res = await fetch('/api/admin/monetization/adsense', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'test_integration' }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Diagnostic failed.');
    else {
      setDiagChecks(d.checks || []);
      notify('Integration diagnostics completed.');
      loadConfig();
    }
  }

  async function disconnectAccount() {
    if (!window.confirm('Disconnect Google AdSense? This will immediately disable all website ads and clear Publisher ID settings.')) return;
    const res = await fetch('/api/admin/monetization/adsense', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disconnect' }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Disconnect failed.');
    else {
      notify(d.message);
      setDiagChecks(null);
      loadConfig();
    }
  }

  async function savePageControls() {
    setError(null);
    const res = await fetch('/api/admin/monetization/adsense', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_page_controls', pageControls, adFrequency, previewMode }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Failed to save page controls.');
    else {
      notify(d.message);
      loadConfig();
    }
  }

  async function createUnit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/admin/monetization/adsense/units', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', ...unitForm }),
    });
    const d = await res.json();
    if (!res.ok) setError(d.error || 'Could not create ad unit.');
    else {
      notify('AdSense unit created!');
      setUnitForm({ name: '', slotId: '', placement: 'BETWEEN_SECTIONS', format: 'auto', pageScope: 'ALL_ELIGIBLE', deviceTarget: 'ALL', fullWidthResponsive: true });
      loadConfig();
    }
  }

  async function syncReports() {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/monetization/adsense/analytics', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Unable to sync Google AdSense API.');
      else {
        notify(d.message);
        loadAnalytics(range);
      }
    } finally {
      setSyncing(false);
    }
  }

  if (loading && !data) {
    return <div className="card p-10 text-center text-sm text-imperial-500">Loading Google AdSense Monetization Control…</div>;
  }

  const tabs: Array<{ id: SubTab; label: string; icon: any }> = [
    { id: 'overview', label: 'Google AdSense Setup', icon: BadgeDollarSign },
    { id: 'placements', label: 'Placements & Page Controls', icon: Sliders },
    { id: 'analytics', label: 'Earnings & Revenue', icon: BarChart3 },
    { id: 'compliance', label: 'Compliance & Diagnostics', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30 shadow-imperial-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <BadgeDollarSign className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">Monetization · Super Admin Only</div>
              <h2 className="font-serif text-2xl font-bold">Google AdSense Automatic Monetization</h2>
              <p className="text-xs text-ivory-300">
                Real Google AdSense publisher integration, ownership verification, ads.txt, Auto Ads, manual responsive units, and official API reporting. Zero fake ads or simulated earnings.
              </p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase ${STATUS_BADGE[approvalStatus] || STATUS_BADGE.NOT_CONNECTED}`}>
              {approvalStatus.replace(/_/g, ' ')}
            </span>
            <span className="text-[11px] text-ivory-300">
              {approvalStatus === 'APPROVED' && adsEnabled ? 'Live AdSense Script Active' : 'No live ads serving (Safe Mode)'}
            </span>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                active ? 'bg-imperial-950 text-gold-300 shadow-sm' : 'bg-white border border-ivory-300 text-imperial-700 hover:bg-ivory-200'
              }`}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* ==================== 1. GOOGLE ADSENSE SETUP ==================== */}
      {subTab === 'overview' && (
        <form onSubmit={saveConfig} className="space-y-5">
          {approvalStatus !== 'APPROVED' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <b>Monetization Status: {approvalStatus.replace(/_/g, ' ')}.</b> Live Google AdSense scripts and ad units stay automatically suppressed until Google approves your domain and you set status to <b>APPROVED</b> and enable the Master Switch. Ownership verification meta tag &amp; <a href="/ads.txt" target="_blank" rel="noreferrer" className="underline font-bold">/ads.txt</a> work immediately once saved.
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="card space-y-4">
              <h3 className="font-serif text-xl font-bold text-imperial-950">Publisher Account &amp; Verification</h3>
              <div>
                <label className="label">Google AdSense Publisher ID</label>
                <input className="input font-mono text-xs" placeholder="pub-1234567890123456" value={publisherId} onChange={(e) => setPublisherId(e.target.value)} />
                <p className="text-[11px] text-imperial-500 mt-1">Found in AdSense → Account → Account Information.</p>
              </div>
              <div>
                <label className="label">Ad Client ID (auto-derived if left blank)</label>
                <input className="input font-mono text-xs" placeholder="ca-pub-1234567890123456" value={adClientId} onChange={(e) => setAdClientId(e.target.value)} />
              </div>
              <div>
                <label className="label">Site Verification Meta Tag Value (<code>google-adsense-account</code>)</label>
                <input className="input font-mono text-xs" placeholder="ca-pub-1234567890123456" value={verificationMetaTag} onChange={(e) => setVerificationMetaTag(e.target.value)} />
                <p className="text-[11px] text-imperial-500 mt-1">Automatically rendered in SSR HTML <code>&lt;head&gt;</code> for Google verification.</p>
              </div>
              <div>
                <label className="label"><code>/ads.txt</code> Entry (Auto-generated from Publisher ID)</label>
                <textarea rows={2} className="input font-mono text-xs" placeholder="google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0" value={adsTxtContent} onChange={(e) => setAdsTxtContent(e.target.value)} />
                <a href="/ads.txt" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold text-gold-700 hover:underline mt-1">
                  Inspect Live /ads.txt <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div className="card space-y-4">
              <h3 className="font-serif text-xl font-bold text-imperial-950">Activation, Auto Ads &amp; Safety Controls</h3>
              <div>
                <label className="label">Google AdSense Approval Status</label>
                <select className="input text-xs font-semibold" value={approvalStatus} onChange={(e) => setApprovalStatus(e.target.value)}>
                  <option value="NOT_CONNECTED">Not Connected</option>
                  <option value="PENDING_APPROVAL">Pending Google Review / Approval</option>
                  <option value="APPROVED">Approved by Google AdSense</option>
                  <option value="DISAPPROVED">Disapproved (Needs Fix)</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>
              </div>

              <div className="space-y-2.5 text-xs pt-1">
                <label className="flex items-start gap-2.5 rounded-xl border border-ivory-200 p-3 cursor-pointer hover:bg-ivory-50">
                  <input type="checkbox" className="mt-0.5" checked={adsEnabled} disabled={approvalStatus !== 'APPROVED'} onChange={(e) => setAdsEnabled(e.target.checked)} />
                  <span>
                    <b className="text-imperial-950">Master Website Ads Switch</b>
                    <span className="block text-[11px] text-imperial-500">Only active when status is APPROVED. Instantly pauses/enables all ads globally.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-ivory-200 p-3 cursor-pointer hover:bg-ivory-50">
                  <input type="checkbox" className="mt-0.5" checked={autoAdsEnabled} onChange={(e) => setAutoAdsEnabled(e.target.checked)} />
                  <span>
                    <b className="text-imperial-950">Google AdSense Auto Ads</b>
                    <span className="block text-[11px] text-imperial-500">Loads official <code>adsbygoogle.js</code> so Google places responsive ads automatically on eligible pages.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-ivory-200 p-3 cursor-pointer hover:bg-ivory-50">
                  <input type="checkbox" className="mt-0.5" checked={manualAdsEnabled} onChange={(e) => setManualAdsEnabled(e.target.checked)} />
                  <span>
                    <b className="text-imperial-950">Manual Responsive Ad Units</b>
                    <span className="block text-[11px] text-imperial-500">Enable specific Header, Footer, Sidebar, In-Content &amp; Between-Sections slots below.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 cursor-pointer">
                  <input type="checkbox" className="mt-0.5" checked={childDirectedMode} onChange={(e) => setChildDirectedMode(e.target.checked)} />
                  <span>
                    <b className="text-emerald-950">Child-Directed / Non-Personalized Ads Safeguard (Recommended)</b>
                    <span className="block text-[11px] text-emerald-800">Sets non-personalized &amp; TFCD tags to protect Classes 4–9 students under COPPA &amp; India DPDP Act.</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-ivory-200 p-3 cursor-pointer hover:bg-ivory-50">
                  <input type="checkbox" className="mt-0.5" checked={requireConsent} onChange={(e) => setRequireConsent(e.target.checked)} />
                  <span>
                    <b className="text-imperial-950">Cookie &amp; Ad Consent Banner</b>
                    <span className="block text-[11px] text-imperial-500">Requests visitor choice (Accept / Non-Personalized Only) before loading ad scripts.</span>
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-gold text-xs px-5 py-2.5">Save AdSense Configuration</button>
              <button type="button" onClick={runDiagnostics} className="btn-outline text-xs px-4 py-2.5 inline-flex items-center gap-1.5">
                <Activity className="h-4 w-4" /> Test Integration &amp; Diagnostics
              </button>
            </div>
            {data?.config?.publisherId && (
              <button type="button" onClick={disconnectAccount} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100">
                <Unplug className="h-4 w-4" /> Disconnect Account
              </button>
            )}
          </div>

          {diagChecks && (
            <div className="card space-y-2">
              <h4 className="font-bold text-sm text-imperial-950">Integration Diagnostics Report</h4>
              {diagChecks.map((c) => (
                <div key={c.label} className="flex items-center justify-between gap-3 rounded-lg border border-ivory-200 px-3 py-2 text-xs">
                  <span className="flex items-center gap-2 font-semibold">
                    {c.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
                    {c.label}
                  </span>
                  <span className="text-imperial-600 text-right">{c.detail}</span>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* ==================== 2. PLACEMENTS & PAGE CONTROLS ==================== */}
      {subTab === 'placements' && (
        <div className="space-y-5">
          <div className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Individual Page Controls &amp; Frequency</h3>
                <p className="text-xs text-imperial-500">Toggle advertisements on eligible public pages. Portals, exams, login, register &amp; verify pages are permanently ad-free.</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select className="input py-1.5 text-xs w-auto" value={adFrequency} onChange={(e) => setAdFrequency(e.target.value)}>
                  <option value="LOW">Low Frequency</option>
                  <option value="BALANCED">Balanced (Recommended)</option>
                  <option value="STANDARD">Standard News Portal</option>
                </select>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-gold-800 bg-gold-50 border border-gold-300 rounded-lg px-3 py-1.5 cursor-pointer">
                  <Eye className="h-3.5 w-3.5" />
                  <input type="checkbox" checked={previewMode} onChange={(e) => setPreviewMode(e.target.checked)} />
                  Super Admin Preview Mode
                </label>
                <button type="button" onClick={savePageControls} className="btn-primary py-1.5 px-4 text-xs">Save Controls</button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(data?.eligiblePages || []).map((p: any) => (
                <label key={p.key} className="flex items-center justify-between gap-2 rounded-xl border border-ivory-200 px-3 py-2.5 text-xs hover:bg-ivory-50 cursor-pointer">
                  <div>
                    <div className="font-semibold text-imperial-950">{p.label}</div>
                    <div className="font-mono text-[10px] text-imperial-400">{p.path}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={pageControls[p.key] !== false}
                    onChange={(e) => setPageControls((prev) => ({ ...prev, [p.key]: e.target.checked }))}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Manual Ad Unit Manager */}
          <div className="card space-y-4">
            <h3 className="font-serif text-xl font-bold text-imperial-950">Manual Advertisement Units</h3>
            <form onSubmit={createUnit} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <input required className="input py-2 text-xs" placeholder="Unit Name" value={unitForm.name} onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })} />
              <input required className="input py-2 text-xs font-mono" placeholder="Slot ID (10 digits)" value={unitForm.slotId} onChange={(e) => setUnitForm({ ...unitForm, slotId: e.target.value })} />
              <select className="input py-2 text-xs" value={unitForm.placement} onChange={(e) => setUnitForm({ ...unitForm, placement: e.target.value })}>
                {(data?.placements || []).map((pl: any) => <option key={pl.key} value={pl.key}>{pl.key}</option>)}
              </select>
              <select className="input py-2 text-xs" value={unitForm.pageScope} onChange={(e) => setUnitForm({ ...unitForm, pageScope: e.target.value })}>
                <option value="ALL_ELIGIBLE">All Eligible Pages</option>
                {(data?.eligiblePages || []).map((p: any) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <select className="input py-2 text-xs" value={unitForm.deviceTarget} onChange={(e) => setUnitForm({ ...unitForm, deviceTarget: e.target.value })}>
                <option value="ALL">Desktop &amp; Mobile</option>
                <option value="DESKTOP">Desktop Only</option>
                <option value="MOBILE">Mobile Only</option>
              </select>
              <button type="submit" className="btn-gold py-2 text-xs inline-flex items-center justify-center gap-1">
                <Plus className="h-3.5 w-3.5" /> Add Unit
              </button>
            </form>

            <div className="table-wrap bg-white">
              <table className="w-full text-xs text-left">
                <thead className="bg-ivory-200 uppercase text-[10px] text-imperial-600">
                  <tr>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Slot ID</th>
                    <th className="px-4 py-2.5">Placement</th>
                    <th className="px-4 py-2.5">Scope / Device</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {(data?.units || []).map((u: any) => (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5 font-semibold">{u.name}</td>
                      <td className="px-4 py-2.5 font-mono">{u.slotId}</td>
                      <td className="px-4 py-2.5"><span className="badge-navy text-[10px]">{u.placement}</span></td>
                      <td className="px-4 py-2.5 text-imperial-600">{u.pageScope} · {u.deviceTarget}</td>
                      <td className="px-4 py-2.5"><span className={u.enabled ? 'badge-emerald' : 'badge-amber'}>{u.enabled ? 'ENABLED' : 'PAUSED'}</span></td>
                      <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch('/api/admin/monetization/adsense/units', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'toggle', id: u.id, enabled: !u.enabled }) });
                            loadConfig();
                          }}
                          className="font-bold text-gold-700 hover:underline"
                        >
                          {u.enabled ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch('/api/admin/monetization/adsense/units', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', id: u.id }) });
                            notify('Unit removed.');
                            loadConfig();
                          }}
                          className="text-rose-600 hover:underline inline-flex items-center"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {(!data?.units || data.units.length === 0) && (
                    <tr><td colSpan={6} className="px-4 py-6 text-center text-imperial-500">No manual AdSense units configured yet. Copy real Slot IDs from your approved Google AdSense account.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 3. EARNINGS & REVENUE ==================== */}
      {subTab === 'analytics' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((r) => (
                <button key={r} type="button" onClick={() => setRange(r)} className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize ${range === r ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300 text-imperial-700'}`}>
                  {r}
                </button>
              ))}
            </div>
            <button type="button" onClick={syncReports} disabled={syncing} className="btn-gold text-xs py-2 px-4 inline-flex items-center gap-1.5">
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing Google API…' : 'Sync Google AdSense API'}
            </button>
          </div>

          <div className="rounded-xl border border-gold-300 bg-gold-50/60 px-4 py-3 text-xs text-imperial-800">
            <b>Important Revenue Notice:</b> {analytics?.note || 'Estimated earnings come exclusively from the official Google AdSense Management API v2. Finalized earnings & actual payouts are credited by Google to your connected AdSense account.'}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Estimated (Range)', val: fmtMoney(analytics?.summary?.estimatedEarnings || 0, analytics?.currency) },
              { label: 'Finalized Payouts', val: fmtMoney(analytics?.summary?.lifetimeFinalizedEarnings, analytics?.currency) },
              { label: 'Daily Earnings', val: fmtMoney(analytics?.summary?.dailyEarnings || 0, analytics?.currency) },
              { label: 'Monthly Earnings', val: fmtMoney(analytics?.summary?.monthlyEarnings || 0, analytics?.currency) },
              { label: 'Lifetime Estimated', val: fmtMoney(analytics?.summary?.lifetimeEarnings || 0, analytics?.currency) },
              { label: 'Page Views', val: (analytics?.summary?.pageViews || 0).toLocaleString('en-IN') },
              { label: 'Ad Impressions', val: (analytics?.summary?.adImpressions || 0).toLocaleString('en-IN') },
              { label: 'Ad Clicks', val: (analytics?.summary?.adClicks || 0).toLocaleString('en-IN') },
              { label: 'Page RPM / Imp. RPM', val: `${fmtMoney(analytics?.summary?.pageRpm || 0, analytics?.currency)} / ${fmtMoney(analytics?.summary?.impressionRpm || 0, analytics?.currency)}` },
              { label: 'Click-Through Rate', val: `${(analytics?.summary?.ctr || 0).toFixed(2)}%` },
            ].map((k) => (
              <div key={k.label} className="card p-3.5">
                <div className="text-[10px] font-semibold uppercase text-imperial-500">{k.label}</div>
                <div className="font-serif text-2xl font-bold text-imperial-950 mt-1">{k.val}</div>
              </div>
            ))}
          </div>

          {analytics?.hasData ? (
            <div className="card">
              <h3 className="font-serif text-xl font-bold mb-4">Estimated Earnings Trend ({range})</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D5" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Area type="monotone" dataKey="estimatedEarnings" stroke="#C59B38" fill="#F2E2B6" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div className="card p-8 text-center space-y-2">
              <div className="font-serif text-xl font-bold text-imperial-950">No Live Google AdSense Report Data Yet</div>
              <p className="text-xs text-imperial-600 max-w-xl mx-auto">
                We never display fake earnings or arbitrary click-rate estimates. Once Google approves your website and you configure{' '}
                <code>GOOGLE_ADSENSE_CLIENT_ID</code>, <code>GOOGLE_ADSENSE_CLIENT_SECRET</code>, and <code>GOOGLE_ADSENSE_REFRESH_TOKEN</code> in <code>.env</code>, click <b>Sync Google AdSense API</b> to pull real daily metrics directly from Google.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. COMPLIANCE & DIAGNOSTICS ==================== */}
      {subTab === 'compliance' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="card space-y-3 text-xs">
            <h3 className="font-serif text-xl font-bold text-imperial-950">Google AdSense Policy Compliance Checklist</h3>
            {[
              { ok: data?.compliance?.hasValidPublisherId, label: 'Valid Publisher ID (pub-16 digits)' },
              { ok: data?.compliance?.hasValidAdClientId, label: 'Valid Ad Client ID (ca-pub-16 digits)' },
              { ok: data?.compliance?.hasVerificationTag, label: 'SSR Ownership Meta Tag (google-adsense-account)' },
              { ok: data?.compliance?.hasAdsTxt, label: 'Live /ads.txt Declaration Configured' },
              { ok: data?.compliance?.hasPrivacyPolicy, label: 'Published Privacy Policy Page (/privacy)' },
              { ok: data?.compliance?.consentBannerEnabled, label: 'Cookie & Ad Consent Banner Enabled' },
              { ok: data?.compliance?.childDirectedProtection, label: 'Child-Directed / Non-Personalized Safeguard Active' },
              { ok: data?.compliance?.prohibitedPagesProtected, label: 'Admin, Student, School, Exam, Login & Verify Pages Blocked' },
              { ok: data?.compliance?.reportingApiConfigured, label: 'Official Reporting API v2 OAuth Credentials (.env)' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2 rounded-lg border border-ivory-200 px-3 py-2">
                {item.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> : <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />}
                <span className="font-medium text-imperial-900">{item.label}</span>
              </div>
            ))}
          </div>

          <div className="card space-y-3 text-xs">
            <h3 className="font-serif text-xl font-bold text-imperial-950">Permanently Ad-Free (Prohibited) Routes</h3>
            <p className="text-imperial-600">To comply with Google AdSense policies and protect minor students during exams &amp; payments, ads are strictly blocked on:</p>
            <div className="flex flex-wrap gap-1.5">
              {(data?.prohibitedPrefixes || []).map((p: string) => <span key={p} className="badge-navy font-mono text-[10px]">{p}/*</span>)}
            </div>
            <div className="pt-3 border-t border-ivory-200 space-y-1.5">
              <div className="font-bold text-imperial-950">Setup Steps After Deployment</div>
              <ol className="list-decimal list-inside space-y-1 text-imperial-700">
                <li>Submit your live production domain at <a href="https://adsense.google.com/" target="_blank" rel="noreferrer" className="text-gold-700 font-semibold underline">adsense.google.com</a>.</li>
                <li>Enter your real <code>pub-</code> Publisher ID in <b>Google AdSense Setup</b> and save.</li>
                <li>Verify <code>/ads.txt</code> and the <code>google-adsense-account</code> meta tag on your live site.</li>
                <li>Keep status as <b>PENDING APPROVAL</b> until Google emails approval.</li>
                <li>Once approved, switch status to <b>APPROVED</b>, enable <b>Master Website Ads Switch</b>, and add optional OAuth keys in <code>.env</code> for revenue sync.</li>
              </ol>
              <Link href="/privacy" className="inline-flex items-center gap-1 text-gold-700 font-bold hover:underline pt-1">
                Review Public Privacy Policy <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
