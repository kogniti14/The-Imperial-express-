'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, RefreshCw, Save, ShieldAlert } from 'lucide-react';
import { ImpactStatsCounter, type PublicImpactMetric } from '@/components/ImpactStatsCounter';

const RULES_TEXT: Record<string, string> = {
  schools: 'Counts only APPROVED partner schools. Excludes Draft, Pending, Rejected, Disabled & Deleted records.',
  scholars: 'Counts unique active StudentProfile records. Excludes inactive, duplicate & deleted accounts.',
  certificates: 'Counts officially issued, non-revoked certificates only. Excludes revoked & duplicate records.',
};

export function AdminImpactStatsPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [metrics, setMetrics] = useState<any[]>([]);
  const [form, setForm] = useState<Record<string, any>>({});
  const [history, setHistory] = useState<any[]>([]);
  const [updatedAt, setUpdatedAt] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/admin/impact-stats', { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setMetrics(Array.isArray(d.metrics) ? d.metrics : []);
        setForm(d.config || {});
        setHistory(Array.isArray(d.history) ? d.history : []);
        setUpdatedAt(d.updatedAt || '');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function updateField(key: string, patch: Record<string, any>) {
    setForm((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || {}), ...patch },
    }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await fetch('/api/admin/impact-stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Could not save statistics settings.');
      } else {
        setMsg('Website statistics configuration updated and live immediately!');
        notify?.('Impact statistics updated!');
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  const previewMetrics: PublicImpactMetric[] = (['schools', 'scholars', 'certificates'] as const)
    .map((key) => {
      const cfg = form[key];
      const live = metrics.find((m) => m.key === key);
      if (!cfg || !cfg.enabled) return null;
      const actual = Number(live?.actual || 0);
      const displayValue =
        cfg.displayMode === 'TARGET'
          ? Number(cfg.targetValue || 0)
          : cfg.displayMode === 'LIVE_PLUS_BASELINE' && cfg.baselineApproved
          ? actual + Number(cfg.baseline || 0)
          : actual;
      return {
        key,
        label: cfg.label || key,
        displayValue,
        showPlus: cfg.showPlus !== false,
        isTarget: cfg.displayMode === 'TARGET',
        displayMode: cfg.displayMode || 'LIVE',
      };
    })
    .filter(Boolean) as PublicImpactMetric[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-gold-600" /> Website Statistics Management
          </h2>
          <p className="text-xs text-imperial-600">
            Keep <b>live database counts</b>, <b>verified historical baselines</b>, and <b>aspirational targets</b> clearly separated.
            {updatedAt && <> Last refreshed: {new Date(updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</>}
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Live Counts
        </button>
      </div>

      {/* Live Preview */}
      <div className="space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-imperial-500">Live Homepage Preview</div>
        <ImpactStatsCounter initialMetrics={previewMetrics} compact refreshFromApi={false} />
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> {err}</div>}

      <form onSubmit={save} className="space-y-4">
        <div className="grid lg:grid-cols-3 gap-4">
          {(['schools', 'scholars', 'certificates'] as const).map((key) => {
            const cfg = form[key] || {};
            const live = metrics.find((m) => m.key === key);
            return (
              <div key={key} className="card space-y-3 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <div>
                    <div className="font-bold text-sm text-imperial-950">{cfg.label || key}</div>
                    <div className="text-[10px] text-emerald-700 font-bold">Live DB Count: {live?.actual ?? 0}</div>
                  </div>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input type="checkbox" checked={cfg.enabled !== false} onChange={(e) => updateField(key, { enabled: e.target.checked })} /> Show
                  </label>
                </div>

                <p className="text-[10px] text-imperial-500">{RULES_TEXT[key]}</p>

                <div>
                  <label className="label">Display Label</label>
                  <input className="input py-1.5 text-xs" value={cfg.label || ''} onChange={(e) => updateField(key, { label: e.target.value })} />
                </div>

                <div>
                  <label className="label">Display Mode</label>
                  <select className="input py-1.5 text-xs" value={cfg.displayMode || 'LIVE'} onChange={(e) => updateField(key, { displayMode: e.target.value })}>
                    <option value="LIVE">Live DB Count Only (Recommended)</option>
                    <option value="LIVE_PLUS_BASELINE">Live DB + Approved Historical Baseline</option>
                    <option value="TARGET">Clearly Labelled Target</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={cfg.showPlus !== false} onChange={(e) => updateField(key, { showPlus: e.target.checked })} /> Display plus (+) sign
                </label>

                {cfg.displayMode === 'TARGET' && (
                  <div>
                    <label className="label">Target Value (shown with &ldquo;Target&rdquo; badge)</label>
                    <input type="number" min={0} className="input py-1.5 text-xs" value={cfg.targetValue ?? 0} onChange={(e) => updateField(key, { targetValue: Number(e.target.value) })} />
                  </div>
                )}

                {cfg.displayMode === 'LIVE_PLUS_BASELINE' && (
                  <div className="space-y-2 rounded-lg bg-amber-50/60 border border-amber-200 p-2.5">
                    <div>
                      <label className="label">Verified Historical Baseline</label>
                      <input type="number" min={0} className="input py-1.5 text-xs" value={cfg.baseline ?? 0} onChange={(e) => updateField(key, { baseline: Number(e.target.value) })} />
                    </div>
                    <div>
                      <label className="label">Documented Source / Reason *</label>
                      <input className="input py-1.5 text-xs" placeholder="e.g. Offline records audit 2024–26" value={cfg.baselineSource || ''} onChange={(e) => updateField(key, { baselineSource: e.target.value })} />
                    </div>
                    <label className="flex items-start gap-2 text-[11px] font-semibold text-amber-900">
                      <input type="checkbox" className="mt-0.5" checked={Boolean(cfg.baselineApproved)} onChange={(e) => updateField(key, { baselineApproved: e.target.checked })} />
                      <span>I verify this baseline reflects genuine documented records.</span>
                    </label>
                    {cfg.baselineApprovedBy && (
                      <div className="text-[10px] text-imperial-600">Approved by {cfg.baselineApprovedBy}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button type="submit" disabled={saving} className="btn-gold px-6 py-2.5 font-bold text-sm">
          <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Statistics Settings'}
        </button>
      </form>

      {history.length > 0 && (
        <div className="card space-y-2 text-xs">
          <h3 className="font-serif text-lg font-bold text-imperial-950">Recent Configuration History</h3>
          <div className="divide-y divide-ivory-200 max-h-56 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="py-2 flex justify-between gap-2">
                <div><b>{h.user?.name || h.user?.email || 'Super Admin'}</b> updated Impact Statistics</div>
                <div className="text-[10px] text-imperial-400">{new Date(h.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
