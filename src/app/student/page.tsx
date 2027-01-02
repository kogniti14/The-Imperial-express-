'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PortalShell, NavItem } from '@/components/PortalShell';
import {
  LayoutDashboard, User, ClipboardList, BookOpen, CreditCard, IdCard,
  Calendar, FileText, PlayCircle, Award, BarChart3, Trophy,
  Bell, LifeBuoy, Download, CheckCircle2,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';
import { PassportPhotoUploader } from '@/components/PassportPhotoUploader';
import { DualBrandHeader } from '@/components/DualBrandHeader';
import { MySupportTicketsPanel } from '@/components/MySupportTicketsPanel';
import { StudentVerificationTracker } from '@/components/student/StudentVerificationTracker';
import { StudentPracticePanel } from '@/components/student/StudentPracticePanel';
import { StudentEditRequestPanel } from '@/components/student/StudentEditRequestPanel';
import { StudentVerificationBadge } from '@/components/StudentVerificationBadge';
import { IDENTITY_VERIFICATION_STATUS_META, normalizeIdentityStatus } from '@/lib/identity-verification-constants';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function StudentDashboardPage() {
  const router = useRouter();
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState<any>({});
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [newPhotoUri, setNewPhotoUri] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [idvReply, setIdvReply] = useState('');
  const [sendingIdvReply, setSendingIdvReply] = useState(false);
  const [ticketForm, setTicketForm] = useState({ subject: '', category: 'GENERAL', message: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/student/dashboard');
      if (res.status === 401) { router.push('/login/student'); return; }
      const json = await res.json();
      if (res.status === 403) { setBlockedMsg(json.error || 'Your account has been blocked by the Super Admin.'); return; }
      setData(json);
      if (json.student) {
        setProfileForm({
          section: json.student.section || 'A',
          parentName: json.student.parentName || '',
          city: json.student.city || '',
          state: json.student.state || '',
          pinCode: json.student.pinCode || '',
        });
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/student/dashboard', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileForm),
    });
    if (res.ok) { setMsg('Profile updated successfully.'); load(); }
  }

  async function launchExam(examinationId: string, isPractice: boolean) {
    setMsg(null);
    const res = await fetch('/api/exams/attempt/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ examinationId, isPractice }),
    });
    const json = await res.json();
    if (!res.ok) { setMsg(json.error || 'Could not start exam.'); return; }
    router.push(`/exam/${json.attemptId}`);
  }

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticketForm),
    });
    if (res.ok) {
      setMsg('Support ticket submitted!');
      setTicketForm({ subject: '', category: 'GENERAL', message: '' });
      load();
    }
  }

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'profile', label: 'My Profile', icon: User },
    { id: 'registrations', label: 'My Registrations', icon: ClipboardList },
    { id: 'admit-cards', label: 'Admit Card & Roll No', icon: IdCard },
    { id: 'pyq-practice', label: 'PYQ & Practice Sets', icon: BookOpen },
    { id: 'practice', label: 'Online Exams & Practice', icon: PlayCircle },
    { id: 'results', label: 'Results & Rankings', icon: Trophy },
    { id: 'analytics', label: 'Performance Analysis', icon: BarChart3 },
    { id: 'certificates', label: 'Certificates', icon: Award },
    { id: 'payments', label: 'Payment History', icon: CreditCard },
    { id: 'schedule', label: 'Exam Schedule', icon: Calendar },
    { id: 'resources', label: 'Syllabus & Papers', icon: BookOpen },
    { id: 'announcements', label: 'Announcements', icon: Bell },
    { id: 'support', label: 'Help & Support', icon: LifeBuoy },
  ];

  if (blockedMsg) {
    return (
      <PortalShell portalLabel="Student Portal" userName="Account Blocked" navItems={navItems} activeTab={tab} onTabChange={setTab}>
        <div className="card max-w-xl mx-auto text-center py-12 space-y-4 border-rose-300 bg-rose-50/50">
          <h2 className="font-serif text-2xl font-bold text-rose-900">Access Blocked by Super Admin</h2>
          <p className="text-sm text-rose-800">{blockedMsg}</p>
        </div>
      </PortalShell>
    );
  }

  if (loading || !data?.student) {
    return (
      <PortalShell portalLabel="Student Portal" userName="Loading…" navItems={navItems} activeTab={tab} onTabChange={setTab}>
        <div className="card text-center py-12 text-imperial-500">Loading your scholar dashboard…</div>
      </PortalShell>
    );
  }

  const { student, resources, announcements, examinations, tickets } = data;
  const chartData = student.results.map((r: any) => ({
    exam: r.examination.shortTitle,
    percentage: r.percentage,
    marks: r.marksObtained,
  }));

  return (
    <PortalShell
      portalLabel="Student Portal"
      userName={student.fullName}
      userSubtitle={`Class ${student.currentClass}-${student.section} • ${student.studentUid}`}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
    >
      {msg && (
        <div className="mb-5 rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {msg}</span>
          <button onClick={() => setMsg(null)} className="text-xs font-bold">Dismiss</button>
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-6">
          {/* 3 INDEPENDENT STATUS PILLARS: Account Access, School Identity Verification, Exam Registration */}
          {(() => {
            const idvStatus = normalizeIdentityStatus(student.identityVerificationStatus);
            const idvMeta = IDENTITY_VERIFICATION_STATUS_META[idvStatus];
            const acctActive = student.user?.isActive !== false && (student.user?.dashboardAccessStatus || 'ACTIVE') === 'ACTIVE';
            const examLabel =
              student.registrations.length === 0
                ? 'Not Registered'
                : student.registrations.some((r: any) => r.status === 'APPROVED')
                ? 'Registered'
                : student.registrations.some((r: any) => r.paymentStatus === 'PAID')
                ? 'Payment Successful'
                : 'Submitted / Pending';
            return (
              <div className="space-y-3">
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="card p-4 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">Account Status</div>
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className={acctActive ? 'badge-emerald' : 'badge-rose'}>{acctActive ? 'Active' : 'Restricted'}</span>
                    </div>
                  </div>
                  <div className="card p-4 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">School Verification Status</div>
                    <div className="pt-0.5">
                      <StudentVerificationBadge status={idvStatus} />
                    </div>
                  </div>
                  <div className="card p-4 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">Examination Registration</div>
                    <div className="pt-0.5">
                      <span className="badge-navy">{examLabel}</span>
                    </div>
                  </div>
                </div>

                <div className={idvMeta.bannerClass}>
                  <div className="font-bold mb-1">
                    {idvStatus === 'VERIFIED'
                      ? 'Verified by School / Administration'
                      : idvStatus === 'REJECTED'
                      ? 'School Verification Rejected — Account Remains Active'
                      : idvStatus === 'ADDITIONAL_INFO_REQUIRED'
                      ? 'Action Requested: Additional Information Needed'
                      : 'School Verification Pending'}
                    {student.identityRequestCode ? ` • Ref: ${student.identityRequestCode}` : ''}
                  </div>
                  <p className="leading-relaxed">{idvMeta.studentHint}</p>
                  {idvStatus === 'REJECTED' && student.identityRejectionReason && (
                    <p className="mt-1.5 font-semibold">Reason: {student.identityRejectionReason}</p>
                  )}
                  {idvStatus === 'ADDITIONAL_INFO_REQUIRED' && (
                    <div className="mt-2.5 space-y-2">
                      {student.identityAdditionalInfoNote && (
                        <p className="font-semibold">Requested: {student.identityAdditionalInfoNote}</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <input
                          className="input bg-white text-xs flex-1 min-w-[200px]"
                          placeholder="Type clarification / response for your school or Super Admin…"
                          value={idvReply}
                          onChange={(e) => setIdvReply(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={sendingIdvReply || idvReply.trim().length < 5}
                          onClick={async () => {
                            setSendingIdvReply(true);
                            try {
                              const r = await fetch('/api/student/identity-verification/respond', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ message: idvReply.trim() }),
                              });
                              const d = await r.json();
                              if (r.ok) {
                                setMsg('Clarification submitted for review. Your account remains active.');
                                setIdvReply('');
                                load();
                              } else {
                                setMsg(d.error || 'Could not submit response.');
                              }
                            } finally {
                              setSendingIdvReply(false);
                            }
                          }}
                          className="btn-primary text-xs py-2 px-3"
                        >
                          {sendingIdvReply ? 'Submitting…' : 'Submit Response'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Active Registrations', val: student.registrations.length, icon: ClipboardList, target: 'registrations' },
              { label: 'Admit Cards Published', val: student.registrations.filter((r: any) => r.admitCard?.published).length, icon: IdCard, target: 'admit-cards' },
              { label: 'Published Results', val: student.results.length, icon: Trophy, target: 'results' },
              { label: 'Verified Certificates', val: student.certificates.length, icon: Award, target: 'certificates' },
            ].map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setTab(s.target)}
                className="card flex items-center justify-between text-left cursor-pointer hover:border-gold-400 hover:shadow-md hover:-translate-y-0.5 transition group"
              >
                <div>
                  <div className="text-xs font-semibold text-imperial-500 group-hover:text-imperial-900">{s.label}</div>
                  <div className="font-serif text-3xl font-bold text-imperial-950 mt-1">{s.val}</div>
                  <div className="text-[10px] font-semibold text-gold-700 mt-0.5 opacity-80 group-hover:opacity-100">View Details →</div>
                </div>
                <div className="rounded-xl bg-gold-100 group-hover:bg-gold-200 p-3 text-gold-700 transition"><s.icon className="h-6 w-6" /></div>
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 card">
              <div className="flex justify-between items-center mb-4">
                <h2 className="font-serif text-2xl font-bold text-imperial-950">My Enrolled Examinations</h2>
                <Link href="/register/student" className="btn-gold py-1.5 px-3 text-xs">+ Register for New Exam</Link>
              </div>
              <div className="divide-y divide-ivory-200">
                {student.registrations.map((r: any) => (
                  <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-sm text-imperial-950">{r.examination.title}</div>
                      <div className="text-xs text-imperial-500">
                        Reg: {r.regNumber} • Exam Date: {formatDate(r.examination.examDate)}
                        {r.registrationSource === 'SCHOOL_PORTAL' && (
                          <span className="ml-2 inline-flex rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 text-[10px] font-bold">
                            Submitted by School
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-amber'}>{r.paymentStatus}</span>
                      <span className="badge-navy">{r.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card bg-imperial-950 text-ivory-50">
              <h3 className="font-serif text-xl font-bold text-gold-300 mb-3">Quick Actions</h3>
              <div className="space-y-2.5 text-xs">
                <button onClick={() => setTab('admit-cards')} className="w-full rounded-lg bg-imperial-900 hover:bg-imperial-800 p-3 text-left font-semibold flex justify-between">Download Admit Cards <IdCard className="h-4 w-4 text-gold-400" /></button>
                <button onClick={() => setTab('practice')} className="w-full rounded-lg bg-imperial-900 hover:bg-imperial-800 p-3 text-left font-semibold flex justify-between">Take Timed Practice Test <PlayCircle className="h-4 w-4 text-gold-400" /></button>
                <button onClick={() => setTab('certificates')} className="w-full rounded-lg bg-imperial-900 hover:bg-imperial-800 p-3 text-left font-semibold flex justify-between">Download Certificates <Award className="h-4 w-4 text-gold-400" /></button>
                <Link href="/register/student" className="w-full rounded-lg bg-gold-500 text-imperial-950 p-3 text-left font-bold flex justify-between">Register Another Olympiad →</Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="space-y-6 max-w-2xl">
          <div className="card space-y-4">
            <div className="flex flex-wrap items-center gap-5">
              <StudentPhotoAvatar
                studentUid={student.studentUid}
                hasPhoto={Boolean(student.photoUrl)}
                photoUpdatedAt={student.photoUpdatedAt}
                photoStatus={student.photoStatus}
                name={student.fullName}
                size="xl"
                showStatus
              />
              <div className="flex-1 min-w-[200px] space-y-1 text-xs">
                <h2 className="font-serif text-2xl font-bold text-imperial-950">{student.fullName}</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-gold-700 font-bold">{student.studentUid}</span>
                  <StudentVerificationBadge status={student.identityVerificationStatus} />
                </div>
                {student.school?.id && (
                  <div className="pt-1">
                    <DualBrandHeader
                      schoolId={student.school.id}
                      schoolName={student.school.schoolName}
                      schoolCode={student.school.schoolCode}
                      schoolLogoStatus={student.school.logoStatus}
                      schoolLogoUrl={student.school.logoStatus === 'APPROVED' && student.school.hasLogo ? `/api/schools/${encodeURIComponent(student.school.id)}/logo?v=${student.school.logoVersion || 0}` : null}
                      size="sm"
                      theme="light"
                    />
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-2">
                  <a href={`/api/students/${encodeURIComponent(student.studentUid)}/id-card/pdf`} className="btn-gold py-1.5 px-3 text-[11px] inline-flex items-center gap-1">
                    <Download className="h-3.5 w-3.5" /> Identity Card PDF
                  </a>
                  <a href={`/api/students/${encodeURIComponent(student.studentUid)}/profile/pdf`} className="btn-outline py-1.5 px-3 text-[11px] inline-flex items-center gap-1">
                    <Download className="h-3.5 w-3.5" /> Profile Dossier PDF
                  </a>
                </div>
                <p className="text-imperial-600 pt-1">
                  {student.photoUrl
                    ? student.photoStatus === 'VERIFIED'
                      ? 'Your passport photograph is verified and linked automatically to your Admit Cards, Attendance Sheet, Exam Portal, and Results.'
                      : student.photoStatus === 'REJECTED'
                      ? `Photograph rejected${student.photoRemarks ? `: ${student.photoRemarks}` : ''}. Please upload a clear replacement photograph below.`
                      : 'Your photograph is saved and awaiting council verification.'
                    : 'Photograph Pending: Please upload your passport-size photograph below so it appears automatically on your Admit Cards and Exam Portal.'}
                </p>
              </div>
            </div>
            <PassportPhotoUploader
              value={newPhotoUri}
              onChange={setNewPhotoUri}
              required={false}
              label={student.photoUrl ? 'Update / Replace Passport Photograph' : 'Upload Passport Size Photograph'}
            />
            {newPhotoUri && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={async () => {
                    setUploadingPhoto(true);
                    try {
                      const res = await fetch(`/api/students/${encodeURIComponent(student.studentUid)}/photo`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'upload', photoDataUri: newPhotoUri, reason: 'Student self-service upload' }),
                      });
                      const d = await res.json();
                      if (res.ok) {
                        setMsg(d.message || 'Photograph uploaded!');
                        setNewPhotoUri('');
                        load();
                      } else setMsg(d.error || 'Upload failed.');
                    } finally {
                      setUploadingPhoto(false);
                    }
                  }}
                  className="btn-gold text-xs"
                >
                  {uploadingPhoto ? 'Uploading…' : 'Save Photograph'}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={saveProfile} className="card space-y-4">
            <h2 className="font-serif text-2xl font-bold text-imperial-950">My Student Profile</h2>
            <div className="grid sm:grid-cols-2 gap-4 text-sm bg-ivory-100 rounded-xl p-4">
              <div><span className="text-xs text-imperial-500 block">Full Name</span><b>{student.fullName}</b></div>
              <div><span className="text-xs text-imperial-500 block">Student UID</span><b className="font-mono">{student.studentUid}</b></div>
              <div><span className="text-xs text-imperial-500 block">Email</span><b>{student.user.email}</b></div>
              <div><span className="text-xs text-imperial-500 block">School</span><b>{student.schoolName}</b></div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Section</label><input className="input" value={profileForm.section} onChange={(e) => setProfileForm({ ...profileForm, section: e.target.value })} /></div>
              <div><label className="label">Parent/Guardian Name</label><input className="input" value={profileForm.parentName} onChange={(e) => setProfileForm({ ...profileForm, parentName: e.target.value })} /></div>
              <div><label className="label">City</label><input className="input" value={profileForm.city} onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })} /></div>
              <div><label className="label">PIN Code</label><input className="input" value={profileForm.pinCode} onChange={(e) => setProfileForm({ ...profileForm, pinCode: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn-gold">Save Changes</button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pwForm) });
              const d = await res.json();
              if (res.ok) { setMsg('Password changed securely!'); setPwForm({ currentPassword: '', newPassword: '' }); }
              else setMsg(d.error || 'Could not update password.');
            }}
            className="card space-y-4"
          >
            <h3 className="font-serif text-xl font-bold text-imperial-950">Change Account Password</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Current Password</label><input required type="password" className="input" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} /></div>
              <div><label className="label">New Password (min 8 chars)</label><input required type="password" minLength={8} className="input" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn-primary text-xs">Update Password</button>
          </form>
          <StudentEditRequestPanel student={student} />
        </div>
      )}

      {tab === 'registrations' && (
        <div className="space-y-6">
          <div>
            <h2 className="font-serif text-2xl font-bold text-imperial-950">My Examination Registrations</h2>
            <p className="text-xs text-imperial-600">Track school verification status, School ID Card submissions, fee receipts, and refunds (24–48h SLA).</p>
          </div>
          <StudentVerificationTracker registrations={student.registrations || []} onUpdated={load} />
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr><th className="px-4 py-3">Reg. No.</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Fee</th><th className="px-4 py-3">Payment</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Receipt</th></tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {student.registrations.map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono font-bold text-xs">{r.regNumber}</td>
                    <td className="px-4 py-3 font-semibold">
                      {r.examination.title}
                      {r.registrationSource === 'SCHOOL_PORTAL' && (
                        <div className="text-[10px] font-bold text-amber-800 mt-0.5">
                          Registered by School{r.initiatedByName ? ` (${r.initiatedByName})` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">{formatCurrency(r.finalFee)}</td>
                    <td className="px-4 py-3"><span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : r.paymentStatus === 'REFUNDED' ? 'badge-navy' : 'badge-amber'}>{r.paymentStatus}</span></td>
                    <td className="px-4 py-3"><span className="badge-navy">{r.status}</span></td>
                    <td className="px-4 py-3 text-right">
                      <a href={`/api/receipts/${encodeURIComponent(r.regNumber)}/pdf`} className="text-xs font-bold text-gold-700 hover:underline inline-flex items-center gap-1"><Download className="h-3.5 w-3.5" /> PDF</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admit-cards' && (
        <div className="grid md:grid-cols-2 gap-5">
          {student.registrations.length === 0 ? (
            <div className="card text-sm text-imperial-500">No examination registrations found yet.</div>
          ) : (
            student.registrations.map((r: any) => {
              const released = Boolean(r.admitCard?.published);
              return (
                <div key={r.id} className={`card space-y-3 ${released ? 'border-emerald-300' : 'border-ivory-300'}`}>
                  <div className="flex justify-between items-center gap-2">
                    <span className="badge-navy">{r.examination.shortTitle}</span>
                    <span className={released ? 'badge-emerald' : 'badge-amber'}>
                      {released ? 'Admit Card Available' : 'Admit Card Not Released Yet'}
                    </span>
                  </div>
                  <h3 className="font-serif text-xl font-bold text-imperial-950">{r.examination.title}</h3>
                  {released ? (
                    <>
                      <div className="rounded-xl bg-ivory-100 p-3 text-xs space-y-1">
                        <div>Roll Number: <b className="font-mono text-imperial-950 text-sm">{r.admitCard.rollNumber}</b></div>
                        <div>Exam Date: <b>{formatDate(r.examination.examDate)}</b> ({r.examination.examTimeSlot})</div>
                        <div>Centre: <b>{r.admitCard.centre?.name || 'Online / School Centre'}</b></div>
                        <div>Seat No.: <b>{r.admitCard.seatNumber || 'TBA'}</b></div>
                        {r.admitCard.releasedAt && <div>Released On: <b>{formatDate(r.admitCard.releasedAt)}</b></div>}
                      </div>
                      <a href={`/api/admit-cards/${r.admitCard.id}/pdf`} className="btn-gold w-full text-xs">
                        <Download className="h-4 w-4" /> View &amp; Download Admit Card PDF
                      </a>
                    </>
                  ) : (
                    <div className="rounded-xl bg-ivory-100 border border-ivory-200 p-3.5 text-xs text-imperial-700 leading-relaxed">
                      <b>Admit Card Not Released Yet.</b> Registration confirmation and Admit Card issuance are separate processes. You will receive an email notification as soon as the Super Admin officially releases your Admit Card.
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'pyq-practice' && <StudentPracticePanel />}

      {tab === 'practice' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {examinations.map((ex: any) => {
              const enrolled = student.registrations.some((r: any) => r.examinationId === ex.id && r.status === 'APPROVED' && r.paymentStatus === 'PAID');
              return (
                <div key={ex.id} className="card flex flex-col justify-between space-y-4">
                  <div>
                    <span className="badge-navy mb-2">{ex.shortTitle} • {ex.examMode}</span>
                    <h3 className="font-serif text-xl font-bold text-imperial-950">{ex.title}</h3>
                    <div className="text-xs text-imperial-500 mt-1">{ex.durationMinutes} min • {ex._count.examQuestions} linked Qs</div>
                  </div>
                  <div className="space-y-2">
                    <button onClick={() => launchExam(ex.id, true)} className="btn-outline w-full text-xs"><PlayCircle className="h-4 w-4" /> Start Practice Test</button>
                    {enrolled && ex.examMode !== 'OFFLINE' && (
                      <button onClick={() => launchExam(ex.id, false)} className="btn-gold w-full text-xs">Launch Official Online Exam</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {student.attempts.length > 0 && (
            <div className="card">
              <h3 className="font-serif text-xl font-bold mb-3">Recent Attempt History</h3>
              <div className="divide-y divide-ivory-200 text-xs">
                {student.attempts.map((a: any) => (
                  <div key={a.id} className="py-2.5 flex justify-between items-center">
                    <span><b>{a.examination.shortTitle}</b> ({a.isPractice ? 'Practice' : 'Official'}) — {a.status}</span>
                    <span className="font-bold">{a.score !== null ? `${a.score}/${a.maxScore}` : 'In Progress'}</span>
                    <Link href={`/exam/${a.id}`} className="text-gold-700 font-bold hover:underline">{a.status === 'IN_PROGRESS' ? 'Resume' : 'Review'}</Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'results' && (
        <div className="space-y-4">
          {student.results.length === 0 ? (
            <div className="card text-center py-10 text-imperial-500">No published results yet.</div>
          ) : student.results.map((r: any) => (
            <div key={r.id} className="card border-gold-300 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <span className="badge-gold mb-1">{r.achievementCategory}</span>
                <h3 className="font-serif text-2xl font-bold text-imperial-950">{r.examination.title}</h3>
                <div className="text-xs text-imperial-500">Roll: {r.rollNumber} • Marks: <b>{r.marksObtained}/{r.totalMarks}</b></div>
              </div>
              <div className="flex flex-wrap gap-3 text-center items-center">
                <div className="rounded-xl bg-ivory-100 px-4 py-2"><div className="text-[10px] uppercase text-imperial-500">Score</div><div className="font-serif text-2xl font-bold text-imperial-950">{r.percentage}%</div></div>
                <div className="rounded-xl bg-ivory-100 px-4 py-2"><div className="text-[10px] uppercase text-imperial-500">National</div><div className="font-serif text-2xl font-bold text-gold-700">#{r.nationalRank ?? '—'}</div></div>
                <div className="rounded-xl bg-ivory-100 px-4 py-2"><div className="text-[10px] uppercase text-imperial-500">State</div><div className="font-serif text-2xl font-bold text-imperial-950">#{r.stateRank ?? '—'}</div></div>
                <div className="rounded-xl bg-ivory-100 px-4 py-2"><div className="text-[10px] uppercase text-imperial-500">School</div><div className="font-serif text-2xl font-bold text-imperial-950">#{r.schoolRank ?? '—'}</div></div>
                <a href={`/api/results/${encodeURIComponent(r.id)}/pdf`} className="btn-primary py-2 px-3 text-xs inline-flex items-center gap-1">
                  <Download className="h-3.5 w-3.5" /> Result Card PDF
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'analytics' && (
        <div className="card">
          <h2 className="font-serif text-2xl font-bold text-imperial-950 mb-4">Performance Analysis (%)</h2>
          {chartData.length === 0 ? (
            <p className="text-sm text-imperial-500">Complete an examination to view your analytical chart.</p>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E3D5" />
                  <XAxis dataKey="exam" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip />
                  <Bar dataKey="percentage" fill="#C59B38" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {tab === 'certificates' && (
        <div className="card border-gold-300 bg-gold-50/50 py-8 px-6 text-center space-y-2 max-w-2xl mx-auto">
          <Award className="h-9 w-9 text-gold-700 mx-auto" />
          <h3 className="font-serif text-xl font-bold text-imperial-950">Certificates Are Issued Through Schools</h3>
          <p className="text-sm text-imperial-700 leading-relaxed">
            Per THE IMPERIAL EXPRESS policy, official certificates and availability notifications are issued exclusively through your registered school’s School Portal. Please contact your school coordinator to receive your certificate.
          </p>
        </div>
      )}

      {tab === 'payments' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Order Ref.</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Method</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {student.registrations.flatMap((r: any) => r.payments.map((p: any) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs">{p.orderRef}</td>
                  <td className="px-4 py-3">{r.examination.shortTitle}</td>
                  <td className="px-4 py-3 font-bold">{formatCurrency(p.amount)}</td>
                  <td className="px-4 py-3">{p.method || p.gateway}</td>
                  <td className="px-4 py-3"><span className={p.status === 'SUCCESS' ? 'badge-emerald' : p.status === 'FAILED' ? 'badge-rose' : 'badge-amber'}>{p.status}</span></td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'schedule' && (
        <div className="card divide-y divide-ivory-200">
          {examinations.map((e: any) => (
            <div key={e.id} className="py-3.5 flex flex-wrap justify-between gap-2 text-sm">
              <div><b>{e.title}</b> <span className="text-xs text-imperial-500">({e.shortTitle})</span></div>
              <div className="font-semibold text-gold-700">{formatDate(e.examDate)} • {e.examTimeSlot}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'resources' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {resources.map((r: any) => (
            <div key={r.id} className="card flex flex-col justify-between">
              <div>
                <span className="badge-navy mb-2">{r.category.replace('_', ' ')}</span>
                <FileText className="h-5 w-5 text-gold-600 mb-1" />
                <div className="font-semibold text-sm text-imperial-950">{r.title}</div>
                <div className="text-xs text-imperial-500 mt-1">{r.subject}</div>
              </div>
              <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="btn-outline mt-4 text-xs"><Download className="h-3.5 w-3.5" /> Download PDF</a>
            </div>
          ))}
        </div>
      )}

      {tab === 'announcements' && (
        <div className="space-y-4">
          {announcements.map((a: any) => (
            <div key={a.id} className="card">
              <div className="flex justify-between mb-1"><span className="badge-gold">{a.category}</span><span className="text-xs text-imperial-500">{formatDate(a.publishedAt)}</span></div>
              <h3 className="font-serif text-xl font-bold text-imperial-950">{a.title}</h3>
              <p className="text-sm text-imperial-600 mt-1">{a.content}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'support' && (
        <MySupportTicketsPanel
          tickets={tickets || []}
          defaultCategory="STUDENT_REGISTRATION"
          onRefresh={load}
          notify={(m) => setMsg(m)}
        />
      )}
    </PortalShell>
  );
}
