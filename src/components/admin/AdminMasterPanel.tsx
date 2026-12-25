'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Shield, Users, Activity, Database, FileSearch, KeyRound,
  Search, Eye, Lock, Unlock, UserCheck, UserX, RefreshCw,
  ArrowLeftRight, Copy, CheckCircle2, AlertCircle, X, ExternalLink,
  ShieldCheck, QrCode, ChevronDown, ChevronUp,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';

const ROLE_OPTIONS = [
  'SUPER_ADMIN',
  'ADMIN',
  'EXAM_MANAGER',
  'SCHOOL_COORDINATOR',
  'TEACHER',
  'STUDENT',
  'PARENT',
];

const MODULE_OPTIONS = [
  { key: 'overview', label: 'Analytics Overview' },
  { key: 'students', label: 'Students' },
  { key: 'schools', label: 'Schools & Approval' },
  { key: 'users', label: 'Users & Credentials' },
  { key: 'examinations', label: 'Examinations' },
  { key: 'registrations', label: 'Registrations' },
  { key: 'payments', label: 'Payments & Refunds' },
  { key: 'admit-cards', label: 'Admit Cards' },
  { key: 'questions', label: 'Question Bank' },
  { key: 'results', label: 'Results & Rankings' },
  { key: 'certificates', label: 'Certificates' },
  { key: 'awards', label: 'Awards & Hall of Fame' },
  { key: 'resources', label: 'Syllabus & Papers' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'gallery', label: 'Gallery' },
  { key: 'cms', label: 'Website CMS' },
  { key: 'faqs', label: 'FAQs' },
  { key: 'enquiries', label: 'Enquiries' },
  { key: 'tickets', label: 'Support Tickets' },
  { key: 'notifications', label: 'Email & SMS Logs' },
  { key: 'reports', label: 'Reports & Exports' },
  { key: 'settings', label: 'System Settings' },
  { key: 'database', label: 'Database Explorer' },
  { key: 'audit', label: 'Master Audit Log' },
];

type SubTab = 'users' | 'activity' | 'database' | 'audit' | 'security' | 'firebase';

function fmtDateTime(val?: string | Date | null) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    SUCCESS: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    PENDING_APPROVAL: 'bg-amber-100 text-amber-800 border-amber-200',
    LOCKED: 'bg-orange-100 text-orange-800 border-orange-200',
    INFO: 'bg-sky-100 text-sky-800 border-sky-200',
    SUSPENDED: 'bg-rose-100 text-rose-800 border-rose-200',
    BLOCKED: 'bg-rose-100 text-rose-800 border-rose-200',
    REJECTED: 'bg-rose-100 text-rose-800 border-rose-200',
    FAILED: 'bg-rose-100 text-rose-800 border-rose-200',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${map[status] || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
      {status.replace(/_/g, ' ')}
    </span>
  );
}

export function AdminMasterPanel({ notify }: { notify: (msg: string) => void }) {
  const router = useRouter();
  const [subTab, setSubTab] = useState<SubTab>('users');
  const [error, setError] = useState<string | null>(null);

  // Users directory state
  const [usersData, setUsersData] = useState<{ summary: any; items: any[] } | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Dossier modal state
  const [dossier, setDossier] = useState<any | null>(null);
  const [dossierLoading, setDossierLoading] = useState(false);
  const [dossierTab, setDossierTab] = useState<'profile' | 'controls' | 'records' | 'documents' | 'activity'>('profile');
  const [selectedRole, setSelectedRole] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [statusReason, setStatusReason] = useState('');
  const [manualPw, setManualPw] = useState('');
  const [forcePwNext, setForcePwNext] = useState(true);
  const [tempCred, setTempCred] = useState<{ email: string; name: string; tempPassword: string } | null>(null);

  // Audit & Activity state
  const [auditData, setAuditData] = useState<any | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStatus, setAuditStatus] = useState('ALL');
  const [auditAction, setAuditAction] = useState('ALL');
  const [auditPage, setAuditPage] = useState(1);
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  // Database Explorer state
  const [dbData, setDbData] = useState<any | null>(null);
  const [dbTable, setDbTable] = useState('user');
  const [dbSearch, setDbSearch] = useState('');
  const [dbPage, setDbPage] = useState(1);
  const [dbRowModal, setDbRowModal] = useState<Record<string, any> | null>(null);

  // MFA state
  const [mfaState, setMfaState] = useState<any | null>(null);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaDisablePw, setMfaDisablePw] = useState('');

  // Firebase RTDB state
  const [fbState, setFbState] = useState<any | null>(null);
  const [fbLoading, setFbLoading] = useState(false);
  const [fbNodePath, setFbNodePath] = useState('public/platform_stats');
  const [fbNodeJson, setFbNodeJson] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    setError(null);
    try {
      const params = new URLSearchParams({ search: userSearch, role: roleFilter, status: statusFilter });
      const res = await fetch(`/api/admin/master/users?${params.toString()}`);
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Failed to load users.');
      else setUsersData(d);
    } catch {
      setError('Network error loading Master Users directory.');
    } finally {
      setLoadingUsers(false);
    }
  }, [userSearch, roleFilter, statusFilter]);

  const loadAudit = useCallback(async (mode: 'audit' | 'activity') => {
    setError(null);
    try {
      const params = new URLSearchParams({
        mode,
        search: auditSearch,
        status: auditStatus,
        action: auditAction,
        page: String(auditPage),
      });
      const res = await fetch(`/api/admin/master/audit?${params.toString()}`);
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Failed to load logs.');
      else setAuditData(d);
    } catch {
      setError('Network error loading logs.');
    }
  }, [auditSearch, auditStatus, auditAction, auditPage]);

  const loadDatabase = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({
        table: dbTable,
        search: dbSearch,
        page: String(dbPage),
        pageSize: '25',
      });
      const res = await fetch(`/api/admin/master/database?${params.toString()}`);
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Failed to load database explorer.');
      else setDbData(d);
    } catch {
      setError('Network error loading database explorer.');
    }
  }, [dbTable, dbSearch, dbPage]);

  const loadMfa = useCallback(async () => {
    const res = await fetch('/api/admin/master/mfa');
    const d = await res.json();
    if (res.ok) setMfaState(d);
  }, []);

  const loadFirebase = useCallback(async () => {
    setFbLoading(true);
    try {
      const res = await fetch('/api/admin/master/firebase');
      const d = await res.json();
      if (res.ok) setFbState(d);
      else setError(d.error || 'Unable to inspect Firebase RTDB.');
    } finally {
      setFbLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'users') loadUsers();
    if (subTab === 'activity') loadAudit('activity');
    if (subTab === 'audit') loadAudit('audit');
    if (subTab === 'database') loadDatabase();
    if (subTab === 'security') loadMfa();
    if (subTab === 'firebase') loadFirebase();
  }, [subTab, loadUsers, loadAudit, loadDatabase, loadMfa, loadFirebase]);

  async function openDossier(userId: string) {
    setDossierLoading(true);
    setDossier(null);
    setDossierTab('profile');
    setTempCred(null);
    setManualPw('');
    setStatusReason('');
    try {
      const res = await fetch(`/api/admin/master/users/${userId}`);
      const d = await res.json();
      if (!res.ok) setError(d.error || 'Unable to load dossier.');
      else {
        setDossier(d);
        setSelectedRole(d.user.role);
        setSelectedPerms(Array.isArray(d.user.permissions) ? d.user.permissions : []);
      }
    } finally {
      setDossierLoading(false);
    }
  }

  async function runUserAction(userId: string, payload: Record<string, any>) {
    const res = await fetch(`/api/admin/master/users/${userId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Action failed.');
      return null;
    }
    if (d.message) notify(d.message);
    if (d.tempPassword) {
      setTempCred({ email: d.email, name: d.name, tempPassword: d.tempPassword });
      notify(`Temporary password generated for ${d.email}`);
    }
    await openDossier(userId);
    await loadUsers();
    return d;
  }

  async function impersonateUser(userId: string, email: string) {
    if (!window.confirm(`Start an audited 30-minute impersonation session for ${email}? This action will be recorded in the Master Audit Log.`)) return;
    const res = await fetch('/api/admin/impersonate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    const d = await res.json();
    if (!res.ok) {
      setError(d.error || 'Impersonation failed.');
      return;
    }
    notify(`Entering audited view as ${email}`);
    router.push(d.redirectTo || '/');
    router.refresh();
  }

  const tabs: { id: SubTab; label: string; icon: any }[] = [
    { id: 'users', label: 'Users & 360° Control', icon: Users },
    { id: 'activity', label: 'Activity Monitor', icon: Activity },
    { id: 'database', label: 'Database Explorer', icon: Database },
    { id: 'audit', label: 'Master Audit Log', icon: FileSearch },
    { id: 'security', label: 'Security & MFA', icon: KeyRound },
    { id: 'firebase', label: 'Firebase RTDB', icon: Database },
  ];

  return (
    <div className="space-y-5">
      {/* Header banner */}
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30 shadow-imperial-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <Shield className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">Master Super Admin Only</div>
              <h2 className="font-serif text-2xl font-bold">Complete Platform Visibility &amp; Control</h2>
              <p className="text-xs text-ivory-300">
                Real-time inspection across all accounts, roles, permissions, sessions, 29 database tables, and audited actions. Passwords &amp; secrets remain protected.
              </p>
            </div>
          </div>
          {usersData?.summary && (
            <div className="flex gap-3 text-center">
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-lg font-bold text-gold-300">{usersData.summary.total}</div>
                <div className="text-[10px] uppercase tracking-wider text-ivory-300">Accounts</div>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-lg font-bold text-emerald-300">{usersData.summary.active}</div>
                <div className="text-[10px] uppercase tracking-wider text-ivory-300">Active</div>
              </div>
              <div className="rounded-xl bg-white/10 px-3 py-2">
                <div className="text-lg font-bold text-rose-300">{usersData.summary.blockedOrSuspended}</div>
                <div className="text-[10px] uppercase tracking-wider text-ivory-300">Restricted</div>
              </div>
            </div>
          )}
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
              onClick={() => { setSubTab(t.id); setAuditPage(1); setAuditAction('ALL'); }}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-imperial-950 text-gold-300 shadow-sm'
                  : 'bg-white border border-ivory-300 text-imperial-700 hover:bg-ivory-200'
              }`}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {error}</span>
          <button type="button" onClick={() => setError(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {tempCred && (
        <div className="card border-2 border-emerald-400 bg-emerald-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-xs">
            <span className="badge-emerald">ONE-TIME TEMPORARY PASSWORD</span>
            <div className="font-bold text-imperial-950">{tempCred.name} ({tempCred.email})</div>
            <div className="font-mono text-base font-bold bg-white border border-emerald-300 px-3 py-1.5 rounded-lg inline-block select-all text-imperial-950">
              {tempCred.tempPassword}
            </div>
            <div className="text-[11px] text-emerald-900">Copy securely now. Only the bcrypt hash is saved — this password will never be shown again.</div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => { navigator.clipboard?.writeText(tempCred.tempPassword); notify('Copied temporary password!'); }} className="btn-primary py-2 px-3 text-xs inline-flex items-center gap-1">
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
            <button type="button" onClick={() => setTempCred(null)} className="btn-outline py-2 px-3 text-xs">Close</button>
          </div>
        </div>
      )}

      {/* ==================== 1. USERS & 360° CONTROL ==================== */}
      {subTab === 'users' && (
        <div className="space-y-4">
          {usersData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Total Accounts', val: usersData.summary.total },
                { label: 'Active', val: usersData.summary.active },
                { label: 'Blocked / Suspended', val: usersData.summary.blockedOrSuspended },
                { label: 'Locked Out', val: usersData.summary.locked },
                { label: 'MFA Enabled', val: usersData.summary.mfaEnabled },
                { label: 'Forced Pw Change', val: usersData.summary.mustChangePassword },
              ].map((k) => (
                <div key={k.label} className="card p-3">
                  <div className="text-[10px] font-semibold uppercase text-imperial-500">{k.label}</div>
                  <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="card p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-2.5" />
              <input
                className="input pl-9 py-2 text-xs"
                placeholder="Search name, email, username, Student ID, School code, mobile…"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
            </div>
            <select className="input py-2 text-xs w-auto" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="ALL">All Roles</option>
              {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select className="input py-2 text-xs w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="LOCKED">Locked Out</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="BLOCKED">Blocked</option>
            </select>
            <button type="button" onClick={loadUsers} className="btn-outline py-2 px-3 text-xs inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="table-wrap bg-white">
            <table className="w-full text-xs text-left">
              <thead className="bg-ivory-200 uppercase text-[11px] text-imperial-600">
                <tr>
                  <th className="px-4 py-3">User / Identity</th>
                  <th className="px-4 py-3">Login ID &amp; Contact</th>
                  <th className="px-4 py-3">Role &amp; Organisation</th>
                  <th className="px-4 py-3">Status &amp; Security</th>
                  <th className="px-4 py-3">Last Login / Activity</th>
                  <th className="px-4 py-3 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {loadingUsers && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-imperial-500">Loading Master Users directory…</td></tr>
                )}
                {!loadingUsers && (usersData?.items || []).map((u) => (
                  <tr key={u.id} className="hover:bg-ivory-50">
                    <td className="px-4 py-3">
                      <div className="font-bold text-imperial-950">{u.fullName}</div>
                      <div className="text-[11px] text-imperial-500 font-mono">@{u.username} · {u.id.slice(-8)}</div>
                      <div className="text-[10px] text-gold-700 font-semibold">{u.accountType}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-[11px] font-bold text-imperial-900">{u.loginId}</div>
                      <div className="text-[11px] text-imperial-600">{u.email}</div>
                      <div className="text-[11px] text-imperial-500">{u.mobile || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge-navy text-[10px]">{u.role}</span>
                      {u.hasCustomPermissions && <span className="ml-1 badge-gold text-[9px]">CUSTOM</span>}
                      <div className="text-[11px] text-imperial-600 mt-1 truncate max-w-[180px]">{u.organization?.name || '—'}</div>
                    </td>
                    <td className="px-4 py-3 space-y-1">
                      <div><StatusBadge status={u.accountStatus} /></div>
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className="rounded bg-ivory-200 px-1.5 py-0.5 font-semibold text-imperial-700">Bcrypt</span>
                        {u.mfaEnabled && <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">MFA ON</span>}
                        {u.mustChangePassword && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">PW RESET REQ</span>}
                        {u.failedLoginCount > 0 && <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-800">{u.failedLoginCount} fails</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-imperial-600">
                      <div><span className="text-imperial-400">In:</span> {fmtDateTime(u.lastLoginAt)}</div>
                      <div><span className="text-imperial-400">Act:</span> {fmtDateTime(u.lastActivityAt)}</div>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => openDossier(u.id)} className="inline-flex items-center gap-1 rounded-lg bg-imperial-950 text-gold-300 px-2.5 py-1.5 font-bold hover:bg-imperial-800">
                        <Eye className="h-3.5 w-3.5" /> Inspect 360°
                      </button>
                      {u.role !== 'SUPER_ADMIN' && u.isActive && (
                        <button type="button" onClick={() => impersonateUser(u.id, u.email)} className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-2 py-1.5 font-bold hover:bg-amber-100" title="Audited Dashboard Impersonation">
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== 2. ACTIVITY MONITOR & 4. MASTER AUDIT LOG ==================== */}
      {(subTab === 'activity' || subTab === 'audit') && (
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-2.5" />
              <input
                className="input pl-9 py-2 text-xs"
                placeholder="Search action, actor, target email, IP address, details…"
                value={auditSearch}
                onChange={(e) => { setAuditSearch(e.target.value); setAuditPage(1); }}
              />
            </div>
            <select className="input py-2 text-xs w-auto" value={auditStatus} onChange={(e) => { setAuditStatus(e.target.value); setAuditPage(1); }}>
              <option value="ALL">All Statuses</option>
              <option value="SUCCESS">Success</option>
              <option value="FAILED">Failed</option>
              <option value="BLOCKED">Blocked</option>
              <option value="INFO">Info</option>
            </select>
            {subTab === 'audit' && auditData?.availableActions && (
              <select className="input py-2 text-xs w-auto" value={auditAction} onChange={(e) => { setAuditAction(e.target.value); setAuditPage(1); }}>
                <option value="ALL">All Actions</option>
                {auditData.availableActions.map((a: any) => (
                  <option key={a.action} value={a.action}>{a.action} ({a.count})</option>
                ))}
              </select>
            )}
            <button type="button" onClick={() => loadAudit(subTab === 'activity' ? 'activity' : 'audit')} className="btn-outline py-2 px-3 text-xs inline-flex items-center gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="table-wrap bg-white">
            <table className="w-full text-xs text-left">
              <thead className="bg-ivory-200 uppercase text-[11px] text-imperial-600">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Target Account</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">IP Address</th>
                  <th className="px-4 py-3 text-right">Diff / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {(auditData?.items || []).map((l: any) => {
                  const isOpen = expandedAuditId === l.id;
                  return (
                    <React.Fragment key={l.id}>
                      <tr className="hover:bg-ivory-50">
                        <td className="px-4 py-2.5 text-[11px] whitespace-nowrap">{fmtDateTime(l.createdAt)}</td>
                        <td className="px-4 py-2.5 font-mono font-bold text-[11px] text-imperial-950">{l.action}</td>
                        <td className="px-4 py-2.5 text-[11px]">
                          {l.user ? <><div className="font-semibold">{l.user.name}</div><div className="text-imperial-500">{l.user.email}</div></> : 'System / Anonymous'}
                        </td>
                        <td className="px-4 py-2.5 text-[11px] font-mono">{l.targetEmail || l.entityId || '—'}</td>
                        <td className="px-4 py-2.5"><StatusBadge status={l.status || 'SUCCESS'} /></td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{l.ipAddress || '—'}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button type="button" onClick={() => setExpandedAuditId(isOpen ? null : l.id)} className="text-gold-700 hover:underline font-bold inline-flex items-center gap-0.5">
                            {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} View
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-ivory-50">
                          <td colSpan={7} className="px-4 py-3 text-[11px] font-mono space-y-2">
                            {l.details && <div><span className="font-bold text-imperial-700">Details:</span> {l.details}</div>}
                            <div className="grid sm:grid-cols-2 gap-3">
                              <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-2">
                                <div className="font-bold text-rose-800 mb-1">Previous Values</div>
                                <pre className="whitespace-pre-wrap break-all text-[10px]">{l.previousValues || '—'}</pre>
                              </div>
                              <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2">
                                <div className="font-bold text-emerald-800 mb-1">Updated Values</div>
                                <pre className="whitespace-pre-wrap break-all text-[10px]">{l.newValues || '—'}</pre>
                              </div>
                            </div>
                            {l.userAgent && <div className="text-[10px] text-imperial-500">User Agent: {l.userAgent}</div>}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {auditData?.items?.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-6 text-center text-imperial-500">No log entries match your filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {auditData && auditData.totalCount > auditData.pageSize && (
            <div className="flex items-center justify-between text-xs text-imperial-600">
              <span>Showing page {auditData.page} ({auditData.totalCount} total events)</span>
              <div className="flex gap-2">
                <button type="button" disabled={auditPage <= 1} onClick={() => setAuditPage((p) => p - 1)} className="btn-outline py-1 px-3 text-xs">Prev</button>
                <button type="button" disabled={auditPage * auditData.pageSize >= auditData.totalCount} onClick={() => setAuditPage((p) => p + 1)} className="btn-outline py-1 px-3 text-xs">Next</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. DATABASE EXPLORER ==================== */}
      {subTab === 'database' && (
        <div className="grid lg:grid-cols-4 gap-4">
          <div className="card p-3 space-y-1 max-h-[650px] overflow-y-auto">
            <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500 px-2 pb-1">Production Tables ({dbData?.tables?.length || 29})</div>
            {(dbData?.tables || []).map((t: any) => (
              <button
                key={t.key}
                type="button"
                onClick={() => { setDbTable(t.key); setDbPage(1); }}
                className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-left transition ${
                  dbTable === t.key ? 'bg-imperial-950 text-gold-300 font-bold' : 'text-imperial-700 hover:bg-ivory-200'
                }`}
              >
                <span className="truncate">{t.label}</span>
                <span className={`text-[10px] rounded-full px-1.5 py-0.5 ${dbTable === t.key ? 'bg-gold-500/20 text-gold-300' : 'bg-ivory-200 text-imperial-600'}`}>{t.count}</span>
              </button>
            ))}
          </div>

          <div className="lg:col-span-3 space-y-3 min-w-0">
            <div className="card p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-imperial-950">
                Table: <span className="font-mono text-gold-700">{dbTable}</span> · {dbData?.totalCount ?? 0} rows
                <span className="ml-2 badge-emerald text-[9px]">SECRETS REDACTED</span>
              </div>
              <div className="flex gap-2">
                <input className="input py-1.5 text-xs w-48" placeholder="Search records…" value={dbSearch} onChange={(e) => { setDbSearch(e.target.value); setDbPage(1); }} />
                <button type="button" onClick={loadDatabase} className="btn-outline py-1.5 px-2.5 text-xs"><RefreshCw className="h-3.5 w-3.5" /></button>
              </div>
            </div>

            <div className="table-wrap bg-white overflow-x-auto">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-ivory-200 uppercase text-[10px] text-imperial-600">
                  <tr>
                    {(dbData?.columns || []).slice(0, 7).map((c: string) => <th key={c} className="px-3 py-2.5 whitespace-nowrap">{c}</th>)}
                    <th className="px-3 py-2.5 text-right">Row</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {(dbData?.rows || []).map((row: any, idx: number) => (
                    <tr key={row.id || idx} className="hover:bg-ivory-50">
                      {(dbData?.columns || []).slice(0, 7).map((c: string) => {
                        const raw = row[c];
                        const text = raw === null || raw === undefined ? '—' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
                        return (
                          <td key={c} className="px-3 py-2 max-w-[160px] truncate font-mono">
                            {text === '[PROTECTED]' ? <span className="rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 text-[9px] font-bold">[PROTECTED]</span> : text}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button type="button" onClick={() => setDbRowModal(row)} className="text-gold-700 font-bold hover:underline">Inspect JSON</button>
                      </td>
                    </tr>
                  ))}
                  {dbData?.rows?.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-6 text-center text-imperial-500">No records found in this table.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {dbData && dbData.totalCount > dbData.pageSize && (
              <div className="flex items-center justify-between text-xs text-imperial-600">
                <span>Page {dbData.page} of {Math.ceil(dbData.totalCount / dbData.pageSize)}</span>
                <div className="flex gap-2">
                  <button type="button" disabled={dbPage <= 1} onClick={() => setDbPage((p) => p - 1)} className="btn-outline py-1 px-3 text-xs">Prev</button>
                  <button type="button" disabled={dbPage * dbData.pageSize >= dbData.totalCount} onClick={() => setDbPage((p) => p + 1)} className="btn-outline py-1 px-3 text-xs">Next</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 5. SECURITY & MFA ==================== */}
      {subTab === 'firebase' && (
        <div className="space-y-4">
          <div className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-700">Live Mirror · Non-PII Only</div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Firebase Realtime Database Connection</h3>
                <p className="text-xs font-mono text-imperial-600 mt-0.5">{fbState?.config?.databaseUrl || 'Not configured'}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={fbState?.probe?.connected ? 'ACTIVE' : fbState?.probe?.status === 401 ? 'LOCKED' : 'INFO'} />
                <span className="badge-navy text-[10px]">AUTH: {fbState?.config?.authMode || 'NONE'}</span>
              </div>
            </div>

            {fbState?.probe && !fbState.probe.connected && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <div>
                  <b>Connection Status: HTTP {fbState.probe.status || 'ERR'}</b> — {fbState.probe.error}
                </div>
              </div>
            )}

            {fbState?.probe?.connected && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Connected to Firebase Realtime Database! Top-level nodes: {(fbState.probe.topLevelKeys || []).join(', ') || '(empty)'}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={fbLoading}
                onClick={async () => {
                  setFbLoading(true);
                  setError(null);
                  try {
                    const res = await fetch('/api/admin/master/firebase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'test' }) });
                    const d = await res.json();
                    setFbState((prev: any) => ({ ...prev, probe: d.probe }));
                    notify(d.probe?.connected ? 'Firebase RTDB connected!' : `Probe returned HTTP ${d.probe?.status || 'ERR'}`);
                  } finally { setFbLoading(false); }
                }}
                className="btn-outline text-xs py-2 px-4 inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${fbLoading ? 'animate-spin' : ''}`} /> Test Connection
              </button>
              <button
                type="button"
                disabled={fbLoading}
                onClick={async () => {
                  setFbLoading(true);
                  setError(null);
                  try {
                    const res = await fetch('/api/admin/master/firebase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sync' }) });
                    const d = await res.json();
                    if (!res.ok) setError(d.error || 'Sync failed.');
                    else notify(`Synced ${d.counts?.examinations || 0} exams, ${d.counts?.announcements || 0} announcements & ${d.counts?.partnerSchools || 0} schools to Firebase RTDB!`);
                    loadFirebase();
                  } finally { setFbLoading(false); }
                }}
                className="btn-gold text-xs py-2 px-4"
              >
                Sync Live Public Snapshot
              </button>
            </div>

            <div className="rounded-xl border border-ivory-200 bg-ivory-50 p-3 text-xs text-imperial-700">
              <b>Privacy Safeguard:</b> {fbState?.privacyNotice || 'Only non-PII public catalog records and aggregate counts are synced. Passwords, emails, phones, OTPs, and payments remain strictly in Prisma/SQL.'}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="card space-y-3 text-xs">
              <h4 className="font-bold text-imperial-950">Inspect Firebase Node</h4>
              <div className="flex gap-2">
                <select className="input py-1.5 text-xs font-mono" value={fbNodePath} onChange={(e) => setFbNodePath(e.target.value)}>
                  {(fbState?.safeSyncedNodes || []).map((n: string) => (
                    <option key={n} value={n.replace(/^\/+/, '')}>{n}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch('/api/admin/master/firebase', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'inspect', path: fbNodePath }) });
                    const d = await res.json();
                    setFbNodeJson(JSON.stringify(d, null, 2));
                  }}
                  className="btn-primary py-1.5 px-3 text-xs"
                >
                  Read
                </button>
              </div>
              {fbNodeJson && (
                <pre className="rounded-lg bg-imperial-950 text-gold-200 p-3 text-[10px] overflow-auto max-h-60 font-mono">{fbNodeJson}</pre>
              )}
            </div>

            <div className="card space-y-2 text-xs">
              <h4 className="font-bold text-imperial-950">How to Unlock Server-Side Writes (Keep DB Secure!)</h4>
              <ol className="list-decimal list-inside space-y-1 text-imperial-700">
                <li>Open <b>Firebase Console → Project Settings → Service Accounts</b>.</li>
                <li>Click <b>Generate new private key</b> (downloads a JSON file).</li>
                <li>Paste the minified JSON into <code>.env</code> as <code>FIREBASE_SERVICE_ACCOUNT_JSON</code> (or paste legacy secret in <code>FIREBASE_DATABASE_SECRET</code>).</li>
                <li>Restart the server and click <b>Test Connection</b> → <b>Sync Live Public Snapshot</b>.</li>
              </ol>
              <div className="text-[11px] font-mono bg-ivory-100 rounded-lg p-2 border border-ivory-200 text-imperial-800">
                {`{ "rules": { "public": { ".read": true, ".write": false }, ".read": false, ".write": false } }`}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'security' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="card space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-gold-700" />
                <h3 className="font-serif text-xl font-bold text-imperial-950">Two-Factor Authentication (TOTP)</h3>
              </div>
              <StatusBadge status={mfaState?.mfaEnabled ? 'ACTIVE' : 'INFO'} />
            </div>
            <p className="text-xs text-imperial-600">
              Protect your Super Admin account with RFC 6238 Authenticator App verification (Google Authenticator, Authy, 1Password, Microsoft Authenticator).
            </p>

            {!mfaState?.mfaEnabled ? (
              <div className="space-y-4">
                {!mfaSetup ? (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/admin/master/mfa', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'setup' }),
                      });
                      const d = await res.json();
                      if (res.ok) setMfaSetup({ secret: d.secret, qrDataUrl: d.qrDataUrl });
                      else setError(d.error || 'MFA setup failed.');
                    }}
                    className="btn-gold text-xs inline-flex items-center gap-2"
                  >
                    <QrCode className="h-4 w-4" /> Set Up Authenticator App
                  </button>
                ) : (
                  <div className="space-y-3 rounded-xl border border-gold-300 bg-gold-50/50 p-4">
                    <div className="text-xs font-bold text-imperial-950">Step 1: Scan QR Code in your Authenticator App</div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mfaSetup.qrDataUrl} alt="TOTP MFA QR Code" className="w-44 h-44 rounded-lg border border-ivory-300 bg-white p-2" />
                    <div className="text-[11px] text-imperial-700">Manual key: <span className="font-mono font-bold select-all">{mfaSetup.secret}</span></div>
                    <div className="text-xs font-bold text-imperial-950 pt-1">Step 2: Enter the 6-digit code to activate</div>
                    <div className="flex gap-2">
                      <input className="input font-mono w-36 text-center" maxLength={6} placeholder="000000" value={mfaCode} onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))} />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch('/api/admin/master/mfa', {
                            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'enable', code: mfaCode }),
                          });
                          const d = await res.json();
                          if (!res.ok) setError(d.error || 'Invalid code.');
                          else { notify(d.message); setMfaSetup(null); setMfaCode(''); loadMfa(); }
                        }}
                        className="btn-primary text-xs"
                      >
                        Verify &amp; Enable
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs">
                <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> MFA is active and enforced on every login!
                </div>
                <div className="flex flex-wrap gap-2 items-center pt-1">
                  <input type="password" className="input py-1.5 text-xs w-48" placeholder="Confirm password to disable" value={mfaDisablePw} onChange={(e) => setMfaDisablePw(e.target.value)} />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/admin/master/mfa', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'disable', password: mfaDisablePw }),
                      });
                      const d = await res.json();
                      if (!res.ok) setError(d.error || 'Could not disable MFA.');
                      else { notify(d.message); setMfaDisablePw(''); loadMfa(); }
                    }}
                    className="btn-outline text-xs text-rose-700 border-rose-300"
                  >
                    Disable MFA
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="card space-y-3 text-xs">
            <h3 className="font-serif text-xl font-bold text-imperial-950">Active Security Architecture</h3>
            <ul className="space-y-2 text-imperial-700">
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> <b>Password Hashing:</b> Bcrypt cost factor 12 (never stored or returned in plaintext).</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> <b>Session Protection:</b> HttpOnly, SameSite=Lax, signed HS256 JWT; immediate revocation on account block.</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> <b>Audited Impersonation:</b> 30-minute scoped sessions with full start/end audit trails and sticky return banner; blocked from Master mutations.</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> <b>Secret Redaction:</b> Database Explorer automatically masks password hashes, OTP codes, MFA secrets, gateway payloads, and secret settings.</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> <b>Master Audit Trail:</b> Every login, failed attempt, logout, role/permission change, password reset, MFA event, and impersonation records IP, timestamp &amp; JSON diffs.</li>
            </ul>
            <div className="pt-2 border-t border-ivory-200 text-[11px] text-imperial-500">
              Super Admin: <b>{mfaState?.email || '—'}</b> · Last Login: {fmtDateTime(mfaState?.lastLoginAt)}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 360° USER DOSSIER MODAL ==================== */}
      {(dossierLoading || dossier) && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-gold-300">
            <div className="flex items-center justify-between px-6 py-4 bg-imperial-950 text-white">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-gold-400 font-bold">360° User Dossier &amp; Control</div>
                <h3 className="font-serif text-xl font-bold">{dossierLoading ? 'Loading account details…' : `${dossier.user.fullName} (${dossier.user.email})`}</h3>
              </div>
              <button type="button" onClick={() => { setDossier(null); setDossierLoading(false); }} className="p-1.5 rounded-lg hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>

            {dossierLoading && <div className="p-10 text-center text-sm text-imperial-500">Fetching identity, documents, transactions &amp; activity…</div>}

            {dossier && (
              <>
                <div className="flex flex-wrap gap-1 px-6 py-2.5 bg-ivory-100 border-b border-ivory-300">
                  {(['profile', 'controls', 'records', 'documents', 'activity'] as const).map((t) => (
                    <button key={t} type="button" onClick={() => setDossierTab(t)} className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize ${dossierTab === t ? 'bg-imperial-950 text-gold-300' : 'text-imperial-700 hover:bg-ivory-200'}`}>
                      {t === 'records' ? 'Orders, Payments & Tickets' : t}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
                  {dossierTab === 'profile' && (
                    <div className="space-y-4">
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {[
                          ['Full Name', dossier.user.fullName],
                          ['Username', `@${dossier.user.username}`],
                          ['Login ID', dossier.user.loginId],
                          ['Email Address', dossier.user.email],
                          ['Mobile Number', dossier.user.mobile || '—'],
                          ['Account ID', dossier.user.id],
                          ['Registration Date', fmtDateTime(dossier.user.createdAt)],
                          ['Account Type', dossier.user.accountType],
                          ['Assigned Role', dossier.user.role],
                          ['Account Status', dossier.user.accountStatus],
                          ['Last Login', fmtDateTime(dossier.user.lastLoginAt)],
                          ['Last Activity', fmtDateTime(dossier.user.lastActivityAt)],
                          ['MFA Status', dossier.user.mfaEnabled ? 'ENABLED (TOTP)' : 'Disabled'],
                          ['Force Pw Change', dossier.user.mustChangePassword ? 'YES' : 'No'],
                          ['Failed Logins', String(dossier.user.failedLoginCount)],
                          ['Credentials', dossier.user.credentialStatus],
                          ['Subscription', dossier.subscriptionDetails],
                          ['Suspended Reason', dossier.user.suspendedReason || '—'],
                        ].map(([k, v]) => (
                          <div key={k} className="rounded-lg border border-ivory-200 bg-ivory-50/70 p-2.5">
                            <div className="text-[10px] uppercase font-semibold text-imperial-500">{k}</div>
                            <div className="font-semibold text-imperial-950 break-all mt-0.5">{v}</div>
                          </div>
                        ))}
                      </div>
                      <div>
                        <div className="font-bold text-imperial-950 mb-1.5">Effective Module Permissions ({dossier.user.hasCustomPermissions ? 'Custom' : 'Role Default'})</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(dossier.user.permissions || []).map((p: string) => <span key={p} className="badge-navy text-[10px]">{p}</span>)}
                        </div>
                      </div>
                      {(dossier.school || dossier.studentProfile) && (
                        <div className="rounded-xl border border-gold-200 bg-gold-50/40 p-3 space-y-1">
                          <div className="font-bold text-imperial-950">Organisation Details</div>
                          {dossier.school ? (
                            <p>{dossier.school.schoolName} ({dossier.school.schoolCode}) · Principal: {dossier.school.principalName} · Board: {dossier.school.schoolBoard} · {dossier.school.city}, {dossier.school.state} · Status: <b>{dossier.school.status}</b></p>
                          ) : (
                            <p>{dossier.studentProfile.schoolName} · Class {dossier.studentProfile.currentClass}-{dossier.studentProfile.section} · {dossier.studentProfile.board} · {dossier.studentProfile.city}, {dossier.studentProfile.state} · Parent: {dossier.studentProfile.parentName} ({dossier.studentProfile.parentMobile})</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {dossierTab === 'controls' && (
                    <div className="space-y-4">
                      {/* Role & Impersonation */}
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="card p-4 space-y-2">
                          <div className="font-bold text-imperial-950">Change Assigned Role</div>
                          <div className="flex gap-2">
                            <select className="input py-1.5 text-xs" value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)}>
                              {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'change_role', role: selectedRole })} className="btn-primary py-1.5 px-3 text-xs">Save</button>
                          </div>
                        </div>

                        <div className="card p-4 space-y-2">
                          <div className="font-bold text-imperial-950">Account Access &amp; Status</div>
                          <input className="input py-1.5 text-xs" placeholder="Reason for suspend/block (optional)" value={statusReason} onChange={(e) => setStatusReason(e.target.value)} />
                          <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'set_status', status: 'ACTIVE' })} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1.5 font-bold"><UserCheck className="h-3.5 w-3.5" /> Activate</button>
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'set_status', status: 'SUSPENDED', reason: statusReason })} className="inline-flex items-center gap-1 rounded-lg bg-amber-600 text-white px-2.5 py-1.5 font-bold"><Lock className="h-3.5 w-3.5" /> Suspend</button>
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'set_status', status: 'BLOCKED', reason: statusReason })} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 text-white px-2.5 py-1.5 font-bold"><UserX className="h-3.5 w-3.5" /> Block</button>
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'unlock' })} className="inline-flex items-center gap-1 rounded-lg border border-imperial-300 px-2.5 py-1.5 font-bold"><Unlock className="h-3.5 w-3.5" /> Unlock</button>
                          </div>
                        </div>
                      </div>

                      {/* Credentials */}
                      <div className="card p-4 space-y-3">
                        <div className="font-bold text-imperial-950">Credential &amp; Password Control (Never Exposes Existing Passwords)</div>
                        <div className="flex flex-wrap gap-2 items-center">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                            <input type="checkbox" checked={forcePwNext} onChange={(e) => setForcePwNext(e.target.checked)} />
                            Require user to change password on next login
                          </label>
                          <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'force_password_change', mustChangePassword: !dossier.user.mustChangePassword })} className="btn-outline py-1.5 px-3 text-xs">
                            {dossier.user.mustChangePassword ? 'Clear Force Reset' : 'Force Password Change'}
                          </button>
                          <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'generate_temp_password', forceChange: forcePwNext })} className="btn-gold py-1.5 px-3 text-xs">
                            Generate Temp Password
                          </button>
                          {dossier.user.mfaEnabled && (
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'disable_user_mfa' })} className="btn-outline py-1.5 px-3 text-xs text-rose-700 border-rose-300">
                              Disable User MFA (Recovery)
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input type="password" className="input py-1.5 text-xs max-w-xs" placeholder="Set custom password (min 8 chars)" value={manualPw} onChange={(e) => setManualPw(e.target.value)} />
                          <button type="button" onClick={async () => { if (manualPw.length < 8) { setError('Minimum 8 characters required.'); return; } await runUserAction(dossier.user.id, { action: 'reset_password', newPassword: manualPw, forceChange: forcePwNext }); setManualPw(''); }} className="btn-primary py-1.5 px-3 text-xs">
                            Set Password
                          </button>
                          {dossier.user.role !== 'SUPER_ADMIN' && dossier.user.isActive && (
                            <button type="button" onClick={() => impersonateUser(dossier.user.id, dossier.user.email)} className="inline-flex items-center gap-1 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 px-3 py-1.5 font-bold ml-auto">
                              <ArrowLeftRight className="h-3.5 w-3.5" /> Impersonate Dashboard
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Granular Module Permissions */}
                      <div className="card p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-bold text-imperial-950">Granular Module Permissions</div>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'update_permissions', permissions: null })} className="btn-outline py-1 px-2.5 text-[11px]">Reset to Role Default</button>
                            <button type="button" onClick={() => runUserAction(dossier.user.id, { action: 'update_permissions', permissions: selectedPerms })} className="btn-primary py-1 px-3 text-[11px]">Save Custom Permissions</button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                          {MODULE_OPTIONS.map((m) => (
                            <label key={m.key} className="flex items-center gap-2 rounded-lg border border-ivory-200 px-2.5 py-1.5 text-[11px] hover:bg-ivory-50 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedPerms.includes(m.key)}
                                onChange={(e) => {
                                  setSelectedPerms((prev) => e.target.checked ? [...prev, m.key] : prev.filter((x) => x !== m.key));
                                }}
                              />
                              <span>{m.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {dossierTab === 'records' && (
                    <div className="space-y-4">
                      <div>
                        <h4 className="font-bold text-imperial-950 mb-2">Registrations / Orders ({dossier.studentProfile?.registrations?.length || 0})</h4>
                        {(dossier.studentProfile?.registrations || []).length === 0 ? <p className="text-imperial-500">No student registrations linked.</p> : (
                          <div className="space-y-2">
                            {dossier.studentProfile.registrations.map((r: any) => (
                              <div key={r.id} className="rounded-lg border border-ivory-200 p-2.5 flex flex-wrap justify-between gap-2">
                                <div>
                                  <b>{r.examination?.shortTitle}</b> · <span className="font-mono">{r.regNumber}</span> · Fee {formatCurrency(r.finalFee)}
                                </div>
                                <div className="space-x-1"><StatusBadge status={r.status} /><StatusBadge status={r.paymentStatus} /></div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      {dossier.school?.payments?.length > 0 && (
                        <div>
                          <h4 className="font-bold text-imperial-950 mb-2">School Payments ({dossier.school.payments.length})</h4>
                          <div className="space-y-1.5">
                            {dossier.school.payments.map((p: any) => (
                              <div key={p.id} className="rounded-lg border border-ivory-200 p-2 flex justify-between">
                                <span className="font-mono">{p.orderRef}</span>
                                <span>{formatCurrency(p.amount)} · <StatusBadge status={p.status} /></span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      <div>
                        <h4 className="font-bold text-imperial-950 mb-2">Support Tickets ({dossier.tickets?.length || 0}) &amp; Enquiries ({dossier.enquiries?.length || 0})</h4>
                        {(dossier.tickets || []).map((tk: any) => (
                          <div key={tk.id} className="rounded-lg border border-ivory-200 p-2 mb-1.5 flex justify-between">
                            <span><b>{tk.ticketNumber}</b> — {tk.subject}</span>
                            <StatusBadge status={tk.status} />
                          </div>
                        ))}
                        {(dossier.notifications || []).length > 0 && (
                          <div className="pt-2">
                            <h4 className="font-bold text-imperial-950 mb-1">Recent Notifications ({dossier.notifications.length})</h4>
                            {dossier.notifications.slice(0, 6).map((n: any) => (
                              <div key={n.id} className="text-[11px] text-imperial-600 border-b border-ivory-200 py-1">
                                <b>{n.channel}</b> · {n.subject || n.message.slice(0, 60)} · <span className="text-imperial-400">{fmtDateTime(n.createdAt)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {dossierTab === 'documents' && (
                    <div className="space-y-2">
                      {(dossier.documents || []).length === 0 ? <p className="text-imperial-500">No uploaded or issued documents yet.</p> : (
                        dossier.documents.map((doc: any, idx: number) => (
                          <div key={idx} className="rounded-lg border border-ivory-200 p-3 flex items-center justify-between gap-2">
                            <div>
                              <span className="badge-gold text-[9px] mr-2">{doc.kind}</span>
                              <b>{doc.title}</b>
                              <div className="text-[11px] text-imperial-500 font-mono">{doc.ref} {doc.meta ? `· ${doc.meta}` : ''} {doc.date ? `· ${formatDate(doc.date)}` : ''}</div>
                            </div>
                            {doc.url && (
                              <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gold-700 font-bold hover:underline">
                                Open <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {dossierTab === 'activity' && (
                    <div className="space-y-1.5">
                      {(dossier.activityLogs || []).length === 0 ? <p className="text-imperial-500">No recorded activity events yet.</p> : (
                        dossier.activityLogs.map((al: any) => (
                          <div key={al.id} className="rounded-lg border border-ivory-200 p-2.5 flex flex-wrap justify-between gap-2">
                            <div>
                              <span className="font-mono font-bold text-imperial-950">{al.action}</span> · <span className="text-imperial-500">{al.entity}</span>
                              {al.ipAddress && <span className="ml-2 font-mono text-[10px] text-imperial-400">IP {al.ipAddress}</span>}
                              {al.details && <div className="text-[11px] text-imperial-600 mt-0.5 break-all">{al.details}</div>}
                            </div>
                            <div className="text-right space-y-1">
                              <StatusBadge status={al.status || 'SUCCESS'} />
                              <div className="text-[10px] text-imperial-400">{fmtDateTime(al.createdAt)}</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Database JSON Row Modal */}
      {dbRowModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-imperial-950 text-white">
              <span className="font-mono text-xs font-bold">Record Inspector — {dbTable}</span>
              <button type="button" onClick={() => setDbRowModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <pre className="p-5 overflow-auto text-[11px] font-mono bg-ivory-50 text-imperial-900">
              {JSON.stringify(dbRowModal, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
