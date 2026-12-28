'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { PortalShell, NavItem } from '@/components/PortalShell';
import {
  LayoutDashboard, Users, Building2, UserCog, BookOpen, ClipboardList,
  CreditCard, IdCard, HelpCircle, Trophy, Award, FileBadge, FileText,
  Bell, Image as ImageIcon, Globe, MessageSquare, LifeBuoy, Mail,
  BarChart3, Settings, ShieldCheck, CheckCircle2, Download, Plus, Trash2,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { AdminExamsPanel, AdminQuestionsPanel, AdminResultsPanel, AdminReportsPanel } from '@/components/admin/AdminSubPanels';
import { AdminCmsPanel } from '@/components/admin/AdminCmsPanel';
import { AdminSchoolRoster } from '@/components/admin/AdminSchoolRoster';
import { AdminMasterPanel } from '@/components/admin/AdminMasterPanel';
import { AdminMonetizationPanel } from '@/components/admin/AdminMonetizationPanel';
import { AdminAuthSettingsPanel } from '@/components/admin/AdminAuthSettingsPanel';
import { AdminSystemControlPanel } from '@/components/admin/AdminSystemControlPanel';
import { AdminMaintenancePanel } from '@/components/admin/AdminMaintenancePanel';
import { AdminAttendancePanel } from '@/components/admin/AdminAttendancePanel';
import { AdminSchoolLogoPanel } from '@/components/admin/AdminSchoolLogoPanel';
import { AdminPolicyAcceptancesPanel } from '@/components/admin/AdminPolicyAcceptancesPanel';
import { AdminStudentPhotoModal } from '@/components/admin/AdminStudentPhotoModal';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';

async function adminCall(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/manage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [tab, setTab] = useState('overview');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const requested = new URLSearchParams(window.location.search).get('tab');
      if (requested) setTab(requested);
    }
  }, []);
  const [overview, setOverview] = useState<any>(null);
  const [entityData, setEntityData] = useState<any>(null);
  const [entityTab, setEntityTab] = useState<string>('');
  const [tabLoading, setTabLoading] = useState(false);
  const [examsList, setExamsList] = useState<any[]>([]);
  const [admitList, setAdmitList] = useState<any[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string | null>(null);
  const [schoolSection, setSchoolSection] = useState<'APPROVED' | 'PENDING' | 'REJECTED'>('APPROVED');
  const [photoStudent, setPhotoStudent] = useState<any>(null);
  const [tempCred, setTempCred] = useState<{ email: string; name: string; tempPassword: string } | null>(null);
  const [quickForm, setQuickForm] = useState<Record<string, any>>({});

  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(null), 4000); };

  const loadOverview = useCallback(async (isRetry = false) => {
    try {
      const res = await fetch('/api/admin/overview', { cache: 'no-store' });
      if (res.status === 401) {
        if (!isRetry) {
          await new Promise((r) => setTimeout(r, 500));
          return loadOverview(true);
        }
        router.push('/login');
        return;
      }
      if (!res.ok) return;
      const json = await res.json();
      setOverview(json);
      const exRes = await fetch('/api/examinations?all=true', { cache: 'no-store' });
      if (exRes.ok) {
        const exJson = await exRes.json();
        setExamsList(exJson.examinations || []);
        if (exJson.examinations?.[0] && !selectedExamId) setSelectedExamId(exJson.examinations[0].id);
      }
    } catch {
      // Do not log out on transient network error
    }
  }, [router, selectedExamId]);

  const loadTab = useCallback(async (t: string) => {
    setSelectedSchoolId(null);
    setTabLoading(true);
    setEntityData(null);
    setEntityTab('');
    try {
      if (t === 'overview') {
        await loadOverview();
        setEntityTab('overview');
        return;
      }
      if (t === 'admit-cards') {
        const r = await fetch('/api/admin/admit-cards');
        const d = await r.json();
        setAdmitList(Array.isArray(d?.admitCards) ? d.admitCards : []);
        setEntityTab('admit-cards');
        return;
      }
      if (t === 'reports' || t === 'master' || t === 'monetization' || t === 'auth-settings' || t === 'system-control' || t === 'maintenance' || t === 'attendance' || t === 'branding' || t === 'policy-acceptances') {
        setEntityTab(t);
        return;
      }
      const r = await fetch(`/api/admin/manage?entity=${t}`);
      const d = await r.json();
      setEntityData(d || {});
      setEntityTab(t);
    } catch {
      setEntityData({ items: [] });
      setEntityTab(t);
    } finally {
      setTabLoading(false);
    }
  }, [loadOverview]);

  const isTabReady = entityTab === tab && !tabLoading;
  const safeItems = isTabReady && Array.isArray(entityData?.items) ? entityData.items : [];

  useEffect(() => { loadOverview(); }, [loadOverview]);
  useEffect(() => { loadTab(tab); }, [tab, loadTab]);

  const a = overview?.analytics || {};
  const navItems: NavItem[] = [
    ...(overview?.role === 'SUPER_ADMIN'
      ? [
          { id: 'system-control', label: 'System Control Center', icon: BarChart3 },
          { id: 'maintenance', label: 'Maintenance Mode', icon: Settings },
          { id: 'master', label: 'Master Control', icon: ShieldCheck },
          { id: 'auth-settings', label: 'Auth & Security', icon: UserCog },
          { id: 'monetization', label: 'Monetization (AdSense)', icon: CreditCard },
        ]
      : []),
    { id: 'overview', label: 'Analytics Overview', icon: LayoutDashboard },
    { id: 'students', label: 'Students', icon: Users, badge: a.totalStudents },
    { id: 'schools', label: 'Schools', icon: Building2, badge: a.pendingSchools || undefined },
    { id: 'branding', label: 'Dual Branding & Logos', icon: ShieldCheck },
    { id: 'users', label: 'All Users & Accounts', icon: UserCog },
    { id: 'examinations', label: 'Examinations', icon: BookOpen },
    { id: 'registrations', label: 'Registrations', icon: ClipboardList, badge: a.pendingApprovals || undefined },
    { id: 'payments', label: 'Payments & Refunds', icon: CreditCard },
    { id: 'admit-cards', label: 'Admit Cards', icon: IdCard },
    { id: 'attendance', label: 'Attendance', icon: CheckCircle2 },
    { id: 'questions', label: 'Question Bank', icon: HelpCircle },
    { id: 'results', label: 'Results & Rankings', icon: Trophy },
    { id: 'certificates', label: 'Certificates', icon: FileBadge },
    { id: 'awards', label: 'Awards & Hall of Fame', icon: Award },
    { id: 'resources', label: 'Syllabus & Papers', icon: FileText },
    { id: 'announcements', label: 'News & Announcements', icon: Bell },
    { id: 'gallery', label: 'Gallery', icon: ImageIcon },
    { id: 'cms', label: 'Website CMS', icon: Globe },
    { id: 'faqs', label: 'FAQs', icon: HelpCircle },
    { id: 'enquiries', label: 'Contact Enquiries', icon: MessageSquare, badge: a.newEnquiries || undefined },
    { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy, badge: a.openTickets || undefined },
    { id: 'notifications', label: 'Email & SMS Logs', icon: Mail },
    { id: 'reports', label: 'Reports & Exports', icon: BarChart3 },
    { id: 'settings', label: 'System Settings', icon: Settings },
    { id: 'audit', label: 'Audit Logs', icon: ShieldCheck },
    { id: 'policy-acceptances', label: 'Policy Acceptances', icon: ShieldCheck },
  ];

  return (
    <PortalShell
      portalLabel="Administration"
      userName="Council Administrator"
      userSubtitle={overview?.role || 'SUPER_ADMIN'}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
    >
      {toast && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {toast}
        </div>
      )}

      {/* 0. SYSTEM CONTROL CENTER (SUPER ADMIN ONLY) */}
      {tab === 'system-control' && overview?.role === 'SUPER_ADMIN' && (
        <AdminSystemControlPanel notify={notify} />
      )}

      {/* 0.1 WEBSITE MAINTENANCE MODE (SUPER ADMIN ONLY) */}
      {tab === 'maintenance' && overview?.role === 'SUPER_ADMIN' && (
        <AdminMaintenancePanel notify={notify} />
      )}

      {/* 0A. MASTER SUPER ADMIN CONTROL */}
      {tab === 'master' && overview?.role === 'SUPER_ADMIN' && (
        <AdminMasterPanel notify={notify} />
      )}

      {/* 0B. MONETIZATION -> GOOGLE ADSENSE (SUPER ADMIN ONLY) */}
      {tab === 'monetization' && overview?.role === 'SUPER_ADMIN' && (
        <AdminMonetizationPanel notify={notify} />
      )}

      {/* 0C. AUTHENTICATION & SECURITY (SUPER ADMIN ONLY) */}
      {tab === 'auth-settings' && overview?.role === 'SUPER_ADMIN' && (
        <AdminAuthSettingsPanel notify={notify} />
      )}

      {/* 0D. ATTENDANCE MANAGEMENT */}
      {tab === 'attendance' && (
        <AdminAttendancePanel notify={notify} />
      )}

      {/* 0E. SCHOOL-WISE AUTOMATIC DUAL BRANDING & LOGOS */}
      {tab === 'branding' && (
        <AdminSchoolLogoPanel notify={notify} />
      )}

      {/* 0F. MANDATORY POLICY ACCEPTANCE RECORDS */}
      {tab === 'policy-acceptances' && (
        <AdminPolicyAcceptancesPanel />
      )}

      {/* 1. ANALYTICS OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total Registrations', val: a.totalRegistrations },
              { label: 'Total Students', val: a.totalStudents },
              { label: 'Total Schools', val: a.totalSchools },
              { label: 'Total Revenue', val: formatCurrency(a.totalRevenue) },
              { label: 'Certificates Issued', val: a.certificatesGenerated },
              { label: 'Active Exams', val: a.totalExaminations },
              { label: 'Paid Transactions', val: a.successfulPayments },
              { label: 'Pending Payments', val: a.pendingPayments },
              { label: 'Pending Approvals', val: a.pendingApprovals + a.pendingSchools },
              { label: 'Published Results', val: a.publishedResults },
            ].map((k) => (
              <div key={k.label} className="card p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-imperial-500">{k.label}</div>
                <div className="font-serif text-3xl font-bold text-imperial-950 mt-1">{k.val}</div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card">
              <h3 className="font-serif text-xl font-bold mb-4">Registrations by Examination</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.examsBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D5" />
                    <XAxis dataKey="name" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="registrations" fill="#0B1730" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="results" fill="#C59B38" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="card">
              <h3 className="font-serif text-xl font-bold mb-4">Students by Class</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={overview.classStats}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D5" />
                    <XAxis dataKey="classLevel" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="students" fill="#C59B38" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="card overflow-x-auto p-0">
            <div className="p-4 font-serif text-xl font-bold border-b border-ivory-200">Recent Registrations</div>
            <table className="w-full text-sm text-left">
              <thead className="bg-ivory-200 text-xs uppercase text-imperial-700"><tr><th className="px-4 py-2.5">Reg. No.</th><th className="px-4 py-2.5">Student</th><th className="px-4 py-2.5">Examination</th><th className="px-4 py-2.5">Fee</th><th className="px-4 py-2.5">Payment</th><th className="px-4 py-2.5">Status</th></tr></thead>
              <tbody className="divide-y divide-ivory-200">
                {(overview.recentRegistrations || []).map((r: any) => (
                  <tr key={r.id}><td className="px-4 py-2.5 font-mono text-xs">{r.regNumber}</td><td className="px-4 py-2.5 font-medium">{r.student?.fullName || '-'}</td><td className="px-4 py-2.5">{r.examination?.shortTitle || '-'}</td><td className="px-4 py-2.5">{formatCurrency(r.finalFee)}</td><td className="px-4 py-2.5"><span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-amber'}>{r.paymentStatus}</span></td><td className="px-4 py-2.5"><span className="badge-navy">{r.status}</span></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab !== 'overview' && tab !== 'reports' && !isTabReady && (
        <div className="card text-center py-12 text-sm text-imperial-500">Loading {tab.replace('-', ' ')} data…</div>
      )}

      {tab === 'examinations' && isTabReady && <AdminExamsPanel items={safeItems} onRefresh={() => loadTab('examinations')} notify={notify} />}
      {tab === 'questions' && isTabReady && <AdminQuestionsPanel items={safeItems} exams={examsList} onRefresh={() => loadTab('questions')} notify={notify} />}
      {tab === 'results' && isTabReady && <AdminResultsPanel items={safeItems} exams={examsList} onRefresh={() => loadTab('results')} notify={notify} />}
      {tab === 'reports' && <AdminReportsPanel />}

      {/* STUDENTS WITH CENTRALIZED PHOTOGRAPH + SUPER ADMIN DISCIPLINE CONTROL */}
      {tab === 'students' && isTabReady && (
        <div className="card overflow-x-auto p-0">
          {photoStudent && (
            <AdminStudentPhotoModal
              student={photoStudent}
              onClose={() => setPhotoStudent(null)}
              onUpdated={() => loadTab('students')}
              notify={notify}
            />
          )}
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Photo</th><th className="px-4 py-3">Student ID</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Class</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {safeItems.map((s: any) => {
                const active = s.user?.isActive !== false;
                return (
                  <tr key={s.id}>
                    <td className="px-4 py-2">
                      <StudentPhotoAvatar
                        studentUid={s.studentUid}
                        hasPhoto={Boolean(s.hasPhoto ?? s.photoUrl)}
                        photoUpdatedAt={s.photoUpdatedAt}
                        photoStatus={s.photoStatus}
                        name={s.fullName}
                        size="sm"
                        showStatus
                      />
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-xs text-imperial-950">{s.studentUid}</td>
                    <td className="px-4 py-3 font-semibold">{s.fullName}</td>
                    <td className="px-4 py-3">C{s.currentClass}-{s.section}</td>
                    <td className="px-4 py-3 text-xs">{s.schoolName}</td>
                    <td className="px-4 py-3 text-xs">{s.user?.email}</td>
                    <td className="px-4 py-3"><span className={active ? 'badge-emerald' : 'badge-rose'}>{active ? 'ACTIVE' : 'BLOCKED'}</span></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => setPhotoStudent(s)}
                        className="text-xs font-bold text-gold-700 hover:underline"
                      >
                        Manage Photo
                      </button>
                      {overview?.role === 'SUPER_ADMIN' ? (
                        active ? (
                          <button
                            onClick={async () => {
                              const reason = window.prompt(`Reason for blocking ${s.fullName} (${s.studentUid}):`, 'Disciplinary violation');
                              if (!reason) return;
                              const r = await adminCall({ entity: 'students', action: 'block', id: s.id, data: { reason } });
                              if (r.success) { notify(`Student ${s.studentUid} blocked from portal.`); loadTab('students'); }
                              else notify(r.error || 'Failed');
                            }}
                            className="text-xs font-bold text-rose-700 hover:underline"
                          >
                            Block Student
                          </button>
                        ) : (
                          <button
                            onClick={async () => {
                              const r = await adminCall({ entity: 'students', action: 'unblock', id: s.id });
                              if (r.success) { notify(`Student ${s.studentUid} unblocked.`); loadTab('students'); }
                              else notify(r.error || 'Failed');
                            }}
                            className="text-xs font-bold text-emerald-700 hover:underline"
                          >
                            Unblock
                          </button>
                        )
                      ) : (
                        <span className="text-xs text-imperial-400">Super Admin Only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* SCHOOLS: SEPARATED INTO REGISTERED / PENDING FOR APPROVAL / REJECTED */}
      {tab === 'schools' && isTabReady && (
        selectedSchoolId ? (
          <AdminSchoolRoster
            schoolId={selectedSchoolId}
            role={overview?.role || ''}
            onBack={() => { setSelectedSchoolId(null); loadTab('schools'); }}
            notify={notify}
          />
        ) : (() => {
          const allSchools = (entityData?.items || []) as any[];
          const approvedSchools = allSchools.filter((s) => s.status === 'APPROVED');
          const pendingSchoolsList = allSchools.filter((s) => s.status === 'PENDING');
          const rejectedSchools = allSchools.filter((s) => s.status === 'REJECTED' || s.status === 'SUSPENDED');
          const shownSchools =
            schoolSection === 'APPROVED'
              ? approvedSchools
              : schoolSection === 'PENDING'
              ? pendingSchoolsList
              : rejectedSchools;

          return (
            <div className="space-y-4">
              {/* Sub-section Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSchoolSection('APPROVED')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold border transition ${
                    schoolSection === 'APPROVED'
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                      : 'bg-white text-imperial-800 border-ivory-300 hover:border-emerald-400'
                  }`}
                >
                  Registered Schools
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${schoolSection === 'APPROVED' ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                    {approvedSchools.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSchoolSection('PENDING')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold border transition ${
                    schoolSection === 'PENDING'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                      : 'bg-white text-imperial-800 border-ivory-300 hover:border-amber-400'
                  }`}
                >
                  Pending for Approval
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${schoolSection === 'PENDING' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'}`}>
                    {pendingSchoolsList.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSchoolSection('REJECTED')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold border transition ${
                    schoolSection === 'REJECTED'
                      ? 'bg-rose-700 text-white border-rose-700 shadow-sm'
                      : 'bg-white text-imperial-800 border-ivory-300 hover:border-rose-400'
                  }`}
                >
                  Rejected / Suspended
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${schoolSection === 'REJECTED' ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-800'}`}>
                    {rejectedSchools.length}
                  </span>
                </button>
              </div>

              <div className="card overflow-x-auto p-0">
                <div className="px-5 py-3.5 border-b border-ivory-200 flex flex-wrap items-center justify-between gap-2 bg-ivory-100/60">
                  <div className="text-xs font-semibold text-imperial-700">
                    {schoolSection === 'APPROVED' && 'Approved Registered Schools — click any school to manage its students, marks, teachers, and certificates.'}
                    {schoolSection === 'PENDING' && 'Schools awaiting verification — only the Super Admin can approve or reject these applications.'}
                    {schoolSection === 'REJECTED' && 'Rejected or suspended school applications — Super Admin may re-approve anytime.'}
                  </div>
                  <span className="badge-gold">Evaluation Team &amp; Super Admin Only</span>
                </div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">School</th><th className="px-4 py-3">Students</th><th className="px-4 py-3">Board</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
                  <tbody className="divide-y divide-ivory-200">
                    {shownSchools.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-imperial-500">
                          No schools in this section right now.
                        </td>
                      </tr>
                    ) : shownSchools.map((s: any) => (
                      <tr key={s.id} className="hover:bg-gold-50/40 transition">
                        <td className="px-4 py-3 font-mono text-xs">{s.schoolCode}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedSchoolId(s.id)}
                            className="text-left group"
                          >
                            <b className="text-imperial-950 group-hover:text-gold-700 underline-offset-2 group-hover:underline">{s.schoolName}</b>
                            <br />
                            <span className="text-xs text-imperial-500">{s.principalName} • {s.city}, {s.state}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {s._count?.students ?? 0} students<br />
                          <span className="text-imperial-400 font-normal">{s._count?.registrations ?? 0} forms</span>
                        </td>
                        <td className="px-4 py-3 text-xs">{s.schoolBoard}</td>
                        <td className="px-4 py-3"><span className={s.status === 'APPROVED' ? 'badge-emerald' : s.status === 'REJECTED' || s.status === 'SUSPENDED' ? 'badge-rose' : 'badge-amber'}>{s.status}</span></td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedSchoolId(s.id)}
                            className="inline-flex items-center rounded-lg bg-imperial-900 px-2.5 py-1.5 text-xs font-semibold text-ivory-50 hover:bg-imperial-800"
                          >
                            View Students
                          </button>
                          {overview?.role === 'SUPER_ADMIN' ? (
                            <>
                              {s.status !== 'APPROVED' && (
                                <button
                                  onClick={async () => {
                                    const r = await adminCall({ entity: 'schools', action: 'approve', id: s.id });
                                    if (r.success) {
                                      notify('School approved & confirmation email dispatched!');
                                      setSchoolSection('APPROVED');
                                      await loadOverview();
                                      await loadTab('schools');
                                    } else notify(r.error || 'Error');
                                  }}
                                  className="text-xs font-bold text-emerald-700 hover:underline"
                                >
                                  Approve
                                </button>
                              )}
                              {s.status !== 'REJECTED' && (
                                <button
                                  onClick={async () => {
                                    const r = await adminCall({ entity: 'schools', action: 'reject', id: s.id });
                                    if (r.success) {
                                      notify('School rejected.');
                                      await loadOverview();
                                      await loadTab('schools');
                                    } else notify(r.error || 'Error');
                                  }}
                                  className="text-xs font-bold text-rose-700 hover:underline"
                                >
                                  Reject
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="badge-amber">Super Admin Only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()
      )}

      {/* REGISTRATIONS APPROVAL / HOLD / REJECT */}
      {tab === 'registrations' && isTabReady && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Reg. No.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Payment</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Workflow</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {(entityData?.items || []).map((r: any) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono text-xs">{r.regNumber}</td>
                  <td className="px-4 py-3 text-xs"><b>{r.student?.fullName}</b><br />{r.student?.schoolName}</td>
                  <td className="px-4 py-3 text-xs">{r.examination?.shortTitle}</td>
                  <td className="px-4 py-3"><span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-amber'}>{r.paymentStatus}</span></td>
                  <td className="px-4 py-3"><span className="badge-navy">{r.status}</span></td>
                  <td className="px-4 py-3 text-right space-x-2 text-xs font-bold">
                    <button onClick={async () => { await adminCall({ entity: 'registrations', action: 'status', id: r.id, data: { status: 'APPROVED' } }); notify('Approved'); loadTab('registrations'); }} className="text-emerald-700 hover:underline">Approve</button>
                    <button onClick={async () => { await adminCall({ entity: 'registrations', action: 'status', id: r.id, data: { status: 'HOLD' } }); notify('Put on hold'); loadTab('registrations'); }} className="text-amber-700 hover:underline">Hold</button>
                    <button onClick={async () => { await adminCall({ entity: 'registrations', action: 'status', id: r.id, data: { status: 'REJECTED' } }); notify('Rejected'); loadTab('registrations'); }} className="text-rose-700 hover:underline">Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* PAYMENTS & REFUNDS */}
      {tab === 'payments' && isTabReady && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Order Ref</th><th className="px-4 py-3">Payer</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Gateway / Method</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {(entityData?.items || []).map((p: any) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.orderRef}<br /><span className="text-imperial-400">{p.transactionRef || '-'}</span></td>
                  <td className="px-4 py-3 text-xs"><b>{p.payerName}</b><br />{p.payerEmail}</td>
                  <td className="px-4 py-3 font-bold">{formatCurrency(p.amount)}</td>
                  <td className="px-4 py-3 text-xs">{p.gateway} / {p.method || '-'}</td>
                  <td className="px-4 py-3"><span className={p.status === 'SUCCESS' ? 'badge-emerald' : p.status === 'REFUNDED' ? 'badge-navy' : 'badge-rose'}>{p.status}</span></td>
                  <td className="px-4 py-3 text-right">
                    {p.status === 'SUCCESS' && <button onClick={async () => { const reason = window.prompt('Refund reason:'); if (!reason) return; await adminCall({ entity: 'payments', action: 'refund', id: p.id, data: { refundAmount: p.amount, reason } }); notify('Refund recorded.'); loadTab('payments'); }} className="text-xs font-bold text-rose-700 hover:underline">Refund</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ADMIT CARDS */}
      {tab === 'admit-cards' && isTabReady && (
        <div className="space-y-5">
          <div className="card flex flex-wrap items-center gap-3">
            <select className="input max-w-sm" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
              {examsList.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
            </select>
            <button onClick={async () => { const r = await fetch('/api/admin/admit-cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'generate_bulk', examinationId: selectedExamId, publish: true }) }); const d = await r.json(); notify(`Generated and published ${d.created} new Admit ${d.created === 1 ? 'Card' : 'Cards'}.`); loadTab('admit-cards'); }} className="btn-gold text-xs">Auto-Assign Roll Numbers &amp; Publish</button>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Roll No.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Centre</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">PDF</th></tr></thead>
              <tbody className="divide-y divide-ivory-200">
                {admitList.map((ac: any) => (
                  <tr key={ac.id}><td className="px-4 py-3 font-mono font-bold text-xs">{ac.rollNumber}</td><td className="px-4 py-3 text-xs">{ac.student?.fullName || '-'}</td><td className="px-4 py-3 text-xs">{ac.examination?.shortTitle || '-'}</td><td className="px-4 py-3 text-xs">{ac.centre?.city || 'Online'}</td><td className="px-4 py-3"><span className={ac.published ? 'badge-emerald' : 'badge-amber'}>{ac.published ? 'PUBLISHED' : 'HIDDEN'}</span></td><td className="px-4 py-3 text-right"><a href={`/api/admit-cards/${ac.id}/pdf`} className="text-xs font-bold text-gold-700 hover:underline">PDF</a></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CERTIFICATES */}
      {tab === 'certificates' && isTabReady && (
        <div className="space-y-5">
          <div className="card flex flex-wrap items-center gap-3">
            <select className="input max-w-sm" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
              {examsList.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
            </select>
            <button onClick={async () => { const d = await adminCall({ entity: 'certificates', action: 'bulk_issue', data: { examinationId: selectedExamId } }); notify(`Issued ${d.issued || 0} ${(d.issued || 0) === 1 ? 'certificate' : 'certificates'}.`); loadTab('certificates'); }} className="btn-gold text-xs">Bulk Issue from Published Results</button>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Verify Code</th><th className="px-4 py-3">Recipient</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-ivory-200">
                {(entityData?.items || []).map((c: any) => (
                  <tr key={c.id}><td className="px-4 py-3 font-mono text-xs">{c.verificationCode}</td><td className="px-4 py-3 font-semibold text-xs">{c.recipientName}</td><td className="px-4 py-3"><span className="badge-gold">{c.category}</span></td><td className="px-4 py-3"><span className={c.revoked ? 'badge-rose' : 'badge-emerald'}>{c.revoked ? 'REVOKED' : 'VALID'}</span></td><td className="px-4 py-3 text-right space-x-2 text-xs font-bold"><a href={`/api/certificates/${c.id}/pdf`} className="text-imperial-700 hover:underline">PDF</a>{!c.revoked && <button onClick={async () => { await adminCall({ entity: 'certificates', action: 'revoke', id: c.id, data: { reason: 'Admin revoked' } }); loadTab('certificates'); notify('Revoked'); }} className="text-rose-700 hover:underline">Revoke</button>}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AWARDS */}
      {tab === 'awards' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'awards', action: 'create', data: { ...quickForm, approved: true, featured: true } }); notify('Award published!'); setQuickForm({}); loadTab('awards'); }} className="card grid sm:grid-cols-3 gap-3">
            <input required className="input" placeholder="Award Title" value={quickForm.title || ''} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} />
            <input required className="input" placeholder="Student / School Name" value={quickForm.studentName || ''} onChange={(e) => setQuickForm({ ...quickForm, studentName: e.target.value })} />
            <input required className="input" placeholder="School Name" value={quickForm.schoolName || ''} onChange={(e) => setQuickForm({ ...quickForm, schoolName: e.target.value })} />
            <input required className="input" placeholder="Rank (e.g. National Rank 1)" value={quickForm.rank || ''} onChange={(e) => setQuickForm({ ...quickForm, rank: e.target.value })} />
            <input className="input" placeholder="Examination" value={quickForm.examinationName || ''} onChange={(e) => setQuickForm({ ...quickForm, examinationName: e.target.value })} />
            <button type="submit" className="btn-gold"><Plus className="h-4 w-4" /> Publish Award</button>
          </form>
          <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((aw: any) => <div key={aw.id} className="py-3 flex justify-between items-center text-sm"><div><b>{aw.studentName}</b> — {aw.title} ({aw.rank})<br /><span className="text-xs text-imperial-500">{aw.schoolName}</span></div><button onClick={async () => { await adminCall({ entity: 'awards', action: 'delete', id: aw.id }); loadTab('awards'); }} className="text-rose-600"><Trash2 className="h-4 w-4" /></button></div>)}</div>
        </div>
      )}

      {/* RESOURCES / ANNOUNCEMENTS / GALLERY / FAQS */}
      {tab === 'announcements' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'announcements', action: 'create', data: { ...quickForm, important: true } }); notify('Announcement published!'); setQuickForm({}); loadTab('announcements'); }} className="card space-y-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <input required className="input sm:col-span-2" placeholder="Notice Title" value={quickForm.title || ''} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} />
              <select className="input" value={quickForm.category || 'EXAM'} onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })}><option>EXAM</option><option>RESULT</option><option>AWARD</option><option>SCHEDULE</option><option>GENERAL</option></select>
            </div>
            <input required className="input" placeholder="Short summary" value={quickForm.summary || ''} onChange={(e) => setQuickForm({ ...quickForm, summary: e.target.value })} />
            <textarea className="input" rows={3} placeholder="Full notice content" value={quickForm.content || ''} onChange={(e) => setQuickForm({ ...quickForm, content: e.target.value })} />
            <button type="submit" className="btn-gold">Publish Announcement</button>
          </form>
          <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((an: any) => <div key={an.id} className="py-3 flex justify-between items-center text-sm"><div><span className="badge-navy mr-2">{an.category}</span><b>{an.title}</b></div><button onClick={async () => { await adminCall({ entity: 'announcements', action: 'delete', id: an.id }); loadTab('announcements'); }} className="text-rose-600"><Trash2 className="h-4 w-4" /></button></div>)}</div>
        </div>
      )}

      {tab === 'resources' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'resources', action: 'create', data: quickForm }); notify('Resource published!'); setQuickForm({}); loadTab('resources'); }} className="card grid sm:grid-cols-3 gap-3">
            <input required className="input sm:col-span-2" placeholder="Resource Title" value={quickForm.title || ''} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} />
            <select className="input" value={quickForm.category || 'SAMPLE_PAPER'} onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })}><option>SYLLABUS</option><option>SAMPLE_PAPER</option><option>PRACTICE_SET</option><option>PREVIOUS_PAPER</option><option>ANSWER_KEY</option><option>GUIDELINE</option></select>
            <input className="input" placeholder="Subject" value={quickForm.subject || ''} onChange={(e) => setQuickForm({ ...quickForm, subject: e.target.value })} />
            <input className="input" placeholder="Class (e.g. 8)" value={quickForm.classLevel || ''} onChange={(e) => setQuickForm({ ...quickForm, classLevel: e.target.value })} />
            <button type="submit" className="btn-gold">Add Resource</button>
          </form>
          <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((r: any) => <div key={r.id} className="py-3 flex justify-between items-center text-sm"><div><span className="badge-navy mr-2">{r.category}</span><b>{r.title}</b> <span className="text-xs text-imperial-400">({r.downloads} downloads)</span></div><button onClick={async () => { await adminCall({ entity: 'resources', action: 'delete', id: r.id }); loadTab('resources'); }} className="text-rose-600"><Trash2 className="h-4 w-4" /></button></div>)}</div>
        </div>
      )}

      {tab === 'gallery' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'gallery', action: 'create', data: quickForm }); notify('Gallery item added!'); setQuickForm({}); loadTab('gallery'); }} className="card grid sm:grid-cols-3 gap-3">
            <input required className="input" placeholder="Title" value={quickForm.title || ''} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} />
            <input className="input" placeholder="Image URL (or /images/gallery-ceremony.svg)" value={quickForm.imageUrl || ''} onChange={(e) => setQuickForm({ ...quickForm, imageUrl: e.target.value })} />
            <button type="submit" className="btn-gold">Add Gallery Item</button>
          </form>
          <div className="grid sm:grid-cols-3 gap-4">{(entityData?.items || []).map((g: any) => <div key={g.id} className="card p-3 space-y-2"><img src={g.imageUrl} alt={g.title} className="h-32 w-full object-cover rounded-lg bg-imperial-950" /><div className="flex justify-between items-center text-xs"><b>{g.title}</b><button onClick={async () => { await adminCall({ entity: 'gallery', action: 'delete', id: g.id }); loadTab('gallery'); }} className="text-rose-600"><Trash2 className="h-4 w-4" /></button></div></div>)}</div>
        </div>
      )}

      {tab === 'cms' && isTabReady && (
        <AdminCmsPanel
          pages={safeItems}
          role={overview?.role || ''}
          onRefresh={() => loadTab('cms')}
          notify={notify}
        />
      )}

      {tab === 'faqs' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'faqs', action: 'create', data: quickForm }); notify('FAQ created!'); setQuickForm({}); loadTab('faqs'); }} className="card space-y-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <input className="input" placeholder="Category" value={quickForm.category || 'General'} onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })} />
              <input required className="input sm:col-span-2" placeholder="Question" value={quickForm.question || ''} onChange={(e) => setQuickForm({ ...quickForm, question: e.target.value })} />
            </div>
            <textarea required className="input" rows={2} placeholder="Answer" value={quickForm.answer || ''} onChange={(e) => setQuickForm({ ...quickForm, answer: e.target.value })} />
            <button type="submit" className="btn-gold">Add FAQ</button>
          </form>
          <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((f: any) => <div key={f.id} className="py-3 flex justify-between text-sm"><div><b>{f.question}</b><p className="text-xs text-imperial-500">{f.answer}</p></div><button onClick={async () => { await adminCall({ entity: 'faqs', action: 'delete', id: f.id }); loadTab('faqs'); }} className="text-rose-600"><Trash2 className="h-4 w-4" /></button></div>)}</div>
        </div>
      )}

      {tab === 'enquiries' && isTabReady && (
        <div className="space-y-3">{(entityData?.items || []).map((eq: any) => <div key={eq.id} className="card space-y-2"><div className="flex justify-between text-xs"><b>{eq.name} ({eq.email})</b><span className="badge-navy">{eq.status}</span></div><div className="font-bold text-sm">{eq.subject}</div><p className="text-xs text-imperial-600">{eq.message}</p><button onClick={async () => { const reply = window.prompt('Enter reply:'); if (!reply) return; await adminCall({ entity: 'enquiries', action: 'reply', id: eq.id, data: { reply, status: 'RESOLVED' } }); notify('Enquiry resolved.'); loadTab('enquiries'); }} className="btn-outline py-1 px-3 text-xs">Reply &amp; Resolve</button></div>)}</div>
      )}

      {tab === 'tickets' && isTabReady && (
        <div className="space-y-3">{(entityData?.items || []).map((t: any) => <div key={t.id} className="card space-y-2"><div className="flex justify-between text-xs"><b className="font-mono">{t.ticketNumber} • {t.name}</b><span className="badge-gold">{t.status}</span></div><div className="font-bold text-sm">{t.subject}</div><p className="text-xs text-imperial-600">{t.message}</p>{t.replies?.map((rp: any) => <div key={rp.id} className="rounded bg-ivory-100 p-2 text-xs"><b>{rp.senderName}:</b> {rp.message}</div>)}<button onClick={async () => { const message = window.prompt('Reply message:'); if (!message) return; await adminCall({ entity: 'tickets', action: 'reply', id: t.id, data: { message, status: 'RESOLVED' } }); notify('Reply sent!'); loadTab('tickets'); }} className="btn-primary py-1 px-3 text-xs">Send Reply</button></div>)}</div>
      )}

      {tab === 'notifications' && isTabReady && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="card space-y-3"><h3 className="font-serif text-xl font-bold">Templates</h3>{(entityData?.templates || []).map((nt: any) => <div key={nt.id} className="rounded-lg bg-ivory-100 p-3 text-xs"><div className="flex justify-between"><b>{nt.code}</b><span className="badge-navy">{nt.channel}</span></div><div className="text-imperial-600 mt-1">{nt.subject || nt.name}</div></div>)}</div>
          <div className="card space-y-3"><h3 className="font-serif text-xl font-bold">Recent Dispatch Logs</h3>{(entityData?.logs || []).map((lg: any) => <div key={lg.id} className="rounded-lg border border-ivory-200 p-3 text-xs"><div className="flex justify-between"><b>{lg.recipient}</b><span className={lg.status === 'SENT' ? 'badge-emerald' : 'badge-amber'}>{lg.status}</span></div><div className="text-imperial-500 mt-0.5">{lg.channel} • {lg.subject || lg.message.slice(0, 50)}</div></div>)}</div>
        </div>
      )}

      {tab === 'users' && isTabReady && (
        <div className="space-y-5">
          <div className="rounded-xl border border-gold-300 bg-gold-50/50 px-4 py-3 text-xs text-imperial-800">
            <b>Security Notice:</b> All user passwords are stored using one-way <b>bcrypt hashing</b> (never plaintext) to protect minor &amp; institutional accounts. Super Admin can inspect every account’s login ID, linked Student/School code, status, last login, lockout state, and securely <b>Generate Temp Password</b>, <b>Reset Password</b>, <b>Unlock</b>, or <b>Block</b> any account anytime.
          </div>
          {tempCred && (
            <div className="card border-2 border-emerald-400 bg-emerald-50/60 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <span className="badge-emerald">ONE-TIME TEMPORARY PASSWORD GENERATED</span>
                <div className="text-sm font-bold text-imperial-950">{tempCred.name} ({tempCred.email})</div>
                <div className="font-mono text-base font-bold bg-white border border-emerald-300 px-3 py-1.5 rounded-lg inline-block select-all text-imperial-950">
                  {tempCred.tempPassword}
                </div>
                <div className="text-[11px] text-emerald-900">Copy and share this securely now — it is hashed in the database and will not be shown again after closing.</div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { navigator.clipboard?.writeText(tempCred.tempPassword); notify('Temporary password copied!'); }}
                  className="btn-primary py-2 px-4 text-xs"
                >
                  Copy Password
                </button>
                <button type="button" onClick={() => setTempCred(null)} className="btn-outline py-2 px-3 text-xs">Close</button>
              </div>
            </div>
          )}
          {overview?.role === 'SUPER_ADMIN' && (
            <form onSubmit={async (e) => { e.preventDefault(); const r = await adminCall({ entity: 'users', action: 'create', data: quickForm }); if (r.success) { notify('Staff user created & assigned!'); if (r.generatedPassword && r.item) { setTempCred({ email: r.item.email, name: r.item.name, tempPassword: r.generatedPassword }); } setQuickForm({}); loadTab('users'); } else notify(r.error || 'Error creating staff user'); }} className="card grid sm:grid-cols-5 gap-3">
              <input required className="input" placeholder="Full Name" value={quickForm.name || ''} onChange={(e) => setQuickForm({ ...quickForm, name: e.target.value })} />
              <input required type="email" className="input" placeholder="Email" value={quickForm.email || ''} onChange={(e) => setQuickForm({ ...quickForm, email: e.target.value })} />
              <input className="input" type="password" placeholder="Initial Password (min 8)" value={quickForm.password || ''} onChange={(e) => setQuickForm({ ...quickForm, password: e.target.value })} />
              <select className="input" value={quickForm.role || 'EXAM_MANAGER'} onChange={(e) => setQuickForm({ ...quickForm, role: e.target.value })}><option>SUPER_ADMIN</option><option>ADMIN</option><option>EXAM_MANAGER</option><option>TEACHER</option></select>
              <button type="submit" className="btn-gold text-xs">Add Staff User</button>
            </form>
          )}
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="px-4 py-3">User &amp; Login ID</th>
                  <th className="px-4 py-3">Role / Linked Code</th>
                  <th className="px-4 py-3">Password Security</th>
                  <th className="px-4 py-3">Last Login / Updated</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Super Admin Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {safeItems.map((u: any) => {
                  const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
                  return (
                    <tr key={u.id} className="hover:bg-ivory-100/60">
                      <td className="px-4 py-3">
                        <div className="font-bold text-imperial-950">{u.name}</div>
                        <div className="font-mono text-imperial-700">{u.email}</div>
                        {u.mobile && <div className="text-imperial-400">Mobile: {u.mobile}</div>}
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        <span className="badge-navy">{u.role}</span>
                        {u.studentProfile?.studentUid && <div className="font-mono text-[11px] font-bold text-gold-700">{u.studentProfile.studentUid}</div>}
                        {u.school?.schoolCode && <div className="font-mono text-[11px] font-bold text-emerald-700">{u.school.schoolCode}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="badge-emerald">Bcrypt Hashed</span>
                        {u.failedLoginCount > 0 && <div className="text-rose-600 mt-0.5">{u.failedLoginCount} failed tries</div>}
                      </td>
                      <td className="px-4 py-3 text-imperial-600">
                        <div>Login: {u.lastLoginAt ? formatDate(u.lastLoginAt) : 'Never'}</div>
                        <div className="text-[11px] text-imperial-400">Updated: {formatDate(u.updatedAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={u.isActive ? (locked ? 'badge-amber' : 'badge-emerald') : 'badge-rose'}>
                          {!u.isActive ? 'BLOCKED' : locked ? 'LOCKED' : 'ACTIVE'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap font-bold">
                        {overview?.role === 'SUPER_ADMIN' ? (
                          <>
                            <button
                              onClick={async () => {
                                const r = await adminCall({ entity: 'users', action: 'generate_temp_password', id: u.id });
                                if (r.success && r.tempPassword) {
                                  setTempCred({ email: r.email, name: r.name, tempPassword: r.tempPassword });
                                  notify(`Temporary password generated for ${r.email}.`);
                                  loadTab('users');
                                } else notify(r.error || 'Failed.');
                              }}
                              className="text-gold-700 hover:underline"
                            >
                              Temp Password
                            </button>
                            <button
                              onClick={async () => {
                                const pw = window.prompt(`Enter new password (min 8 chars) for ${u.email}:`);
                                if (!pw) return;
                                const r = await adminCall({ entity: 'users', action: 'reset_password', id: u.id, data: { newPassword: pw } });
                                if (r.success) { notify(`Password reset securely for ${u.email}.`); loadTab('users'); }
                                else notify(r.error || 'Reset failed.');
                              }}
                              className="text-imperial-700 hover:underline"
                            >
                              Reset Password
                            </button>
                            {locked && (
                              <button
                                onClick={async () => { await adminCall({ entity: 'users', action: 'unlock', id: u.id }); notify('Account unlocked.'); loadTab('users'); }}
                                className="text-amber-700 hover:underline"
                              >
                                Unlock
                              </button>
                            )}
                            {u.role !== 'SUPER_ADMIN' && (
                              <button
                                onClick={async () => { await adminCall({ entity: 'users', action: 'toggle_active', id: u.id, data: { isActive: !u.isActive } }); notify(u.isActive ? 'User blocked.' : 'User unblocked.'); loadTab('users'); }}
                                className={u.isActive ? 'text-rose-700 hover:underline' : 'text-emerald-700 hover:underline'}
                              >
                                {u.isActive ? 'Block' : 'Unblock'}
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="text-imperial-400">Super Admin Only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'settings' && isTabReady && (
        <div className="space-y-6">
          {/* Live Integration Readiness */}
          {entityData?.integrations && (
            <div className="card border-gold-300 bg-gradient-to-br from-white to-gold-50/30 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-serif text-xl font-bold text-imperial-950">Live Integration &amp; Production Readiness</h3>
                  <p className="text-xs text-imperial-600">Configure missing keys inside <code>.env</code> and restart the server to activate live external gateways.</p>
                </div>
                <button
                  onClick={async () => {
                    const to = window.prompt('Send test email to:', entityData.integrations.smtpFrom?.match(/<([^>]+)>/)?.[1] || 'info@theimperialexpress.com');
                    if (!to) return;
                    const res = await adminCall({ entity: 'notifications', action: 'test_email', data: { to } });
                    notify(res.delivered ? `Test email sent to ${to}!` : `Status: ${res.status} — configure SMTP_* in .env for live inbox delivery.`);
                  }}
                  className="btn-outline py-1.5 px-3 text-xs"
                >
                  <Mail className="h-3.5 w-3.5" /> Send Test Email
                </button>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {[
                  { label: 'Razorpay Payments', ok: entityData.integrations.razorpayConfigured, hint: 'RAZORPAY_KEY_ID & SECRET' },
                  { label: 'Razorpay Webhook', ok: entityData.integrations.webhookConfigured, hint: 'RAZORPAY_WEBHOOK_SECRET' },
                  { label: 'SMTP Email Delivery', ok: entityData.integrations.smtpConfigured, hint: 'SMTP_HOST, USER, PASS' },
                  { label: 'SMS Gateway', ok: entityData.integrations.smsConfigured, hint: 'SMS_PROVIDER & API_KEY' },
                  { label: 'JWT Signing Secret', ok: entityData.integrations.jwtStrong, hint: 'JWT_SECRET (32+ chars)' },
                  { label: `Database (${entityData.integrations.databaseMode})`, ok: true, hint: 'Active connection' },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-ivory-300 bg-white p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-imperial-950">{item.label}</div>
                      <div className="text-[11px] text-imperial-500">{item.hint}</div>
                    </div>
                    <span className={item.ok ? 'badge-emerald' : 'badge-amber'}>{item.ok ? 'LIVE' : 'ENV REQ'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick Dual Registration Mode Toggles */}
          <div className="card space-y-3">
            <h3 className="font-serif text-xl font-bold">Registration Modes &amp; System Settings</h3>
            <div className="grid sm:grid-cols-3 gap-3 pb-3 border-b border-ivory-200">
              {['allow_individual_registration', 'allow_school_bulk_registration', 'coupons_enabled'].map((key) => {
                const st = (entityData?.settings || []).find((x: any) => x.key === key);
                const enabled = st?.value !== 'false';
                return (
                  <button
                    key={key}
                    onClick={async () => {
                      await adminCall({ entity: 'settings', action: 'update_setting', data: { key, value: enabled ? 'false' : 'true' } });
                      notify(`${key} set to ${enabled ? 'false' : 'true'}`);
                      loadTab('settings');
                    }}
                    className={`rounded-xl border p-3 text-left transition ${enabled ? 'border-emerald-300 bg-emerald-50/50' : 'border-rose-200 bg-rose-50/50'}`}
                  >
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="truncate">{key.replace(/_/g, ' ').toUpperCase()}</span>
                      <span className={enabled ? 'badge-emerald' : 'badge-rose'}>{enabled ? 'ON' : 'OFF'}</span>
                    </div>
                    <div className="text-[11px] text-imperial-600 mt-1">Click to toggle instantly</div>
                  </button>
                );
              })}
            </div>
            {(entityData?.settings || []).map((st: any) => (
              <div key={st.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-ivory-200 pb-2.5 text-sm">
                <div><div className="font-mono text-xs font-bold text-imperial-950">{st.key}</div><div className="text-xs text-imperial-500">{st.description}</div></div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold bg-ivory-200 px-2.5 py-1 rounded">{st.value}</span>
                  <button onClick={async () => { const val = window.prompt(`New value for ${st.key}:`, st.value); if (val !== null) { await adminCall({ entity: 'settings', action: 'update_setting', data: { key: st.key, value: val } }); notify('Setting updated!'); loadTab('settings'); } }} className="text-xs font-bold text-gold-700 hover:underline">Edit</button>
                </div>
              </div>
            ))}
          </div>

          {/* Subjects Manager */}
          <div className="card space-y-3">
            <h3 className="font-serif text-xl font-bold">Subjects Catalog Manager</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(entityData?.subjects || []).map((sub: any) => (
                <div key={sub.id} className="rounded-xl border border-ivory-300 bg-ivory-100 p-3 flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="badge-navy font-mono">{sub.code}</span>
                      <span className="font-bold text-imperial-950">{sub.name}</span>
                    </div>
                    {sub.description && <div className="text-imperial-600 mt-1">{sub.description}</div>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={async () => { await adminCall({ entity: 'settings', action: 'toggle_subject', id: sub.id, data: { isActive: !sub.isActive } }); loadTab('settings'); notify('Subject status updated.'); }}
                      className={sub.isActive ? 'badge-emerald' : 'badge-amber'}
                    >
                      {sub.isActive ? 'ON' : 'OFF'}
                    </button>
                    <button onClick={async () => { await adminCall({ entity: 'settings', action: 'delete_subject', id: sub.id }); loadTab('settings'); notify('Subject deleted.'); }} className="text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await adminCall({ entity: 'settings', action: 'create_subject', data: { code: quickForm.subCode, name: quickForm.subName, description: quickForm.subDesc } });
                if (r.success) { setQuickForm({ ...quickForm, subCode: '', subName: '', subDesc: '' }); loadTab('settings'); notify('Subject added!'); }
                else notify(r.error || 'Could not add subject.');
              }}
              className="grid sm:grid-cols-4 gap-2 pt-2"
            >
              <input required className="input text-xs py-1.5 uppercase" placeholder="Code (e.g. ECON)" value={quickForm.subCode || ''} onChange={(e) => setQuickForm({ ...quickForm, subCode: e.target.value })} />
              <input required className="input text-xs py-1.5" placeholder="Subject Name" value={quickForm.subName || ''} onChange={(e) => setQuickForm({ ...quickForm, subName: e.target.value })} />
              <input className="input text-xs py-1.5" placeholder="Short Description" value={quickForm.subDesc || ''} onChange={(e) => setQuickForm({ ...quickForm, subDesc: e.target.value })} />
              <button type="submit" className="btn-gold py-1.5 px-3 text-xs"><Plus className="h-3.5 w-3.5" /> Add Subject</button>
            </form>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="card space-y-3">
              <h3 className="font-serif text-xl font-bold">Coupon Codes</h3>
              {(entityData?.coupons || []).map((cp: any) => <div key={cp.id} className="flex justify-between items-center text-xs bg-ivory-100 p-2.5 rounded"><span><b className="font-mono">{cp.code}</b> — {cp.discountType === 'PERCENT' ? `${cp.discountValue}%` : `₹${cp.discountValue}`} ({cp.usedCount}/{cp.maxUses})</span><button onClick={async () => { await adminCall({ entity: 'settings', action: 'delete_coupon', id: cp.id }); loadTab('settings'); }} className="text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button></div>)}
              <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'settings', action: 'create_coupon', data: quickForm }); setQuickForm({}); loadTab('settings'); notify('Coupon added!'); }} className="flex gap-2">
                <input required className="input text-xs py-1.5" placeholder="CODE" value={quickForm.code || ''} onChange={(e) => setQuickForm({ ...quickForm, code: e.target.value })} />
                <input required type="number" className="input text-xs py-1.5 w-24" placeholder="Value" value={quickForm.discountValue || ''} onChange={(e) => setQuickForm({ ...quickForm, discountValue: e.target.value })} />
                <button type="submit" className="btn-primary py-1.5 px-3 text-xs">Add</button>
              </form>
            </div>
            <div className="card space-y-3">
              <h3 className="font-serif text-xl font-bold">Eligible Classes &amp; Centres</h3>
              <div className="flex flex-wrap gap-2">
                {(entityData?.classes || []).map((cl: any) => (
                  <span key={cl.id} className="badge-gold inline-flex items-center gap-1">
                    {cl.label}
                    <button onClick={async () => { await adminCall({ entity: 'settings', action: 'delete_class', id: cl.id }); loadTab('settings'); notify('Class removed.'); }} className="hover:text-rose-700">×</button>
                  </span>
                ))}
              </div>
              <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'settings', action: 'create_class', data: { code: quickForm.classCode } }); setQuickForm({}); loadTab('settings'); notify('Class added!'); }} className="flex gap-2">
                <input required className="input text-xs py-1.5 w-32" placeholder="Class e.g. 10" value={quickForm.classCode || ''} onChange={(e) => setQuickForm({ ...quickForm, classCode: e.target.value })} />
                <button type="submit" className="btn-outline py-1.5 px-3 text-xs">+ Add Class</button>
              </form>
              <div className="divide-y divide-ivory-200 text-xs pt-2">{(entityData?.centres || []).map((ce: any) => <div key={ce.id} className="py-1.5"><b>{ce.code}</b> — {ce.name} ({ce.city})</div>)}</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && isTabReady && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-ivory-50 uppercase"><tr><th className="px-4 py-3">Timestamp</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Action</th><th className="px-4 py-3">Entity</th><th className="px-4 py-3">Details</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {(entityData?.items || []).map((log: any) => (
                <tr key={log.id}><td className="px-4 py-2.5">{formatDate(log.createdAt)}</td><td className="px-4 py-2.5">{log.user?.email || 'System'}</td><td className="px-4 py-2.5 font-bold">{log.action}</td><td className="px-4 py-2.5">{log.entity}</td><td className="px-4 py-2.5 text-imperial-500 max-w-xs truncate">{log.details}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PortalShell>
  );
}
