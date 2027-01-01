'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BulkActionToolbar,
  SelectAllCheckbox,
  exportRowsToCsv,
  useRowSelection,
} from '@/components/ui/UniversalBulkSelection';
import { AdminSchoolVerification } from '@/components/admin/AdminSchoolVerification';

const FILTERS = [
  ['ALL', 'All Active'],
  ['DEMO', 'Demo Records'],
  ['ACTUAL', 'Actual Registrations'],
  ['PENDING', 'Pending Verification'],
  ['VERIFIED', 'Verified Schools'],
  ['APPROVED', 'Approved Partners'],
  ['REJECTED', 'Rejected Records'],
  ['ARCHIVED', 'Archived'],
] as const;

type PanelView = 'ONBOARDING' | 'REAL_APPROVED' | 'REAL_PENDING' | 'REAL_REJECTED' | 'ISSUED_IDS';

export function AdminSchoolOnboardingPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<PanelView>('ONBOARDING');
  const [filter, setFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState<any>({});
  const [realSchools, setRealSchools] = useState<any[]>([]);
  const [records, setRecords] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 50, total: 0, totalPages: 1 });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  // Unified Issued IDs view state
  const [issuedIds, setIssuedIds] = useState<any[]>([]);
  const [issuedCounts, setIssuedCounts] = useState({ all: 0, SCHOOL: 0, STUDENT: 0, ONBOARDING: 0 });
  const [issuedType, setIssuedType] = useState<'ALL' | 'SCHOOL' | 'STUDENT' | 'ONBOARDING'>('ALL');
  const [issuedSort, setIssuedSort] = useState<'NEWEST' | 'OLDEST' | 'ID_ASC' | 'ID_DESC'>('NEWEST');
  const [issuedPage, setIssuedPage] = useState(1);
  const [issuedPagination, setIssuedPagination] = useState({ page: 1, pageSize: 50, total: 0, totalPages: 1 });
  const [issuedSearch, setIssuedSearch] = useState('');
  const [issuedLoading, setIssuedLoading] = useState(false);

  // Real schools drilldown search + verification modal
  const [realSearch, setRealSearch] = useState('');
  const [inspectSchoolId, setInspectSchoolId] = useState<string | null>(null);

  const sel = useRowSelection(records.map((r) => r.id), pagination.total);
  const issuedSel = useRowSelection(issuedIds.map((r) => r.key), issuedPagination.total);

  const filteredRealSchools = useMemo(() => {
    const base = realSchools.filter((s) => {
      if (view === 'REAL_APPROVED') return s.status === 'APPROVED';
      if (view === 'REAL_PENDING') return ['PENDING', 'UNDER_REVIEW', 'ADDITIONAL_DOCS_REQUIRED'].includes(s.status);
      if (view === 'REAL_REJECTED') return s.status === 'REJECTED';
      return true;
    });
    const needle = realSearch.trim().toLowerCase();
    if (!needle) return base;
    return base.filter((s) =>
      [s.schoolName, s.schoolCode, s.udiseCode, s.city, s.district, s.state, s.principalName, s.schoolEmail]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle))
    );
  }, [realSchools, view, realSearch]);

  const realSel = useRowSelection(filteredRealSchools.map((s) => s.id), filteredRealSchools.length);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ filter, page: String(page), pageSize: '50' });
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/admin/school-onboarding?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setRealSchools(Array.isArray(d.realSchools) ? d.realSchools : []);
        setRecords(Array.isArray(d.records) ? d.records : []);
        if (d.pagination) setPagination(d.pagination);
      } else {
        setErr(d.error || 'Could not load onboarding records.');
      }
    } finally {
      setLoading(false);
    }
  }, [filter, page, q]);

  const loadIssuedIds = useCallback(async () => {
    setIssuedLoading(true);
    try {
      const sp = new URLSearchParams({
        mode: 'issued_ids',
        idType: issuedType,
        sort: issuedSort,
        page: String(issuedPage),
        pageSize: '50',
      });
      if (issuedSearch.trim()) sp.set('q', issuedSearch.trim());
      const r = await fetch(`/api/admin/school-onboarding?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setIssuedIds(Array.isArray(d.issuedIds) ? d.issuedIds : []);
        if (d.counts) setIssuedCounts(d.counts);
        if (d.pagination) setIssuedPagination(d.pagination);
      } else {
        setErr(d.error || 'Could not load issued unique IDs.');
      }
    } finally {
      setIssuedLoading(false);
    }
  }, [issuedType, issuedSort, issuedPage, issuedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (view === 'ISSUED_IDS') {
      loadIssuedIds();
    }
  }, [view, loadIssuedIds]);

  function openKpiCard(cardKey: string) {
    setErr(null);
    setMsg(null);
    sel.clearSelection();
    realSel.clearSelection();
    issuedSel.clearSelection();
    if (cardKey === 'actualPartnerSchools') {
      setView('REAL_APPROVED');
      setRealSearch('');
    } else if (cardKey === 'demoRecords') {
      setView('ONBOARDING');
      setFilter('DEMO');
      setPage(1);
    } else if (cardKey === 'totalUniqueIdsIssued') {
      setView('ISSUED_IDS');
      setIssuedPage(1);
    } else if (cardKey === 'actualPendingSchools') {
      setView('REAL_PENDING');
      setRealSearch('');
    } else if (cardKey === 'actualRejectedSchools') {
      setView('REAL_REJECTED');
      setRealSearch('');
    } else if (cardKey === 'archivedRecords') {
      setView('ONBOARDING');
      setFilter('ARCHIVED');
      setPage(1);
    }
  }

  async function runBulkOp(actionId: string) {
    if (actionId === 'EXPORT') {
      const targetRows = sel.selectAllMatching ? records : records.filter((r) => sel.isSelected(r.id));
      exportRowsToCsv(
        'Selected-School-Onboarding-Records.csv',
        ['School ID', 'School Name', 'Type', 'Registration Status', 'Verification Status', 'Partner Status', 'Dashboard Access', 'Source'],
        targetRows.map((r) => [r.schoolId, r.schoolName, r.recordType, r.registrationStatus, r.verificationStatus, r.partnerStatus, r.dashboardAccess, r.recordSource])
      );
      setMsg(`Exported ${targetRows.length} selected record(s) to CSV.`);
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/school-onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_action',
          bulkOp: actionId,
          ids: sel.selectedIds,
          selectAllMatching: sel.selectAllMatching,
          filter,
          q,
        }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Bulk action failed.');
      else {
        setMsg(d.message || `Applied ${actionId} to ${d.succeeded} record(s).`);
        sel.clearSelection();
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function generate500() {
    if (!window.confirm('Generate unique DEMO / SAMPLE School Onboarding Records up to 500? These records contain NO real UDISE codes or contact details and will NEVER increase Actual Partner Schools counts.')) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/school-onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_demo_batch', targetCount: 500 }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Generation failed.');
      else {
        setMsg(d.message || `Created ${d.createdCount} unique DEMO records.`);
        notify?.(d.message || 'Demo batch generated!');
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function createOne(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/admin/school-onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_one', schoolName: newName.trim() }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Failed to create record.');
      else {
        setMsg(`Created DEMO record with auto-generated ID: ${d.record.schoolId}`);
        setNewName('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function exportXlsx() {
    const r = await fetch('/api/admin/school-onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'export_xlsx' }),
    });
    if (!r.ok) return;
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'School-Onboarding-Records-2027.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function editRecord(rec: any) {
    const updatedName = window.prompt(`Update label for ${rec.schoolId}:`, rec.schoolName);
    if (updatedName === null || !updatedName.trim()) return;
    const r = await fetch('/api/admin/school-onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', id: rec.id, schoolName: updatedName.trim() }),
    });
    if (r.ok) {
      setMsg(`Updated ${rec.schoolId}.`);
      await load();
    }
  }

  async function toggleActiveStatus(rec: any) {
    const isActive =
      rec.registrationStatus === 'REGISTERED' &&
      rec.verificationStatus === 'VERIFIED' &&
      rec.partnerStatus === 'APPROVED_PARTNER' &&
      rec.dashboardAccess === 'ACTIVE';
    const r = await fetch('/api/admin/school-onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update',
        id: rec.id,
        registrationStatus: isActive ? 'NOT_REGISTERED' : 'REGISTERED',
        verificationStatus: isActive ? 'NOT_VERIFIED' : 'VERIFIED',
        partnerStatus: isActive ? 'NOT_A_PARTNER' : 'APPROVED_PARTNER',
        dashboardAccess: isActive ? 'NOT_ACTIVATED' : 'ACTIVE',
      }),
    });
    if (r.ok) {
      setMsg(`${rec.schoolId} ${isActive ? 'deactivated' : 'activated'} — recordType remains DEMO.`);
      await load();
    }
  }

  async function toggleArchive(rec: any) {
    const r = await fetch('/api/admin/school-onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', id: rec.id, archived: !rec.archived }),
    });
    if (r.ok) {
      setMsg(`${rec.schoolId} ${rec.archived ? 'restored' : 'archived'}.`);
      await load();
    }
  }

  async function deleteRecord(rec: any) {
    if (!window.confirm(`Delete DEMO record ${rec.schoolId}? Note: This ID will NEVER be reused by future records.`)) return;
    const r = await fetch('/api/admin/school-onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', id: rec.id }),
    });
    if (r.ok) {
      setMsg(`Deleted DEMO record ${rec.schoolId} (ID retired permanently).`);
      await load();
    }
  }

  const kpiCards = [
    {
      key: 'actualPartnerSchools',
      label: 'Actual Partner Schools',
      val: summary.actualPartnerSchools ?? 0,
      cls: 'text-emerald-700',
      sub: 'Real Approved Only • Click to view',
      active: view === 'REAL_APPROVED',
    },
    {
      key: 'demoRecords',
      label: 'Demo / Sample Records',
      val: summary.demoRecords ?? 0,
      cls: 'text-slate-700',
      sub: 'Not Real Partners • Click to view',
      active: view === 'ONBOARDING' && filter === 'DEMO',
    },
    {
      key: 'totalUniqueIdsIssued',
      label: 'Unique IDs Issued',
      val: summary.totalUniqueIdsIssued ?? 0,
      cls: 'text-gold-700',
      sub: `Seq #${summary.onboardingSeqCounter ?? 0} • All IDs ledger`,
      active: view === 'ISSUED_IDS',
    },
    {
      key: 'actualPendingSchools',
      label: 'Pending Verification',
      val: summary.actualPendingSchools ?? 0,
      cls: 'text-amber-700',
      sub: 'Real Schools • Click to review',
      active: view === 'REAL_PENDING',
    },
    {
      key: 'actualRejectedSchools',
      label: 'Rejected Real Schools',
      val: summary.actualRejectedSchools ?? 0,
      cls: 'text-rose-700',
      sub: 'Real Schools • Click to inspect',
      active: view === 'REAL_REJECTED',
    },
    {
      key: 'archivedRecords',
      label: 'Archived Demo',
      val: summary.archivedRecords ?? 0,
      cls: 'text-imperial-500',
      sub: 'Inactive • Restore/Delete',
      active: view === 'ONBOARDING' && filter === 'ARCHIVED',
    },
  ];

  const realHeading =
    view === 'REAL_APPROVED'
      ? 'Actual Partner Schools (Real Approved)'
      : view === 'REAL_PENDING'
      ? 'Real Schools Pending Verification'
      : 'Rejected Real Schools';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <Building2 className="h-6 w-6 text-gold-600" /> School Onboarding Database (500+ Unique IDs)
          </h2>
          <p className="text-xs text-imperial-600">
            Click any statistic card below to open the exact records behind that count. Format: <b className="font-mono">IE-SCH-2027-000001</b> (vault-backed, monotonic &amp; DB-UNIQUE).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={generate500} className="btn-gold text-xs font-bold">
            <Sparkles className="h-4 w-4" /> Generate 500 Demo Records
          </button>
          <button type="button" onClick={exportXlsx} className="btn-outline text-xs">
            <Download className="h-4 w-4" /> Export (.xlsx)
          </button>
        </div>
      </div>

      {/* CLICKABLE STRICT SEPARATION KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
        {kpiCards.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => openKpiCard(c.key)}
            className={`card p-3 cursor-pointer transition hover:border-gold-400 hover:shadow-md hover:-translate-y-0.5 text-center group ${
              c.active ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-imperial-500 group-hover:text-imperial-900">{c.label}</div>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${c.cls}`}>{c.val}</div>
            <div className="text-[9px] text-imperial-400 group-hover:text-gold-700 font-medium">{c.sub}</div>
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* ========== VIEW A: REAL SCHOOLS DRILLDOWN (Approved / Pending / Rejected) ========== */}
      {(view === 'REAL_APPROVED' || view === 'REAL_PENDING' || view === 'REAL_REJECTED') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => { setView('ONBOARDING'); setFilter('ALL'); setPage(1); }}
                className="btn-outline py-1.5 px-3 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to All Onboarding
              </button>
              <div>
                <h3 className="font-serif text-lg font-bold text-imperial-950">{realHeading}</h3>
                <p className="text-[11px] text-imperial-500">{filteredRealSchools.length} real school record(s)</p>
              </div>
            </div>
            <div className="flex gap-2 items-center">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-2.5" />
                <input
                  className="input pl-8 py-1.5 text-xs w-60"
                  placeholder="Search name, code, UDISE, city…"
                  value={realSearch}
                  onChange={(e) => setRealSearch(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const rows = realSel.effectiveCount > 0 ? filteredRealSchools.filter((s) => realSel.isSelected(s.id)) : filteredRealSchools;
                  exportRowsToCsv(
                    `${view}.csv`,
                    ['School Code', 'School Name', 'UDISE', 'Board', 'City', 'District', 'State', 'Principal', 'Email', 'Contact', 'Status', 'Logo Status', 'Documents', 'Registered Date'],
                    rows.map((s) => [s.schoolCode, s.schoolName, s.udiseCode || '', s.schoolBoard || '', s.city || '', s.district || '', s.state || '', s.principalName || '', s.schoolEmail || '', s.schoolContactNumber || '', s.status, s.logoStatus, s._count?.documents ?? 0, new Date(s.createdAt).toISOString().slice(0, 10)])
                  );
                }}
                className="btn-outline py-1.5 px-3 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button type="button" onClick={load} className="btn-outline py-1.5 px-2.5 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="p-3 w-10">
                    <SelectAllCheckbox
                      checked={realSel.isAllOnPageSelected}
                      indeterminate={realSel.isIndeterminate}
                      onChange={realSel.toggleAllOnPage}
                    />
                  </th>
                  <th className="p-3">School Code / ID</th>
                  <th className="p-3">School Name &amp; Board</th>
                  <th className="p-3">UDISE / Location</th>
                  <th className="p-3">Contact</th>
                  <th className="p-3">Status &amp; Docs</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {filteredRealSchools.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-imperial-500">
                      No real schools found in this category{realSearch ? ' matching your search' : ''}.
                    </td>
                  </tr>
                )}
                {filteredRealSchools.map((s) => (
                  <tr key={s.id} className={`hover:bg-ivory-100/50 ${realSel.isSelected(s.id) ? 'bg-gold-50/60' : ''}`}>
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={realSel.isSelected(s.id)}
                        onChange={() => realSel.toggleOne(s.id)}
                        className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
                      />
                    </td>
                    <td className="p-3 font-mono font-bold text-gold-700 whitespace-nowrap">
                      <div>{s.schoolCode}</div>
                      <div className="text-[9px] text-imperial-400 font-normal">Reg: {new Date(s.createdAt).toLocaleDateString('en-IN')}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-imperial-950">{s.schoolName}</div>
                      <div className="text-[10px] text-imperial-500">{s.schoolBoard || 'Board N/A'} • {s._count?.students ?? 0} students</div>
                      {s.remarks && view === 'REAL_REJECTED' && (
                        <div className="text-[10px] text-rose-700 mt-0.5 font-medium">Reason: {s.remarks}</div>
                      )}
                    </td>
                    <td className="p-3 text-[10px]">
                      <div className="font-mono">{s.udiseCode || 'UDISE Not Provided'}</div>
                      <div className="text-imperial-500">{[s.city, s.district, s.state].filter(Boolean).join(', ') || '—'}</div>
                    </td>
                    <td className="p-3 text-[10px]">
                      <div className="font-medium text-imperial-900">{s.principalName || s.coordinatorName || '—'}</div>
                      <div className="text-imperial-500">{s.schoolEmail}</div>
                      <div className="text-imperial-500">{s.schoolContactNumber}</div>
                    </td>
                    <td className="p-3 text-[10px] whitespace-nowrap space-y-1">
                      <span className={s.status === 'APPROVED' ? 'badge-emerald' : s.status === 'REJECTED' ? 'badge-rose' : 'badge-amber'}>
                        {s.status.replace(/_/g, ' ')}
                      </span>
                      <div className="text-imperial-500">{s._count?.documents ?? 0} doc(s) • {s._count?.photos ?? 0} photo(s)</div>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectSchoolId(s.id)}
                        className="btn-primary py-1.5 px-3 text-[11px]"
                      >
                        <Eye className="h-3.5 w-3.5" /> {view === 'REAL_PENDING' ? 'Review & Verify' : 'View Details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========== VIEW B: UNIFIED ALL UNIQUE IDs ISSUED LEDGER ========== */}
      {view === 'ISSUED_IDS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => { setView('ONBOARDING'); setFilter('ALL'); setPage(1); }}
                className="btn-outline py-1.5 px-3 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to All Onboarding
              </button>
              <div>
                <h3 className="font-serif text-lg font-bold text-imperial-950">All Issued Unique IDs Ledger</h3>
                <p className="text-[11px] text-imperial-500">
                  Total: <b>{issuedCounts.all}</b> (Schools: {issuedCounts.SCHOOL} • Students: {issuedCounts.STUDENT} • Onboarding: {issuedCounts.ONBOARDING})
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <select
                className="input py-1.5 text-xs w-40"
                value={issuedType}
                onChange={(e) => { setIssuedType(e.target.value as any); setIssuedPage(1); issuedSel.clearSelection(); }}
              >
                <option value="ALL">All ID Types ({issuedCounts.all})</option>
                <option value="SCHOOL">School IDs ({issuedCounts.SCHOOL})</option>
                <option value="STUDENT">Student IDs ({issuedCounts.STUDENT})</option>
                <option value="ONBOARDING">Onboarding IDs ({issuedCounts.ONBOARDING})</option>
              </select>
              <select
                className="input py-1.5 text-xs w-36"
                value={issuedSort}
                onChange={(e) => { setIssuedSort(e.target.value as any); setIssuedPage(1); }}
              >
                <option value="NEWEST">Newest First</option>
                <option value="OLDEST">Oldest First</option>
                <option value="ID_ASC">ID A → Z</option>
                <option value="ID_DESC">ID Z → A</option>
              </select>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-2.5" />
                <input
                  className="input pl-8 py-1.5 text-xs w-52"
                  placeholder="Search ID or name…"
                  value={issuedSearch}
                  onChange={(e) => { setIssuedSearch(e.target.value); setIssuedPage(1); }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const rows = issuedSel.effectiveCount > 0 ? issuedIds.filter((r) => issuedSel.isSelected(r.key)) : issuedIds;
                  exportRowsToCsv(
                    'Issued-Unique-IDs-Page.csv',
                    ['Unique ID', 'ID Type', 'Associated Record', 'Detail', 'Status', 'Issue Date'],
                    rows.map((r) => [r.uniqueId, r.idType, r.entityName, r.detail, r.status, new Date(r.issuedAt).toISOString().slice(0, 10)])
                  );
                }}
                className="btn-outline py-1.5 px-3 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button type="button" onClick={loadIssuedIds} className="btn-outline py-1.5 px-2.5 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${issuedLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="p-3 w-10">
                    <SelectAllCheckbox
                      checked={issuedSel.isAllOnPageSelected}
                      indeterminate={issuedSel.isIndeterminate}
                      onChange={issuedSel.toggleAllOnPage}
                    />
                  </th>
                  <th className="p-3">Unique ID</th>
                  <th className="p-3">ID Type</th>
                  <th className="p-3">Associated Record</th>
                  <th className="p-3">Details</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Issue Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {!issuedLoading && issuedIds.length === 0 && (
                  <tr><td colSpan={7} className="p-8 text-center text-imperial-500">No issued IDs match your filter.</td></tr>
                )}
                {issuedIds.map((r) => (
                  <tr key={r.key} className={`hover:bg-ivory-100/50 ${issuedSel.isSelected(r.key) ? 'bg-gold-50/60' : ''}`}>
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={issuedSel.isSelected(r.key)}
                        onChange={() => issuedSel.toggleOne(r.key)}
                        className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
                      />
                    </td>
                    <td className="p-3 font-mono font-bold text-gold-700 whitespace-nowrap">{r.uniqueId}</td>
                    <td className="p-3">
                      <span className={r.idType === 'SCHOOL' ? 'badge-emerald' : r.idType === 'STUDENT' ? 'badge-navy' : 'px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold'}>
                        {r.idType}
                      </span>
                    </td>
                    <td className="p-3 font-semibold text-imperial-950">{r.entityName}</td>
                    <td className="p-3 text-imperial-600 text-[11px]">{r.detail}</td>
                    <td className="p-3 text-[10px] font-bold">{String(r.status).replace(/_/g, ' ')}</td>
                    <td className="p-3 text-[10px] text-imperial-500 whitespace-nowrap">{new Date(r.issuedAt).toLocaleDateString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {issuedPagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-imperial-600">
              <span>Showing page {issuedPagination.page} of {issuedPagination.totalPages} ({issuedPagination.total} issued IDs)</span>
              <div className="flex gap-2">
                <button type="button" disabled={issuedPage <= 1} onClick={() => setIssuedPage((p) => p - 1)} className="btn-outline py-1 px-3 text-xs disabled:opacity-40">Previous</button>
                <button type="button" disabled={issuedPage >= issuedPagination.totalPages} onClick={() => setIssuedPage((p) => p + 1)} className="btn-outline py-1 px-3 text-xs disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========== VIEW C: ONBOARDING RECORDS TABLE (Default / Demo / Archived) ========== */}
      {view === 'ONBOARDING' && (
        <>
          <form onSubmit={createOne} className="card p-3.5 flex flex-wrap gap-2 items-center">
            <input
              className="input py-2 text-xs flex-1 min-w-[220px]"
              placeholder="Add single DEMO onboarding placeholder label (School ID auto-generated)…"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button type="submit" disabled={busy || !newName.trim()} className="btn-primary py-2 px-4 text-xs">
              <Plus className="h-3.5 w-3.5" /> Add Demo Record
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setFilter(k); setPage(1); sel.clearSelection(); }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border ${filter === k ? 'bg-imperial-950 text-gold-300 border-imperial-950' : 'bg-white text-imperial-700 border-ivory-300 hover:border-gold-400'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex gap-2 items-center">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-2.5" />
                <input className="input pl-8 py-1.5 text-xs w-56" placeholder="Search School ID or name…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); sel.clearSelection(); }} />
              </div>
              <button type="button" onClick={load} className="btn-outline py-1.5 px-2.5 text-xs">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <BulkActionToolbar
            selectedCount={sel.effectiveCount}
            pageCount={records.length}
            totalMatching={pagination.total}
            selectAllMatching={sel.selectAllMatching}
            onSelectAllMatching={sel.enableSelectAllMatching}
            onClear={sel.clearSelection}
            busy={busy}
            onAction={runBulkOp}
            actions={[
              { id: 'EXPORT', label: 'Export Selected', variant: 'default' },
              { id: 'ACTIVATE', label: 'Activate Selected', variant: 'success' },
              { id: 'DEACTIVATE', label: 'Deactivate Selected', variant: 'warning' },
              ...(filter === 'ARCHIVED'
                ? [{ id: 'RESTORE', label: 'Restore Selected', variant: 'success' as const }]
                : [{ id: 'ARCHIVE', label: 'Archive Selected', variant: 'warning' as const }]),
              {
                id: 'DELETE',
                label: 'Delete Selected',
                variant: 'danger',
                requireConfirm: true,
                confirmTitle: 'Delete Selected DEMO Records',
                confirmWarning: 'Actual registered schools are strictly protected. Deleted DEMO School IDs are retired permanently and will NEVER be reused.',
              },
            ]}
          />

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="p-3 w-10">
                    <SelectAllCheckbox
                      checked={sel.isAllOnPageSelected}
                      indeterminate={sel.isIndeterminate}
                      onChange={sel.toggleAllOnPage}
                    />
                  </th>
                  <th className="p-3">Unique School ID</th>
                  <th className="p-3">School Name</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Registration / Verification</th>
                  <th className="p-3">Partner / Access</th>
                  <th className="p-3">Source</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {!loading && records.length === 0 && (
                  <tr><td colSpan={8} className="p-8 text-center text-imperial-500">No onboarding records found in this category.</td></tr>
                )}
                {records.map((rec) => (
                  <tr key={rec.id} className={`hover:bg-ivory-100/50 ${sel.isSelected(rec.id) ? 'bg-gold-50/60' : ''}`}>
                    <td className="p-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${rec.schoolId}`}
                        checked={sel.isSelected(rec.id)}
                        onChange={() => sel.toggleOne(rec.id)}
                        className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
                      />
                    </td>
                    <td className="p-3 font-mono font-bold text-gold-700 whitespace-nowrap">{rec.schoolId}</td>
                    <td className="p-3">
                      <div className="font-semibold text-imperial-950">{rec.schoolName}</div>
                      <div className="text-[10px] text-imperial-400">Created {new Date(rec.createdAt).toLocaleDateString('en-IN')}</div>
                    </td>
                    <td className="p-3">
                      <span className={rec.recordType === 'DEMO' ? 'px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold' : 'badge-emerald text-[10px]'}>
                        {rec.recordType === 'DEMO' ? 'DEMO / SAMPLE' : 'ACTUAL'}
                      </span>
                    </td>
                    <td className="p-3 text-[10px] space-y-0.5 whitespace-nowrap">
                      <div className={rec.registrationStatus === 'REGISTERED' ? 'font-bold text-emerald-700' : 'text-imperial-700'}>
                        {rec.registrationStatus.replace(/_/g, ' ')}
                      </div>
                      <div className={rec.verificationStatus === 'VERIFIED' ? 'font-semibold text-emerald-600' : 'text-imperial-500'}>
                        {rec.verificationStatus.replace(/_/g, ' ')}
                      </div>
                    </td>
                    <td className="p-3 text-[10px] space-y-0.5 whitespace-nowrap">
                      <div className={rec.partnerStatus === 'APPROVED_PARTNER' ? 'font-bold text-emerald-700' : 'text-imperial-700'}>
                        {rec.partnerStatus.replace(/_/g, ' ')}
                      </div>
                      <div className={rec.dashboardAccess === 'ACTIVE' ? 'font-semibold text-emerald-600' : 'text-imperial-500'}>
                        {rec.dashboardAccess.replace(/_/g, ' ')}
                      </div>
                    </td>
                    <td className="p-3 font-mono text-[10px] text-imperial-500">{rec.recordSource}</td>
                    <td className="p-3 text-right whitespace-nowrap space-x-2">
                      {rec.recordType === 'DEMO' && (
                        <>
                          <button
                            type="button"
                            title={rec.dashboardAccess === 'ACTIVE' ? 'Deactivate Demo Status' : 'Activate Demo Status'}
                            onClick={() => toggleActiveStatus(rec)}
                            className={rec.dashboardAccess === 'ACTIVE' ? 'text-emerald-700 hover:text-emerald-900' : 'text-slate-500 hover:text-emerald-700'}
                          >
                            <Power className="h-3.5 w-3.5 inline" />
                          </button>
                          <button type="button" title="Edit" onClick={() => editRecord(rec)} className="text-sky-700 hover:text-sky-900"><Edit3 className="h-3.5 w-3.5 inline" /></button>
                          <button type="button" title={rec.archived ? 'Restore' : 'Archive'} onClick={() => toggleArchive(rec)} className="text-amber-700 hover:text-amber-900"><Archive className="h-3.5 w-3.5 inline" /></button>
                          <button type="button" title="Delete (ID permanently retired)" onClick={() => deleteRecord(rec)} className="text-rose-600 hover:text-rose-800"><Trash2 className="h-3.5 w-3.5 inline" /></button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-imperial-600">
              <span>Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} records)</span>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-outline py-1 px-3 text-xs disabled:opacity-40">Previous</button>
                <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="btn-outline py-1 px-3 text-xs disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </>
      )}

      {/* REAL SCHOOL VERIFICATION & DETAILS MODAL */}
      {inspectSchoolId && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-ivory-200 pb-3">
              <h3 className="font-serif text-xl font-bold text-imperial-950">Real School Verification &amp; Details</h3>
              <button
                type="button"
                onClick={() => setInspectSchoolId(null)}
                className="p-1.5 rounded-lg hover:bg-ivory-200 text-imperial-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <AdminSchoolVerification
              schoolId={inspectSchoolId}
              notify={(m) => { setMsg(m); notify?.(m); }}
              onStatusChanged={() => { load(); }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
