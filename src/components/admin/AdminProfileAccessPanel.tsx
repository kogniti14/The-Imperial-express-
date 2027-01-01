'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2, Eye, History, RefreshCw, Search, ShieldAlert, ShieldCheck, X,
} from 'lucide-react';
import {
  BulkActionToolbar,
  SelectAllCheckbox,
  exportRowsToCsv,
  useRowSelection,
} from '@/components/ui/UniversalBulkSelection';

const BADGE_MAP: Record<string, string> = {
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  VERIFIED: 'bg-emerald-100 text-emerald-800',
  NOT_REQUIRED: 'bg-slate-100 text-slate-600',
  NOT_STARTED: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-sky-100 text-sky-800',
  INCOMPLETE: 'bg-amber-100 text-amber-800',
  PENDING: 'bg-amber-100 text-amber-800',
  PENDING_VERIFICATION: 'bg-amber-100 text-amber-800',
  UNDER_REVIEW: 'bg-sky-100 text-sky-800',
  REQUIRES_CORRECTION: 'bg-rose-100 text-rose-800',
  RESTRICTED: 'bg-rose-100 text-rose-800',
  SUSPENDED: 'bg-rose-200 text-rose-900',
  DISABLED: 'bg-rose-200 text-rose-900',
  REJECTED: 'bg-rose-200 text-rose-900',
};

export function AdminProfileAccessPanel({ notify }: { notify?: (m: string) => void }) {
  const [users, setUsers] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, completed: 0, incomplete: 0, pendingVerification: 0, activeAccess: 0, restrictedOrSuspended: 0, roleMismatch: 0 });
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [profileFilter, setProfileFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [viewUser, setViewUser] = useState<any>(null);
  const [historyUser, setHistoryUser] = useState<any>(null);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const sel = useRowSelection(users.map((u) => u.id), users.length);

  async function runBulkAccounts(actionId: string) {
    if (actionId === 'EXPORT') {
      const target = users.filter((u) => sel.isSelected(u.id));
      exportRowsToCsv(
        'Selected-User-Accounts.csv',
        ['Name', 'Email', 'Role', 'Profile Status', 'Dashboard Access', 'Verification'],
        target.map((u) => [u.name, u.email, u.role, u.profileStatus, u.dashboardAccessStatus, u.verificationStatus])
      );
      setMsg(`Exported ${target.length} account(s).`);
      return;
    }
    setBulkBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/profile-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'BULK_ACTION', bulkOp: actionId, userIds: sel.selectedIds }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Bulk action failed.');
      else {
        setMsg(`Updated ${d.succeeded} account(s)${d.failed?.length ? ` (${d.failed.length} skipped: ${d.failed.map((f: any) => f.id).slice(0, 3).join(', ')})` : ''}.`);
        sel.clearSelection();
        await load();
      }
    } finally {
      setBulkBusy(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (roleFilter) sp.set('role', roleFilter);
      if (profileFilter) sp.set('profileStatus', profileFilter);
      if (accessFilter) sp.set('dashboardAccessStatus', accessFilter);
      const r = await fetch(`/api/admin/profile-access?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setUsers(Array.isArray(d.users) ? d.users : []);
        if (d.summary) setSummary(d.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [q, roleFilter, profileFilter, accessFilter]);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(userId: string, action: string, label: string, requireReason = false) {
    let reason: string | undefined;
    if (requireReason) {
      const entered = window.prompt(`Enter reason for "${label}":`, '');
      if (entered === null) return;
      if (!entered.trim()) {
        setErr('Reason is required for this action.');
        return;
      }
      reason = entered.trim();
    } else if (!window.confirm(`Confirm: ${label}?`)) {
      return;
    }

    setErr(null);
    setMsg(null);
    const r = await fetch('/api/admin/profile-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, action, reason }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Action failed.');
    else {
      const text = `${label} completed successfully.`;
      setMsg(text);
      notify?.(text);
      await load();
    }
  }

  async function runChangeRole(u: any) {
    const nextRole = u.role === 'SCHOOL_COORDINATOR' ? 'STUDENT' : 'SCHOOL_COORDINATOR';
    const label = nextRole === 'SCHOOL_COORDINATOR' ? 'School Coordinator' : 'Student';
    const reason = window.prompt(
      `Change role for ${u.email} from ${u.role} to ${nextRole} (${label})?\n\nEnter mandatory audit reason:`,
      u.roleMismatch ? 'Fixing mismatched account role mapping' : ''
    );
    if (!reason || !reason.trim()) return;
    setErr(null);
    setMsg(null);
    const r = await fetch('/api/admin/profile-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: u.id, action: 'CHANGE_ROLE', nextRole, reason: reason.trim() }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Role update failed.');
    else {
      const text = `Account role updated to ${nextRole}. User will re-authenticate into the correct portal.`;
      setMsg(text);
      notify?.(text);
      await load();
    }
  }

  async function openHistory(u: any) {
    setHistoryUser(u);
    setHistoryLogs([]);
    const r = await fetch(`/api/admin/profile-access?view=history&userId=${encodeURIComponent(u.id)}`);
    const d = await r.json();
    if (r.ok) setHistoryLogs(Array.isArray(d.history) ? d.history : []);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-gold-600" /> User Profile Completion &amp; Dashboard Access Management
          </h2>
          <p className="text-xs text-imperial-600">
            Separate tracking for <b>Profile Completion</b>, <b>Dashboard Access</b>, and <b>Verification Status</b> across Students, Schools, and Staff.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPI Strip (Clickable Filters) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
        {[
          { label: 'Total Accounts', val: summary.total, cls: 'text-imperial-950', pf: '', af: '', active: !profileFilter && !accessFilter },
          { label: 'Profile Completed', val: summary.completed, cls: 'text-emerald-700', pf: 'COMPLETED', af: '', active: profileFilter === 'COMPLETED' && !accessFilter },
          { label: 'Incomplete Profiles', val: summary.incomplete, cls: 'text-amber-700', pf: 'IN_PROGRESS', af: '', active: profileFilter === 'IN_PROGRESS' && !accessFilter },
          { label: 'Pending Verification', val: summary.pendingVerification, cls: 'text-amber-800', pf: 'PENDING_VERIFICATION', af: '', active: profileFilter === 'PENDING_VERIFICATION' && !accessFilter },
          { label: 'Active Dashboards', val: summary.activeAccess, cls: 'text-emerald-700', pf: '', af: 'ACTIVE', active: accessFilter === 'ACTIVE' && !profileFilter },
          { label: 'Restricted / Suspended', val: summary.restrictedOrSuspended, cls: 'text-rose-700', pf: '', af: 'RESTRICTED', active: accessFilter === 'RESTRICTED' && !profileFilter },
          { label: 'Role Mismatch Flags', val: summary.roleMismatch || 0, cls: summary.roleMismatch > 0 ? 'text-amber-700' : 'text-slate-500', pf: '', af: '', active: false },
        ].map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => { setRoleFilter(''); setProfileFilter(k.pf); setAccessFilter(k.af); }}
            className={`card p-3 cursor-pointer hover:border-gold-400 hover:shadow-md transition text-center ${k.active ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
          >
            <div className="text-[10px] font-bold uppercase text-imperial-500">{k.label}</div>
            <div className={`text-2xl font-bold mt-0.5 tabular-nums ${k.cls}`}>{k.val}</div>
            <div className="text-[9px] text-imperial-400">Filter →</div>
          </button>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><ShieldAlert className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Filters */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-3" />
          <input className="input pl-8 py-2 text-xs" placeholder="Search Student ID, School ID, name, email..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input py-2 text-xs" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
          <option value="">All Roles</option>
          <option value="STUDENT">Student</option>
          <option value="SCHOOL_COORDINATOR">School Coordinator</option>
          <option value="SUPER_ADMIN">Super Admin</option>
          <option value="ADMIN">Admin</option>
          <option value="EXAM_MANAGER">Exam Manager</option>
          <option value="TEACHER">Teacher</option>
        </select>
        <select className="input py-2 text-xs" value={profileFilter} onChange={(e) => setProfileFilter(e.target.value)}>
          <option value="">All Profile Statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="NOT_STARTED">Not Started</option>
          <option value="REQUIRES_CORRECTION">Requires Correction</option>
          <option value="PENDING_VERIFICATION">Pending Verification</option>
        </select>
        <select className="input py-2 text-xs" value={accessFilter} onChange={(e) => setAccessFilter(e.target.value)}>
          <option value="">All Access Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PENDING">Pending</option>
          <option value="RESTRICTED">Restricted</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="DISABLED">Disabled</option>
        </select>
      </div>

      <BulkActionToolbar
        selectedCount={sel.effectiveCount}
        pageCount={users.length}
        onClear={sel.clearSelection}
        busy={bulkBusy}
        onAction={runBulkAccounts}
        actions={[
          { id: 'EXPORT', label: 'Export Selected', variant: 'default' },
          { id: 'ACTIVATE_ACCESS', label: 'Activate Selected', variant: 'success' },
          {
            id: 'RESTRICT_ACCESS',
            label: 'Restrict Selected',
            variant: 'danger',
            requireConfirm: true,
            confirmTitle: 'Restrict Selected Accounts',
            confirmWarning: 'Your own Super Admin account is automatically protected. Restricted users will lose dashboard access immediately.',
          },
        ]}
      />

      {/* Table */}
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
              <th className="p-3">Account &amp; ID</th>
              <th className="p-3">Role</th>
              <th className="p-3">Profile Status</th>
              <th className="p-3">Dashboard Access</th>
              <th className="p-3">Verification</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {!loading && users.length === 0 && (
              <tr><td colSpan={7} className="p-8 text-center text-imperial-500">No matching accounts found.</td></tr>
            )}
            {users.map((u) => (
              <tr key={u.id} className={`hover:bg-ivory-100/60 ${sel.isSelected(u.id) ? 'bg-gold-50/60' : ''}`}>
                <td className="p-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${u.email}`}
                    checked={sel.isSelected(u.id)}
                    onChange={() => sel.toggleOne(u.id)}
                    className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
                  />
                </td>
                <td className="p-3">
                  <div className="font-bold text-imperial-950">{u.name}</div>
                  <div className="text-[11px] text-imperial-500">{u.email}</div>
                  {u.studentProfile?.studentUid && <div className="font-mono text-[10px] font-bold text-gold-700">{u.studentProfile.studentUid}</div>}
                  {u.school?.schoolCode && <div className="font-mono text-[10px] font-bold text-emerald-700">{u.school.schoolCode} {u.school.udiseCode ? `• UDISE ${u.school.udiseCode}` : ''}</div>}
                  {u.accessStatusReason && <div className="text-[10px] text-rose-700 mt-0.5">{u.accessStatusReason}</div>}
                </td>
                <td className="p-3">
                  <div className="flex flex-col items-start gap-1">
                    <span className="badge-navy text-[10px]">{u.role}</span>
                    {u.roleMismatch && (
                      <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.5 text-[9px] font-bold">
                        Role Mismatch
                      </span>
                    )}
                  </div>
                </td>
                <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE_MAP[u.profileStatus] || 'bg-slate-100'}`}>{u.profileStatus}</span></td>
                <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE_MAP[u.dashboardAccessStatus] || 'bg-slate-100'}`}>{u.dashboardAccessStatus}</span></td>
                <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE_MAP[u.verificationStatus] || 'bg-slate-100'}`}>{u.verificationStatus}</span></td>
                <td className="p-3 text-right whitespace-nowrap space-x-1.5 font-bold text-[11px]">
                  <button type="button" onClick={() => setViewUser(u)} className="text-imperial-800 hover:underline"><Eye className="h-3.5 w-3.5 inline" /></button>
                  <button type="button" onClick={() => openHistory(u)} className="text-sky-700 hover:underline"><History className="h-3.5 w-3.5 inline" /></button>
                  {u.school && u.school.status !== 'APPROVED' && (
                    <>
                      <button type="button" onClick={() => runAction(u.id, 'APPROVE_SCHOOL', `Approve ${u.school.schoolName}`)} className="text-emerald-700 hover:underline">Approve School</button>
                      <button type="button" onClick={() => runAction(u.id, 'REJECT_SCHOOL', `Reject ${u.school.schoolName}`, true)} className="text-rose-700 hover:underline">Reject</button>
                    </>
                  )}
                  {!['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(u.role) && (
                    <button type="button" onClick={() => runChangeRole(u)} className="text-indigo-700 hover:underline">
                      Fix Role
                    </button>
                  )}
                  {u.role !== 'SUPER_ADMIN' && (
                    <>
                      <button type="button" onClick={() => runAction(u.id, 'REQUEST_CORRECTION', `Request correction from ${u.name}`, true)} className="text-amber-700 hover:underline">Correction</button>
                      {u.dashboardAccessStatus !== 'ACTIVE' ? (
                        <button type="button" onClick={() => runAction(u.id, 'ACTIVATE_ACCESS', `Restore access for ${u.name}`)} className="text-emerald-700 hover:underline">Activate</button>
                      ) : (
                        <button type="button" onClick={() => runAction(u.id, 'RESTRICT_ACCESS', `Restrict dashboard access for ${u.name}`, true)} className="text-rose-700 hover:underline">Restrict</button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">{viewUser.name}</h3>
              <button type="button" onClick={() => setViewUser(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-1.5">
              <div><b>Email:</b> {viewUser.email} &bull; <b>Mobile:</b> {viewUser.mobile || '—'}</div>
              <div><b>Role:</b> {viewUser.role} &bull; <b>Provider:</b> {viewUser.authProvider}</div>
              <div><b>Profile:</b> {viewUser.profileStatus} &bull; <b>Access:</b> {viewUser.dashboardAccessStatus} &bull; <b>Verification:</b> {viewUser.verificationStatus}</div>
              {viewUser.studentProfile && (
                <div className="p-3 rounded-lg bg-ivory-100 mt-2 space-y-1">
                  <div className="font-bold text-imperial-950">Student Profile ({viewUser.studentProfile.studentUid})</div>
                  <div>Class {viewUser.studentProfile.currentClass} • {viewUser.studentProfile.schoolName}</div>
                  <div>{viewUser.studentProfile.city}, {viewUser.studentProfile.state}</div>
                </div>
              )}
              {viewUser.school && (
                <div className="p-3 rounded-lg bg-ivory-100 mt-2 space-y-1">
                  <div className="font-bold text-imperial-950">School Record ({viewUser.school.schoolCode})</div>
                  <div>{viewUser.school.schoolName} • Status: {viewUser.school.status}</div>
                  <div>UDISE: {viewUser.school.udiseCode || '—'} • Logo: {viewUser.school.logoStatus}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {historyUser && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[80vh] overflow-y-auto p-6 space-y-3 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-lg font-bold text-imperial-950">Access History — {historyUser.name}</h3>
              <button type="button" onClick={() => setHistoryUser(null)}><X className="h-4 w-4" /></button>
            </div>
            {historyLogs.length === 0 ? (
              <div className="py-4 text-center text-imperial-500">No access history logged yet.</div>
            ) : (
              <div className="divide-y divide-ivory-200">
                {historyLogs.map((lg: any) => (
                  <div key={lg.id} className="py-2 flex justify-between gap-2">
                    <div><b>{lg.action}</b><div className="text-[10px] text-imperial-500">By {lg.user?.name || lg.user?.email || 'System'} {lg.details ? `• ${lg.details}` : ''}</div></div>
                    <div className="text-[10px] text-imperial-400 whitespace-nowrap">{new Date(lg.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
