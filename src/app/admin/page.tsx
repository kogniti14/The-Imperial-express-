'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { PortalShell, NavItem } from '@/components/PortalShell';
import {
  LayoutDashboard, Users, Building2, UserCog, BookOpen, ClipboardList,
  CreditCard, IdCard, HelpCircle, Trophy, Award, FileBadge, FileText,
  Bell, Image as ImageIcon, Globe, MessageSquare, LifeBuoy, Mail,
  BarChart3, Settings, ShieldCheck, CheckCircle2, Download, Plus, Trash2, Database,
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
import { AdminSupportPanel } from '@/components/admin/AdminSupportPanel';
import { AdminPaymentsPanel } from '@/components/admin/AdminPaymentsPanel';
import { AdminEnquiriesPanel } from '@/components/admin/AdminEnquiriesPanel';
import { AdminAdmitCardsPanel } from '@/components/admin/AdminAdmitCardsPanel';
import { AdminExamDocumentsPanel } from '@/components/admin/AdminExamDocumentsPanel';
import { AdminEmailCampaignsPanel } from '@/components/admin/AdminEmailCampaignsPanel';
import { AdminResourcesPanel } from '@/components/admin/AdminResourcesPanel';
import { AdminCompleteDatabasePanel } from '@/components/admin/AdminCompleteDatabasePanel';
import { AdminDailyBackupsPanel } from '@/components/admin/AdminDailyBackupsPanel';
import { AdminGlobalControlPanel } from '@/components/admin/AdminGlobalControlPanel';
import { AdminGlobalSearch } from '@/components/admin/AdminGlobalSearch';
import { AdminUniversalManager } from '@/components/admin/AdminUniversalManager';
import { AdminPartnersPanel } from '@/components/admin/AdminPartnersPanel';
import { AdminProfileAccessPanel } from '@/components/admin/AdminProfileAccessPanel';
import { AdminQrVerifyPanel } from '@/components/admin/AdminQrVerifyPanel';
import { AdminNotificationsPanel } from '@/components/admin/AdminNotificationsPanel';
import { AdminImpactStatsPanel } from '@/components/admin/AdminImpactStatsPanel';
import { AdminSchoolOnboardingPanel } from '@/components/admin/AdminSchoolOnboardingPanel';
import { AdminVerificationsPanel } from '@/components/admin/AdminVerificationsPanel';
import { AdminPracticePanel } from '@/components/admin/AdminPracticePanel';
import { AdminStudentEditRequestsPanel } from '@/components/admin/AdminStudentEditRequestsPanel';
import { AdminIdentityVerificationPanel } from '@/components/admin/AdminIdentityVerificationPanel';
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
      if (t === 'reports' || t === 'master' || t === 'monetization' || t === 'auth-settings' || t === 'system-control' || t === 'maintenance' || t === 'attendance' || t === 'branding' || t === 'policy-acceptances' || t === 'tickets' || t === 'payments' || t === 'enquiries' || t === 'admit-cards' || t === 'results' || t === 'certificates' || t === 'email-campaigns' || t === 'resources' || t === 'database' || t === 'daily-backups' || t === 'global-control' || t === 'partners' || t === 'profile-access' || t === 'qr-verify' || t === 'student-verifications') {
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
  const isSuperAdmin = overview?.role === 'SUPER_ADMIN';
  const navItems: NavItem[] = [
    ...(isSuperAdmin
      ? [
          { id: 'global-control', label: 'Global Create & Manage', icon: Plus },
          { id: 'system-control', label: 'System Control Center', icon: BarChart3 },
          { id: 'maintenance', label: 'Maintenance Mode', icon: Settings },
          { id: 'master', label: 'Master Control', icon: ShieldCheck },
          { id: 'auth-settings', label: 'Auth & Security', icon: UserCog },
          { id: 'monetization', label: 'Monetization (AdSense)', icon: CreditCard },
          { id: 'database', label: 'Complete School & Student DB', icon: Users },
          { id: 'daily-backups', label: 'Daily Reports & Backups', icon: Database },
        ]
      : []),
    { id: 'overview', label: 'Analytics Overview', icon: LayoutDashboard },
    { id: 'students', label: 'Students', icon: Users, badge: a.totalStudents },
    { id: 'schools', label: 'Schools', icon: Building2, badge: a.pendingSchools || undefined },
    { id: 'branding', label: 'Dual Branding & Logos', icon: ShieldCheck },
    { id: 'users', label: 'All Users & Accounts', icon: UserCog },
    ...(isSuperAdmin ? [{ id: 'profile-access', label: 'Profile & Access Control', icon: ShieldCheck }] : []),
    ...(isSuperAdmin ? [{ id: 'qr-verify', label: 'QR & Doc Verification', icon: ShieldCheck }] : []),
    ...(isSuperAdmin ? [{ id: 'impact-stats', label: 'Website Statistics', icon: BarChart3 }] : []),
    ...(isSuperAdmin ? [{ id: 'school-onboarding', label: 'School Onboarding (500+)', icon: Building2 }] : []),
    ...(isSuperAdmin ? [{ id: 'verifications', label: 'Verification & Refunds', icon: ShieldCheck }] : []),
    ...(isSuperAdmin ? [{ id: 'student-verifications', label: 'Student Verifications', icon: ShieldCheck }] : []),
    ...(isSuperAdmin ? [{ id: 'pyq-practice', label: 'PYQ & Practice Sets', icon: BookOpen }] : []),
    ...(isSuperAdmin ? [{ id: 'student-edits', label: 'Student Edit & Transfers', icon: Users }] : []),
    ...(!isSuperAdmin ? [{ id: 'examinations', label: 'Examinations', icon: BookOpen }] : []),
    { id: 'registrations', label: 'Registrations', icon: ClipboardList, badge: a.pendingApprovals || undefined },
    { id: 'payments', label: 'Payments & Refunds', icon: CreditCard },
    { id: 'admit-cards', label: 'Admit Cards', icon: IdCard },
    { id: 'attendance', label: 'Attendance', icon: CheckCircle2 },
    { id: 'questions', label: 'Question Bank', icon: HelpCircle },
    { id: 'results', label: 'Results & Rankings', icon: Trophy },
    { id: 'certificates', label: 'Certificates', icon: FileBadge },
    { id: 'awards', label: 'Awards & Hall of Fame', icon: Award },
    ...(!isSuperAdmin
      ? [
          { id: 'resources', label: 'Syllabus & Papers', icon: FileText },
          { id: 'announcements', label: 'News & Announcements', icon: Bell },
          { id: 'cms', label: 'Website CMS', icon: Globe },
        ]
      : []),
    { id: 'gallery', label: 'Gallery', icon: ImageIcon },
    ...(isSuperAdmin ? [{ id: 'partners', label: 'Partners & Collaborators', icon: Building2 }] : []),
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

      <div className="mb-4">
        <AdminGlobalSearch onNavigate={setTab} />
      </div>

      {/* 0.00 GLOBAL CREATE & MANAGE + SCHEDULING SYSTEM (SUPER ADMIN ONLY) */}
      {tab === 'global-control' && overview?.role === 'SUPER_ADMIN' && (
        <AdminGlobalControlPanel notify={notify} onOpenTab={setTab} />
      )}

      {/* 0. SYSTEM CONTROL CENTER (SUPER ADMIN ONLY) */}
      {tab === 'system-control' && overview?.role === 'SUPER_ADMIN' && (
        <AdminSystemControlPanel notify={notify} />
      )}

      {/* 0.01 COMPLETE SCHOOL & STUDENT DATABASE MANAGEMENT (SUPER ADMIN ONLY) */}
      {tab === 'database' && overview?.role === 'SUPER_ADMIN' && (
        <AdminCompleteDatabasePanel />
      )}

      {/* 0.02 DAILY 9 PM IST REPORTS & DATA BACKUP MANAGEMENT (SUPER ADMIN ONLY) */}
      {tab === 'daily-backups' && overview?.role === 'SUPER_ADMIN' && (
        <AdminDailyBackupsPanel notify={notify} />
      )}

      {/* 0.03 INDUSTRY PARTNERS & COLLABORATORS MANAGEMENT (SUPER ADMIN ONLY) */}
      {tab === 'partners' && overview?.role === 'SUPER_ADMIN' && (
        <AdminPartnersPanel notify={notify} />
      )}

      {/* 0.04 USER PROFILE COMPLETION & DASHBOARD ACCESS MANAGEMENT (SUPER ADMIN ONLY) */}
      {tab === 'profile-access' && overview?.role === 'SUPER_ADMIN' && (
        <AdminProfileAccessPanel notify={notify} />
      )}

      {/* 0.05 UNIVERSAL QR CODE & DOCUMENT VERIFICATION MANAGEMENT (SUPER ADMIN ONLY) */}
      {tab === 'qr-verify' && overview?.role === 'SUPER_ADMIN' && (
        <AdminQrVerifyPanel notify={notify} />
      )}

      {/* 0.06 WEBSITE STATISTICS MANAGEMENT (SUPER ADMIN ONLY) */}
      {tab === 'impact-stats' && overview?.role === 'SUPER_ADMIN' && (
        <AdminImpactStatsPanel notify={notify} />
      )}

      {/* 0.07 SCHOOL ONBOARDING DATABASE — 500+ UNIQUE IDs (SUPER ADMIN ONLY) */}
      {tab === 'school-onboarding' && overview?.role === 'SUPER_ADMIN' && (
        <AdminSchoolOnboardingPanel notify={notify} />
      )}
      {tab === 'verifications' && overview?.role === 'SUPER_ADMIN' && (
        <AdminVerificationsPanel notify={notify} />
      )}
      {tab === 'student-verifications' && overview?.role === 'SUPER_ADMIN' && (
        <AdminIdentityVerificationPanel notify={notify} />
      )}
      {tab === 'pyq-practice' && overview?.role === 'SUPER_ADMIN' && (
        <AdminPracticePanel notify={notify} />
      )}
      {tab === 'student-edits' && overview?.role === 'SUPER_ADMIN' && (
        <AdminStudentEditRequestsPanel notify={notify} />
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
          {/* Quick Actions Bar */}
          <div className="card p-4 bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 text-ivory-50 border-gold-500/30">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-gold-300">
                  {isSuperAdmin ? 'Super Admin Quick Actions' : 'Quick Actions'}
                </div>
                <div className="text-xs text-ivory-200/80">
                  One-click shortcuts to core modules and daily operations.
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadOverview()}
                className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-[11px] font-semibold text-ivory-50 transition"
              >
                Refresh Live Stats
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {[
                isSuperAdmin
                  ? { label: 'Global Create', tab: 'global-control', icon: Plus }
                  : { label: 'Examinations', tab: 'examinations', icon: BookOpen },
                isSuperAdmin
                  ? { label: 'Daily Backups', tab: 'daily-backups', icon: Database }
                  : { label: 'Schools', tab: 'schools', icon: Building2 },
                isSuperAdmin
                  ? { label: 'Complete DB', tab: 'database', icon: Users }
                  : { label: 'Students', tab: 'students', icon: Users },
                { label: 'Admit Cards', tab: 'admit-cards', icon: IdCard },
                { label: 'Results', tab: 'results', icon: Trophy },
                { label: 'Certificates', tab: 'certificates', icon: FileBadge },
                { label: 'Payments', tab: 'payments', icon: CreditCard },
                { label: 'Tickets', tab: 'tickets', icon: LifeBuoy },
              ].map((q) => {
                const Icon = q.icon;
                return (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => setTab(q.tab)}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-gold-500 hover:text-imperial-950 border border-white/10 hover:border-gold-400 px-2.5 py-2.5 text-[11px] font-semibold transition"
                  >
                    <Icon className="h-4 w-4" />
                    <span className="truncate max-w-full">{q.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Clickable KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total Registrations', val: a.totalRegistrations ?? 0, tab: 'registrations', tone: 'text-imperial-950' },
              { label: 'New Today (IST)', val: a.newRegistrationsToday ?? 0, tab: 'registrations', tone: 'text-emerald-700' },
              { label: 'Total Students', val: a.totalStudents ?? 0, tab: isSuperAdmin ? 'database' : 'students', tone: 'text-imperial-950' },
              { label: 'Total Schools', val: a.totalSchools ?? 0, tab: 'schools', tone: 'text-imperial-950' },
              { label: 'Total Revenue', val: formatCurrency(a.totalRevenue || 0), tab: 'payments', tone: 'text-emerald-700' },
              { label: 'Reg Open Now', val: a.regOpen ?? 0, tab: isSuperAdmin ? 'global-control' : 'examinations', tone: 'text-emerald-700' },
              { label: 'Closing in 7 Days', val: a.regClosingSoon ?? 0, tab: isSuperAdmin ? 'global-control' : 'examinations', tone: (a.regClosingSoon ?? 0) > 0 ? 'text-amber-700' : 'text-imperial-950' },
              { label: 'Admit Released', val: a.admitCardsReleased ?? 0, tab: 'admit-cards', tone: 'text-imperial-950' },
              { label: 'Draft Results', val: a.draftResultsPending ?? 0, tab: 'results', tone: (a.draftResultsPending ?? 0) > 0 ? 'text-amber-700' : 'text-imperial-950' },
              { label: 'Published Results', val: a.publishedResults ?? 0, tab: 'results', tone: 'text-imperial-950' },
              { label: 'Certificates Issued', val: a.certificatesGenerated ?? 0, tab: 'certificates', tone: 'text-imperial-950' },
              { label: 'Pending Payments', val: a.pendingPayments ?? 0, tab: 'payments', tone: (a.pendingPayments ?? 0) > 0 ? 'text-amber-700' : 'text-imperial-950' },
              { label: 'Pending Approvals', val: (a.pendingApprovals || 0) + (a.pendingSchools || 0), tab: (a.pendingSchools || 0) > 0 ? 'schools' : 'registrations', tone: ((a.pendingApprovals || 0) + (a.pendingSchools || 0)) > 0 ? 'text-rose-700' : 'text-imperial-950' },
              { label: 'Open Tickets', val: a.openTickets ?? 0, tab: 'tickets', tone: (a.openTickets ?? 0) > 0 ? 'text-amber-700' : 'text-imperial-950' },
              { label: 'New Enquiries', val: a.newEnquiries ?? 0, tab: 'enquiries', tone: (a.newEnquiries ?? 0) > 0 ? 'text-amber-700' : 'text-imperial-950' },
            ].map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={() => setTab(k.tab)}
                className="card p-4 text-left hover:border-gold-400 hover:shadow-md transition group cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-imperial-500 group-hover:text-imperial-800">{k.label}</div>
                  <span className="text-[10px] text-gold-600 opacity-0 group-hover:opacity-100 transition">Open →</span>
                </div>
                <div className={`font-serif text-3xl font-bold mt-1 ${k.tone}`}>{k.val}</div>
              </button>
            ))}
          </div>

          {/* Pending Tasks Dashboard + Upcoming Deadlines */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-serif text-xl font-bold text-imperial-950">Pending Tasks</h3>
                <span className="badge-navy">{(overview.pendingTasks || []).length} active</span>
              </div>
              {(overview.pendingTasks || []).length === 0 ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  All caught up — no pending approvals, draft results, or open escalations right now.
                </div>
              ) : (
                <div className="divide-y divide-ivory-200">
                  {(overview.pendingTasks || []).map((task: any) => (
                    <button
                      key={`${task.tab}-${task.label}`}
                      type="button"
                      onClick={() => setTab(task.tab)}
                      className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-ivory-100 flex items-center justify-between gap-3 text-left transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${task.urgent ? 'bg-rose-500' : 'bg-amber-500'}`} />
                        <span className="text-sm font-medium text-imperial-900 truncate">{task.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={task.urgent ? 'badge-rose' : 'badge-amber'}>{task.count}</span>
                        <span className="text-xs font-semibold text-gold-700">Review →</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-serif text-xl font-bold text-imperial-950">Upcoming Deadlines</h3>
                <button
                  type="button"
                  onClick={() => setTab(isSuperAdmin ? 'global-control' : 'examinations')}
                  className="text-xs font-bold text-gold-700 hover:underline"
                >
                  Manage Schedules →
                </button>
              </div>
              {(overview.upcomingDeadlines || []).length === 0 ? (
                <div className="rounded-xl bg-ivory-100 border border-ivory-200 p-4 text-xs text-imperial-600">
                  No published upcoming examinations or registration deadlines yet.
                </div>
              ) : (
                <div className="divide-y divide-ivory-200">
                  {(overview.upcomingDeadlines || []).map((d: any) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setTab(d.tab)}
                      className="w-full py-2.5 px-2 -mx-2 rounded-lg hover:bg-ivory-100 flex items-center justify-between gap-3 text-left transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-imperial-950 truncate">{d.shortTitle || d.title}</div>
                        <div className="text-[11px] text-imperial-500">
                          Reg closes: {formatDate(d.registrationCloseAt)} • Exam: {formatDate(d.examDate)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="badge-navy">{d.registrations} regs</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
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
      {tab === 'results' && false && <AdminResultsPanel items={safeItems} exams={examsList} onRefresh={() => loadTab('results')} notify={notify} />}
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
      {tab === 'payments' && (
        <AdminPaymentsPanel notify={notify} />
      )}

      {/* ADMIT CARDS */}
      {tab === 'admit-cards' && (
        <AdminAdmitCardsPanel notify={notify} role={overview?.role} />
      )}

      {/* RESULTS & MARKS ENTRY */}
      {tab === 'results' && (
        <AdminExamDocumentsPanel mode="results" notify={notify} role={overview?.role} />
      )}

      {/* CUSTOM OFFICIAL EMAIL CAMPAIGNS (SUPER ADMIN ONLY) */}
      {tab === 'email-campaigns' && overview?.role === 'SUPER_ADMIN' && (
        <AdminEmailCampaignsPanel notify={notify} />
      )}

      {/* CERTIFICATES */}
      {tab === 'certificates' && (
        <AdminExamDocumentsPanel mode="certificates" notify={notify} role={overview?.role} />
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
            <div className="flex gap-2">
              <button type="button" onClick={async () => { if (!quickForm.title || !quickForm.studentName || !quickForm.schoolName || !quickForm.rank) { notify('Fill Award Title, Student, School, and Rank.'); return; } await adminCall({ entity: 'awards', action: 'create', data: { ...quickForm, approved: false, featured: false } }); notify('Award saved as Draft!'); setQuickForm({}); loadTab('awards'); }} className="btn-outline text-xs flex-1">Save Draft</button>
              <button type="submit" className="btn-gold text-xs flex-1"><Plus className="h-4 w-4" /> Publish</button>
            </div>
          </form>
          {isSuperAdmin ? (
            <AdminUniversalManager initialModule="awards" lockModule notify={notify} onChanged={() => loadOverview()} />
          ) : (
            <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((aw: any) => <div key={aw.id} className="py-3 flex justify-between items-center text-sm"><div><b>{aw.studentName}</b> — {aw.title} ({aw.rank})<br /><span className="text-xs text-imperial-500">{aw.schoolName}</span></div><span className="badge-navy">{aw.approved ? 'PUBLISHED' : 'DRAFT'}</span></div>)}</div>
          )}
        </div>
      )}

      {/* RESOURCES / ANNOUNCEMENTS / GALLERY / FAQS */}
      {tab === 'announcements' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'announcements', action: 'create', data: { ...quickForm, important: true, published: true } }); notify('Announcement published!'); setQuickForm({}); loadTab('announcements'); }} className="card space-y-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <input required className="input sm:col-span-2" placeholder="Notice Title" value={quickForm.title || ''} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} />
              <select className="input" value={quickForm.category || 'EXAM'} onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })}><option>EXAM</option><option>RESULT</option><option>AWARD</option><option>SCHEDULE</option><option>GENERAL</option></select>
            </div>
            <input required className="input" placeholder="Short summary" value={quickForm.summary || ''} onChange={(e) => setQuickForm({ ...quickForm, summary: e.target.value })} />
            <textarea className="input" rows={3} placeholder="Full notice content" value={quickForm.content || ''} onChange={(e) => setQuickForm({ ...quickForm, content: e.target.value })} />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={async () => { if (!quickForm.title || !quickForm.summary) { notify('Enter Title and Summary.'); return; } await adminCall({ entity: 'announcements', action: 'create', data: { ...quickForm, important: false, published: false } }); notify('Announcement saved as Draft!'); setQuickForm({}); loadTab('announcements'); }} className="btn-outline text-xs">Save as Draft</button>
              <button type="submit" className="btn-gold text-xs">Publish Announcement</button>
            </div>
          </form>
          {isSuperAdmin ? (
            <AdminUniversalManager initialModule="announcements" lockModule notify={notify} onChanged={() => loadOverview()} />
          ) : (
            <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((an: any) => <div key={an.id} className="py-3 flex justify-between items-center text-sm"><div><span className="badge-navy mr-2">{an.category}</span><b>{an.title}</b></div><span className="badge-emerald">{an.published ? 'LIVE' : 'DRAFT'}</span></div>)}</div>
          )}
        </div>
      )}

      {tab === 'resources' && (
        <AdminResourcesPanel notify={notify} />
      )}

      {tab === 'gallery' && isTabReady && (
        <div className="space-y-5">
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'gallery', action: 'create', data: { ...quickForm, published: true } }); notify('Gallery item published!'); setQuickForm({}); loadTab('gallery'); }} className="card grid sm:grid-cols-3 gap-3">
            <input required className="input" placeholder="Title" value={quickForm.title || ''} onChange={(e) => setQuickForm({ ...quickForm, title: e.target.value })} />
            <input className="input" placeholder="Image URL (or /images/gallery-ceremony.svg)" value={quickForm.imageUrl || ''} onChange={(e) => setQuickForm({ ...quickForm, imageUrl: e.target.value })} />
            <div className="flex gap-2">
              <button type="button" onClick={async () => { if (!quickForm.title) { notify('Enter Gallery Title.'); return; } await adminCall({ entity: 'gallery', action: 'create', data: { ...quickForm, published: false } }); notify('Gallery item saved as Draft!'); setQuickForm({}); loadTab('gallery'); }} className="btn-outline text-xs flex-1">Save Draft</button>
              <button type="submit" className="btn-gold text-xs flex-1">Publish</button>
            </div>
          </form>
          {isSuperAdmin ? (
            <AdminUniversalManager initialModule="gallery" lockModule notify={notify} onChanged={() => loadOverview()} />
          ) : (
            <div className="grid sm:grid-cols-3 gap-4">{(entityData?.items || []).map((g: any) => <div key={g.id} className="card p-3 space-y-2"><img src={g.imageUrl} alt={g.title} className="h-32 w-full object-cover rounded-lg bg-imperial-950" /><div className="flex justify-between items-center text-xs"><b>{g.title}</b><span className="badge-navy">{g.published ? 'LIVE' : 'DRAFT'}</span></div></div>)}</div>
          )}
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
          <form onSubmit={async (e) => { e.preventDefault(); await adminCall({ entity: 'faqs', action: 'create', data: { ...quickForm, published: true } }); notify('FAQ published!'); setQuickForm({}); loadTab('faqs'); }} className="card space-y-3">
            <div className="grid sm:grid-cols-3 gap-3">
              <input className="input" placeholder="Category" value={quickForm.category || 'General'} onChange={(e) => setQuickForm({ ...quickForm, category: e.target.value })} />
              <input required className="input sm:col-span-2" placeholder="Question" value={quickForm.question || ''} onChange={(e) => setQuickForm({ ...quickForm, question: e.target.value })} />
            </div>
            <textarea required className="input" rows={2} placeholder="Answer" value={quickForm.answer || ''} onChange={(e) => setQuickForm({ ...quickForm, answer: e.target.value })} />
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={async () => { if (!quickForm.question || !quickForm.answer) { notify('Enter Question and Answer.'); return; } await adminCall({ entity: 'faqs', action: 'create', data: { ...quickForm, published: false } }); notify('FAQ saved as Draft!'); setQuickForm({}); loadTab('faqs'); }} className="btn-outline text-xs">Save as Draft</button>
              <button type="submit" className="btn-gold text-xs">Publish FAQ</button>
            </div>
          </form>
          {isSuperAdmin ? (
            <AdminUniversalManager initialModule="faqs" lockModule notify={notify} onChanged={() => loadOverview()} />
          ) : (
            <div className="card divide-y divide-ivory-200">{(entityData?.items || []).map((f: any) => <div key={f.id} className="py-3 flex justify-between text-sm"><div><b>{f.question}</b><p className="text-xs text-imperial-500">{f.answer}</p></div><span className="badge-navy">{f.published ? 'LIVE' : 'DRAFT'}</span></div>)}</div>
          )}
        </div>
      )}

      {tab === 'enquiries' && (
        <AdminEnquiriesPanel notify={notify} />
      )}

      {tab === 'tickets' && (
        <AdminSupportPanel notify={notify} />
      )}

      {tab === 'notifications' && (
        <AdminNotificationsPanel notify={notify} />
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
