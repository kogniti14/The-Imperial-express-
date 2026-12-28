'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, CheckCircle2, Search, RefreshCw, AlertTriangle } from 'lucide-react';

export function AdminPolicyAcceptancesPanel() {
  const [data, setData] = useState<any>(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (typeFilter) qs.set('type', typeFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await fetch(`/api/admin/policy-acceptances?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (res.ok) setData(json);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary || {};
  const records: any[] = data?.records || [];
  const currentVersion = data?.currentVersion || '2027.1';

  return (
    <div className="space-y-5 text-xs">
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <ShieldCheck className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">
                Immutable Legal Audit Trail · Active Version v{currentVersion}
              </div>
              <h2 className="font-serif text-2xl font-bold">Policy Acceptance Records</h2>
              <p className="text-xs text-ivory-300">
                Verified acceptance of Terms, Privacy, Refund &amp; Cancellation, and Data Protection policies across registrations.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={load}
            className="btn-outline py-1.5 px-3 text-xs bg-white/10 text-white border-white/20"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Total Acceptances', val: s.total ?? 0 },
          { label: 'Student Acceptances', val: s.students ?? 0 },
          { label: 'School Acceptances', val: s.schools ?? 0 },
          { label: 'Outdated Policy Version', val: s.outdated ?? 0 },
        ].map((k) => (
          <div key={k.label} className="card p-3.5">
            <div className="text-[10px] font-semibold uppercase text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="card flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-2.5" />
          <input
            type="text"
            className="input pl-9 py-2 text-xs"
            placeholder="Search by Student UID, School Code, email, or IP…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="input w-44 py-2 text-xs" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">All Types</option>
          <option value="STUDENT">Student</option>
          <option value="SCHOOL">School</option>
          <option value="OTHER">Other</option>
        </select>
      </div>

      <div className="card p-0 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-[10px] uppercase">
            <tr>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Student ID / School Code</th>
              <th className="px-4 py-3">Applicant Email</th>
              <th className="px-4 py-3">Policy Version</th>
              <th className="px-4 py-3">Guardian / Promo</th>
              <th className="px-4 py-3">IP Address</th>
              <th className="px-4 py-3">Accepted At</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-imperial-500">Loading policy acceptance audit records…</td></tr>
            ) : records.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-imperial-500">No policy acceptance records logged yet. New Student &amp; School registrations will appear here automatically.</td></tr>
            ) : (
              records.map((r) => {
                const isCurrent = r.policyVersion === currentVersion;
                return (
                  <tr key={r.id} className="hover:bg-gold-50/40">
                    <td className="px-4 py-3">
                      <span className="badge-emerald inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> {r.accepted ? 'ACCEPTED' : 'NO'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold text-imperial-900">{r.registrationType}</td>
                    <td className="px-4 py-3 font-mono font-semibold text-imperial-950">
                      {r.studentUid || r.schoolCode || r.studentId || r.schoolId || '—'}
                    </td>
                    <td className="px-4 py-3 text-imperial-700">{r.applicantEmail || '—'}</td>
                    <td className="px-4 py-3">
                      {isCurrent ? (
                        <span className="badge-navy font-mono">v{r.policyVersion}</span>
                      ) : (
                        <span className="badge-amber inline-flex items-center gap-1 font-mono">
                          <AlertTriangle className="h-3 w-3" /> v{r.policyVersion} (Old)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[10px]">
                      {r.registrationType === 'STUDENT' ? (
                        <div className="space-y-0.5">
                          <div className={r.guardianConsent ? 'text-emerald-700 font-semibold' : 'text-imperial-400'}>
                            Guardian: {r.guardianConsent ? `Yes (${r.guardianRelationship || 'Guardian'})` : '—'}
                          </div>
                          <div className="text-imperial-500">
                            Promo: {r.promotionalPermission ? 'Opted In' : 'No'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-imperial-400">N/A (School)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-imperial-500">{r.ipAddress || '—'}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-imperial-600">
                      {new Date(r.acceptedAt).toLocaleString('en-IN')}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
