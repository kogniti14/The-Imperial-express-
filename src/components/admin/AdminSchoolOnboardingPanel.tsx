'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BulkActionToolbar,
  SelectAllCheckbox,
  exportRowsToCsv,
  useRowSelection,
} from '@/components/ui/UniversalBulkSelection';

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

export function AdminSchoolOnboardingPanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState<any>({});
  const [records, setRecords] = useState<any[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 50, total: 0, totalPages: 1 });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const sel = useRowSelection(records.map((r) => r.id), pagination.total);

  async function runBulkOp(actionId: string) {
    if (actionId === 'EXPORT') {
      const targetRows = sel.selectAllMatching ? records : records.filter((r) => sel.isSelected(r.id));
      exportRowsToCsv(
        'Selected-School-Onboarding-Records.csv',
        ['School ID', 'School Name', 'Type', 'Registration Status', 'Verification Status', 'Partner Status', 'Source'],
        targetRows.map((r) => [r.schoolId, r.schoolName, r.recordType, r.registrationStatus, r.verificationStatus, r.partnerStatus, r.recordSource])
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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({ filter, page: String(page), pageSize: '50' });
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/admin/school-onboarding?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setRecords(Array.isArray(d.records) ? d.records : []);
        if (d.pagination) setPagination(d.pagination);
      } else {
        setErr(d.error || 'Could not load onboarding records.');
      }
    } finally {
      setLoading(false);
    }
  }, [filter, page, q]);

  useEffect(() => {
    load();
  }, [load]);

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
      setMsg(`${rec.schoolId} ${isActive ? 'deactivated (reset to NOT REGISTERED / NOT ACTIVATED)' : 'activated (REGISTERED / VERIFIED / APPROVED PARTNER / ACTIVE)'} — recordType remains DEMO.`);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <Building2 className="h-6 w-6 text-gold-600" /> School Onboarding Database (500+ Unique IDs)
          </h2>
          <p className="text-xs text-imperial-600">
            Format: <b className="font-mono">IE-SCH-2027-000001</b> (monotonic &amp; DB-UNIQUE; deleted IDs are never reused).
            DEMO records are strictly isolated from real <b>Partner Schools</b>.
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

      {/* STRICT SEPARATION KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
        {[
          ['Actual Partner Schools', summary.actualPartnerSchools ?? 0, 'text-emerald-700', 'Real Approved Only'],
          ['Demo / Sample Records', summary.demoRecords ?? 0, 'text-slate-700', 'Not Real Partners'],
          ['Unique IDs Issued', summary.totalUniqueIdsIssued ?? 0, 'text-gold-700', 'Never Reused'],
          ['Pending Verification', summary.actualPendingSchools ?? 0, 'text-amber-700', 'Real Schools'],
          ['Rejected Real Schools', summary.actualRejectedSchools ?? 0, 'text-rose-700', 'Real Schools'],
          ['Archived Demo', summary.archivedRecords ?? 0, 'text-imperial-500', 'Inactive'],
        ].map(([label, val, cls, sub]) => (
          <div key={String(label)} className="card p-3">
            <div className="text-[10px] font-bold uppercase text-imperial-500">{label}</div>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${cls}`}>{val}</div>
            <div className="text-[9px] text-imperial-400">{sub}</div>
          </div>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Create Single Demo Record */}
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

      {/* Filter Pills + Search */}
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

      {/* Records Table */}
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
              <tr><td colSpan={8} className="p-8 text-center text-imperial-500">No onboarding records found. Click <b>Generate 500 Demo Records</b> above to populate 500 unique non-duplicate School IDs.</td></tr>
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

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-imperial-600">
          <span>Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} records)</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-outline py-1 px-3 text-xs disabled:opacity-40">Previous</button>
            <button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className="btn-outline py-1 px-3 text-xs disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
