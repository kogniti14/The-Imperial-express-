'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { PortalShell, NavItem } from '@/components/PortalShell';
import {
  LayoutDashboard, Building2, Users, Upload, Download, ClipboardList,
  CreditCard, IdCard, Calendar, Trophy, Award, Bell, LifeBuoy, CheckCircle2, AlertCircle, GraduationCap, Plus, Trash2, Database,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { DualBrandHeader } from '@/components/DualBrandHeader';
import { SchoolLogoUploader } from '@/components/SchoolLogoUploader';
import { MySupportTicketsPanel } from '@/components/MySupportTicketsPanel';
import { SchoolDailyReportsPanel } from '@/components/school/SchoolDailyReportsPanel';

export default function SchoolDashboardPage() {
  const router = useRouter();
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lockedMsg, setLockedMsg] = useState<string | null>(null);
  const [bulkExamId, setBulkExamId] = useState('');
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [bulkResult, setBulkResult] = useState<any>(null);
  const [uploading, setUploading] = useState(false);
  const [profileForm, setProfileForm] = useState<any>({});
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [logoUploadUri, setLogoUploadUri] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [teacherForm, setTeacherForm] = useState({ fullName: '', email: '', mobile: '', designation: 'Olympiad Coordinator', subject: 'Mathematics', experienceYears: '5', cooperationNote: '' });
  const [ticketForm, setTicketForm] = useState({ subject: '', category: 'SCHOOL', message: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/school/dashboard');
      if (res.status === 401) { router.push('/login/school'); return; }
      const json = await res.json();
      if (res.status === 403) { setLockedMsg(json.error || 'Pending Super Admin approval.'); return; }
      setData(json);
      if (json.examinations?.[0] && !bulkExamId) setBulkExamId(json.examinations[0].id);
      if (json.school) {
        setProfileForm({
          principalName: json.school.principalName,
          schoolContactNumber: json.school.schoolContactNumber,
          schoolAddress: json.school.schoolAddress,
          schoolWebsite: json.school.schoolWebsite || '',
          totalStudentStrength: json.school.totalStudentStrength,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [router, bulkExamId]);

  useEffect(() => { load(); }, [load]);

  async function handleBulkUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!bulkFile || !bulkExamId) return;
    setUploading(true);
    setErr(null);
    setMsg(null);
    setBulkResult(null);
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      fd.append('examinationId', bulkExamId);
      const res = await fetch('/api/school/bulk-register', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) setErr(json.error || 'Upload failed.');
      else {
        setBulkResult(json);
        setMsg(`Batch processed: ${json.createdCount} ${json.createdCount === 1 ? 'student' : 'students'} registered, ${json.skippedCount} skipped.`);
        load();
      }
    } finally {
      setUploading(false);
    }
  }

  async function settleBatchPayment(orderRef: string) {
    const res = await fetch('/api/payments/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderRef, method: 'NETBANKING', outcome: 'SUCCESS' }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      setMsg(`Batch payment verified! Txn Ref: ${json.transactionRef}`);
      setBulkResult(null);
      load();
    } else setErr(json.error || 'Payment verification failed.');
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/school/dashboard', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileForm),
    });
    if (res.ok) { setMsg('School profile updated.'); load(); }
  }

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticketForm),
    });
    if (res.ok) { setMsg('Support ticket raised!'); setTicketForm({ subject: '', category: 'SCHOOL', message: '' }); load(); }
  }

  async function addSchoolTeacher(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const res = await fetch('/api/school/teachers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(teacherForm),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      setMsg(`Teacher added (${json.teacher.teacherCode}). Super Admin can now review and issue Appreciation Certificates.`);
      setTeacherForm({ fullName: '', email: '', mobile: '', designation: 'Olympiad Coordinator', subject: 'Mathematics', experienceYears: '5', cooperationNote: '' });
      load();
    } else setErr(json.error || 'Could not add teacher.');
  }

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'profile', label: 'School Profile', icon: Building2 },
    { id: 'students', label: 'Student Management', icon: Users },
    { id: 'teachers', label: 'Teachers & Coordinators', icon: GraduationCap },
    { id: 'bulk', label: 'Bulk Registration', icon: Upload },
    { id: 'registrations', label: 'Registration History', icon: ClipboardList },
    { id: 'payments', label: 'Payment Management', icon: CreditCard },
    { id: 'admit-cards', label: 'Admit Cards', icon: IdCard },
    { id: 'schedule', label: 'Exam Schedule', icon: Calendar },
    { id: 'results', label: 'Results & Rankings', icon: Trophy },
    { id: 'certificates', label: 'Certificates', icon: Award },
    { id: 'daily-reports', label: 'My Daily Reports & Backups', icon: Database },
    { id: 'announcements', label: 'Announcements', icon: Bell },
    { id: 'support', label: 'Support Tickets', icon: LifeBuoy },
  ];

  if (lockedMsg) {
    return (
      <PortalShell portalLabel="School Portal" userName="Account Locked" navItems={navItems} activeTab={tab} onTabChange={setTab}>
        <div className="card max-w-xl mx-auto text-center py-12 space-y-4 border-amber-300 bg-amber-50/50">
          <AlertCircle className="h-12 w-12 text-amber-600 mx-auto" />
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Pending Super Admin Approval</h2>
          <p className="text-sm text-imperial-700">{lockedMsg}</p>
        </div>
      </PortalShell>
    );
  }

  if (loading || !data?.school) {
    return (
      <PortalShell portalLabel="School Portal" userName="Loading…" navItems={navItems} activeTab={tab} onTabChange={setTab}>
        <div className="card text-center py-12 text-imperial-500">Loading School Coordinator Portal…</div>
      </PortalShell>
    );
  }

  const { school, students, teachers = [], registrations, payments, results, certificates, examinations, announcements, tickets } = data;

  return (
    <PortalShell
      portalLabel="School Portal"
      userName={school.schoolName}
      userSubtitle={`${school.schoolCode} • ${school.status}`}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
    >
      {msg && <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 flex items-center gap-2"><CheckCircle2 className="h-4 w-4" /> {msg}</div>}
      {err && <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800 flex items-center gap-2"><AlertCircle className="h-4 w-4" /> {err}</div>}

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Enrolled Students', val: students.length, icon: Users },
              { label: 'Total Registrations', val: registrations.length, icon: ClipboardList },
              { label: 'Published Results', val: results.length, icon: Trophy },
              { label: 'School Certificates', val: certificates.length, icon: Award },
            ].map((s) => (
              <div key={s.label} className="card flex items-center justify-between">
                <div><div className="text-xs text-imperial-500 font-semibold">{s.label}</div><div className="font-serif text-3xl font-bold text-imperial-950 mt-1">{s.val}</div></div>
                <div className="rounded-xl bg-gold-100 p-3 text-gold-700"><s.icon className="h-6 w-6" /></div>
              </div>
            ))}
          </div>
          <div className="card flex flex-wrap items-center justify-between gap-4 border-gold-300 bg-gold-50/40">
            <div>
              <h2 className="font-serif text-2xl font-bold text-imperial-950">Bulk Student Registration</h2>
              <p className="text-xs text-imperial-600">Download the Excel template, populate student details, and register hundreds of scholars in one operation.</p>
            </div>
            <div className="flex gap-2">
              <a href="/api/school/bulk-template" className="btn-outline text-xs"><Download className="h-4 w-4" /> Download Template</a>
              <button onClick={() => setTab('bulk')} className="btn-gold text-xs"><Upload className="h-4 w-4" /> Upload Roster</button>
            </div>
          </div>
        </div>
      )}

      {tab === 'bulk' && (
        <div className="space-y-6 max-w-3xl">
          <form onSubmit={handleBulkUpload} className="card space-y-5">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h2 className="font-serif text-2xl font-bold text-imperial-950">Upload Student Roster (XLSX / CSV)</h2>
              <a href="/api/school/bulk-template" className="btn-outline py-1.5 px-3 text-xs"><Download className="h-4 w-4" /> Excel Template</a>
            </div>
            <div>
              <label className="label">Select Examination</label>
              <select className="input" value={bulkExamId} onChange={(e) => setBulkExamId(e.target.value)}>
                {examinations.map((ex: any) => <option key={ex.id} value={ex.id}>{ex.shortTitle} – {ex.title} ({formatCurrency(ex.fee)}/student)</option>)}
              </select>
            </div>
            <div>
              <label className="label">Upload Filled Excel / CSV File</label>
              <input required type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setBulkFile(e.target.files?.[0] || null)} className="input" />
            </div>
            <button type="submit" disabled={uploading} className="btn-gold"><Upload className="h-4 w-4" /> {uploading ? 'Processing Spreadsheet…' : 'Register Students in Bulk'}</button>
          </form>

          {bulkResult?.paymentOrder && (
            <div className="card border-2 border-gold-400 bg-gold-50/40 space-y-3">
              <h3 className="font-serif text-xl font-bold text-imperial-950">Batch Created: {bulkResult.batchRef}</h3>
              <div className="text-sm">Registered: <b>{bulkResult.createdCount}</b> • Skipped: <b>{bulkResult.skippedCount}</b> • Total Payable: <b>{formatCurrency(bulkResult.paymentOrder.amount)}</b></div>
              <button onClick={() => settleBatchPayment(bulkResult.paymentOrder.orderRef)} className="btn-primary text-xs">
                Verify &amp; Pay Consolidated Batch ({formatCurrency(bulkResult.paymentOrder.amount)})
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'teachers' && (
        <div className="space-y-6">
          <form onSubmit={addSchoolTeacher} className="card grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-2xl font-bold text-imperial-950">Add Teacher / Olympiad Coordinator</h2>
                <p className="text-xs text-imperial-600">Maintain your cooperating faculty records here. Teacher Appreciation Certificates are issued exclusively by the Super Admin.</p>
              </div>
              <span className="badge-gold">Certificates: Super Admin Authorised Only</span>
            </div>
            <input required className="input" placeholder="Teacher Full Name *" value={teacherForm.fullName} onChange={(e) => setTeacherForm({ ...teacherForm, fullName: e.target.value })} />
            <input required type="email" className="input" placeholder="Email Address *" value={teacherForm.email} onChange={(e) => setTeacherForm({ ...teacherForm, email: e.target.value })} />
            <input required maxLength={10} className="input" placeholder="10-Digit Mobile *" value={teacherForm.mobile} onChange={(e) => setTeacherForm({ ...teacherForm, mobile: e.target.value })} />
            <input required className="input" placeholder="Designation *" value={teacherForm.designation} onChange={(e) => setTeacherForm({ ...teacherForm, designation: e.target.value })} />
            <input required className="input" placeholder="Subject *" value={teacherForm.subject} onChange={(e) => setTeacherForm({ ...teacherForm, subject: e.target.value })} />
            <input type="number" min="0" className="input" placeholder="Experience (Years)" value={teacherForm.experienceYears} onChange={(e) => setTeacherForm({ ...teacherForm, experienceYears: e.target.value })} />
            <input className="input sm:col-span-2" placeholder="Cooperation note (e.g. Coordinated Olympiad mentorship)" value={teacherForm.cooperationNote} onChange={(e) => setTeacherForm({ ...teacherForm, cooperationNote: e.target.value })} />
            <button type="submit" className="btn-gold text-xs"><Plus className="h-4 w-4" /> Save Teacher Details</button>
          </form>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Designation &amp; Subject</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Appreciation Certificate</th>
                  <th className="px-4 py-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {teachers.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-imperial-500 text-xs">No teachers added yet. Use the form above to add your school faculty.</td></tr>
                ) : teachers.map((t: any) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono text-xs">{t.teacherCode}</td>
                    <td className="px-4 py-3 font-semibold">{t.fullName}</td>
                    <td className="px-4 py-3 text-xs">{t.designation}<br /><span className="text-gold-700 font-semibold">{t.subject}</span></td>
                    <td className="px-4 py-3 text-xs">{t.email}<br />{t.mobile}</td>
                    <td className="px-4 py-3 text-xs">
                      {(t.certificates || []).length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {t.certificates.map((c: any) => (
                            <a key={c.id} href={`/api/certificates/${c.id}/pdf`} className="inline-flex items-center gap-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-800 font-semibold hover:bg-emerald-100">
                              <Download className="h-3 w-3" /> PDF
                            </a>
                          ))}
                        </div>
                      ) : (
                        <span className="text-imperial-400">Pending Super Admin</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/school/teachers?id=${t.id}`, { method: 'DELETE' });
                          setMsg('Teacher removed.');
                          load();
                        }}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'students' && (
        <div className="space-y-4">
          <div className="flex justify-end"><a href="/api/school/bulk-register" className="btn-outline text-xs"><Download className="h-4 w-4" /> Export Student List (.xlsx)</a></div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Student UID</th><th className="px-4 py-3">Name</th><th className="px-4 py-3">Class</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Parent Mobile</th></tr></thead>
              <tbody className="divide-y divide-ivory-200">
                {students.map((s: any) => (
                  <tr key={s.id}><td className="px-4 py-3 font-mono text-xs">{s.studentUid}</td><td className="px-4 py-3 font-semibold">{s.fullName}</td><td className="px-4 py-3">Class {s.currentClass}-{s.section}</td><td className="px-4 py-3 text-xs">{s.user.email}</td><td className="px-4 py-3 text-xs">{s.parentMobile}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="space-y-6 max-w-2xl">
          <div className="card space-y-4 border-gold-300">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl font-bold text-imperial-950">School Logo &amp; Automatic Dual Branding</h2>
                <p className="text-xs text-imperial-600">
                  Your approved logo automatically appears alongside THE IMPERIAL EXPRESS logo on all Admit Cards, ID Cards, Result Cards, Attendance Sheets, and Certificates issued for your registered students.
                </p>
              </div>
              <DualBrandHeader
                schoolId={school.id}
                schoolName={school.schoolName}
                schoolCode={school.schoolCode}
                schoolLogoStatus={school.logoStatus}
                schoolLogoUrl={school.logoStatus === 'APPROVED' && school.hasLogo ? `/api/schools/${encodeURIComponent(school.id)}/logo?v=${school.logoVersion || 0}` : null}
                size="md"
                theme="light"
              />
            </div>
            <SchoolLogoUploader
              value={logoUploadUri}
              onChange={setLogoUploadUri}
              label="Upload or Replace Official School Logo"
              helper="Uploads require Super Admin verification before becoming active on new documents. Previously issued documents always preserve their original logo."
            />
            {logoUploadUri && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={async () => {
                    setUploadingLogo(true);
                    setErr(null);
                    try {
                      const res = await fetch(`/api/schools/${encodeURIComponent(school.id)}/logo`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ action: 'upload', logoDataUri: logoUploadUri, reason: 'School coordinator logo upload' }),
                      });
                      const json = await res.json();
                      if (res.ok) {
                        setMsg(json.message || 'School logo submitted for verification!');
                        setLogoUploadUri('');
                        load();
                      } else {
                        setErr(json.error || 'Could not upload logo.');
                      }
                    } finally {
                      setUploadingLogo(false);
                    }
                  }}
                  className="btn-gold text-xs"
                >
                  {uploadingLogo ? 'Submitting…' : 'Submit School Logo for Verification'}
                </button>
              </div>
            )}
          </div>

          <form onSubmit={saveProfile} className="card space-y-4">
            <h2 className="font-serif text-2xl font-bold text-imperial-950">School Profile</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Principal Name</label><input className="input" value={profileForm.principalName} onChange={(e) => setProfileForm({ ...profileForm, principalName: e.target.value })} /></div>
              <div><label className="label">Contact Number</label><input className="input" value={profileForm.schoolContactNumber} onChange={(e) => setProfileForm({ ...profileForm, schoolContactNumber: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className="label">Address</label><input className="input" value={profileForm.schoolAddress} onChange={(e) => setProfileForm({ ...profileForm, schoolAddress: e.target.value })} /></div>
              <div><label className="label">Website</label><input className="input" value={profileForm.schoolWebsite} onChange={(e) => setProfileForm({ ...profileForm, schoolWebsite: e.target.value })} /></div>
              <div><label className="label">Total Strength</label><input type="number" className="input" value={profileForm.totalStudentStrength} onChange={(e) => setProfileForm({ ...profileForm, totalStudentStrength: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn-gold">Update School Details</button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setErr(null);
              const res = await fetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pwForm) });
              const d = await res.json();
              if (res.ok) { setMsg('Password updated securely!'); setPwForm({ currentPassword: '', newPassword: '' }); }
              else setErr(d.error || 'Could not update password.');
            }}
            className="card space-y-4"
          >
            <h3 className="font-serif text-xl font-bold text-imperial-950">Change Coordinator Password</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Current Password</label><input required type="password" className="input" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} /></div>
              <div><label className="label">New Password (min 8 chars)</label><input required type="password" minLength={8} className="input" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} /></div>
            </div>
            <button type="submit" className="btn-primary text-xs">Update Password</button>
          </form>
        </div>
      )}

      {tab === 'registrations' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Reg. No.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Mode</th><th className="px-4 py-3">Payment</th><th className="px-4 py-3">Status</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {registrations.map((r: any) => (
                <tr key={r.id}><td className="px-4 py-3 font-mono text-xs">{r.regNumber}</td><td className="px-4 py-3 font-semibold">{r.student.fullName} (C{r.classLevel})</td><td className="px-4 py-3">{r.examination.shortTitle}</td><td className="px-4 py-3 text-xs">{r.mode}</td><td className="px-4 py-3"><span className={r.paymentStatus === 'PAID' ? 'badge-emerald' : 'badge-amber'}>{r.paymentStatus}</span></td><td className="px-4 py-3"><span className="badge-navy">{r.status}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-gold-300 bg-gold-50/50 px-4 py-3 text-xs text-imperial-900">
            <b>School Portal Payment Modes:</b> Authorized schools may pay via <b>Option A: Online Payment</b> or <b>Option B: Cash Payment</b> (with unique cash receipt number, collecting representative details &amp; confirmation). Confirmed payment records cannot be edited or deleted by school accounts.
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Order / Receipt Ref</th>
                  <th className="px-4 py-3">Batch / Mode</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Collector</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {payments.map((p: any) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono text-xs">
                      <div>{p.orderRef}</div>
                      {p.cashReceiptNumber && (
                        <div className="text-emerald-700 font-bold">{p.cashReceiptNumber}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>{p.batchRef || 'Individual'}</div>
                      <span className={p.paymentMode === 'CASH' ? 'badge-gold text-[10px]' : 'badge-navy text-[10px]'}>
                        {p.paymentMode || 'ONLINE'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-bold">{formatCurrency(p.amount)}</td>
                    <td className="px-4 py-3 text-xs text-imperial-600">
                      {p.collectedByName ? (
                        <>
                          <div>{p.collectedByName}</div>
                          {p.collectionDate && <div>{formatDate(p.collectionDate)}</div>}
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={p.status === 'SUCCESS' ? 'badge-emerald' : p.status === 'PENDING_CASH_CONFIRMATION' ? 'badge-gold' : 'badge-amber'}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {p.status === 'CREATED' && (
                        <>
                          <button onClick={() => settleBatchPayment(p.orderRef)} className="text-xs font-bold text-imperial-900 hover:underline">
                            Pay Online
                          </button>
                          <button
                            onClick={async () => {
                              const collector = window.prompt('Authorized collecting representative name:');
                              if (!collector || collector.trim().length < 2) return;
                              const dt = window.prompt('Collection date (YYYY-MM-DD):', new Date().toISOString().slice(0, 10));
                              if (!dt) return;
                              setErr(null);
                              const res = await fetch('/api/school/cash-payment', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action: 'record_cash',
                                  orderRef: p.orderRef,
                                  amountReceived: p.amount,
                                  collectionDate: dt,
                                  collectedByName: collector.trim(),
                                }),
                              });
                              const json = await res.json();
                              if (res.ok) {
                                setMsg(json.message || `Cash receipt ${json.cashReceiptNumber} recorded.`);
                                load();
                              } else {
                                setErr(json.error || 'Could not record cash receipt.');
                              }
                            }}
                            className="text-xs font-bold text-gold-700 hover:underline"
                          >
                            Record Cash
                          </button>
                        </>
                      )}
                      {p.status === 'PENDING_CASH_CONFIRMATION' && (
                        <button
                          onClick={async () => {
                            if (!window.confirm(`Confirm cash receipt ${p.cashReceiptNumber} for ${formatCurrency(p.amount)}? Confirmed records cannot be modified by school accounts.`)) return;
                            setErr(null);
                            const res = await fetch('/api/school/cash-payment', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ action: 'confirm_cash', paymentId: p.id }),
                            });
                            const json = await res.json();
                            if (res.ok) {
                              setMsg(`Cash receipt ${p.cashReceiptNumber} confirmed! Confirmation emails sent.`);
                              load();
                            } else {
                              setErr(json.error || 'Could not confirm cash receipt.');
                            }
                          }}
                          className="text-xs font-bold text-emerald-700 hover:underline"
                        >
                          Confirm Cash
                        </button>
                      )}
                      {p.status === 'SUCCESS' && (
                        <span className="text-[11px] font-semibold text-emerald-700">Confirmed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admit-cards' && (
        <div className="space-y-4">
          {registrations.some((r: any) => r.admitCard?.published) ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 font-semibold">
              Admit Cards Released: Authorized School Coordinator may view and download Admit Cards ONLY for students registered under your school below.
            </div>
          ) : (
            <div className="rounded-xl border border-gold-300 bg-gold-50/60 px-4 py-3 text-xs text-imperial-900">
              <b>Admit Cards Not Released Yet.</b> Once the Super Admin officially releases Admit Cards for your registered students, you will receive an email notification and download links will appear below.
            </div>
          )}
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Roll No.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">PDF</th></tr></thead>
              <tbody className="divide-y divide-ivory-200">
                {registrations.map((r: any) => {
                  const released = Boolean(r.admitCard?.published);
                  return (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono font-bold text-xs">{released ? r.admitCard.rollNumber : '—'}</td>
                      <td className="px-4 py-3">{r.student.fullName}</td>
                      <td className="px-4 py-3">{r.examination.shortTitle}</td>
                      <td className="px-4 py-3"><span className={released ? 'badge-emerald' : 'badge-amber'}>{released ? 'RELEASED' : 'NOT RELEASED YET'}</span></td>
                      <td className="px-4 py-3 text-right">{released ? <a href={`/api/admit-cards/${r.admitCard.id}/pdf`} className="text-xs font-bold text-gold-700 hover:underline">Download</a> : <span className="text-[11px] text-imperial-400">Pending</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'schedule' && (
        <div className="card divide-y divide-ivory-200">{examinations.map((e: any) => <div key={e.id} className="py-3 flex justify-between text-sm"><b>{e.title}</b><span className="font-semibold text-gold-700">{formatDate(e.examDate)} • {e.examTimeSlot}</span></div>)}</div>
      )}

      {tab === 'results' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-gold-300 bg-gold-50/50 px-4 py-2.5 text-xs font-semibold text-imperial-800">
            Read-only view: Answer script checking, marks updates, result publication, and certificate issuance are performed exclusively by The Imperial Express Super Admin &amp; Evaluation Team.
          </div>
          <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">School Rank</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Score</th><th className="px-4 py-3">National Rank</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {results.map((r: any) => (
                <tr key={r.id}><td className="px-4 py-3 font-bold">#{r.schoolRank ?? '—'}</td><td className="px-4 py-3 font-semibold">{r.student.fullName}</td><td className="px-4 py-3">{r.examination.shortTitle}</td><td className="px-4 py-3 font-bold">{r.percentage}%</td><td className="px-4 py-3"><span className="badge-gold">#{r.nationalRank ?? '—'}</span></td></tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {tab === 'certificates' && (
        <div className="grid sm:grid-cols-2 gap-4">
          {certificates.map((c: any) => (
            <div key={c.id} className="card flex justify-between items-center gap-3">
              <div><div className="font-bold text-sm">{c.recipientName}</div><div className="text-xs text-imperial-500">{c.category} • {c.verificationCode}</div></div>
              <a href={`/api/certificates/${c.id}/pdf`} className="btn-outline py-1.5 px-3 text-xs"><Download className="h-3.5 w-3.5" /> PDF</a>
            </div>
          ))}
        </div>
      )}

      {tab === 'daily-reports' && (
        <SchoolDailyReportsPanel />
      )}

      {tab === 'announcements' && <div className="space-y-3">{announcements.map((a: any) => <div key={a.id} className="card"><h3 className="font-serif text-xl font-bold">{a.title}</h3><p className="text-sm text-imperial-600 mt-1">{a.content}</p></div>)}</div>}

      {tab === 'support' && (
        <MySupportTicketsPanel
          tickets={tickets || []}
          defaultCategory="SCHOOL_REGISTRATION"
          onRefresh={load}
          notify={(m) => setMsg(m)}
        />
      )}
    </PortalShell>
  );
}
