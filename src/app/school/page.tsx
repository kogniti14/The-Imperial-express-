'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { PortalShell, NavItem } from '@/components/PortalShell';
import {
  LayoutDashboard, Building2, Users, Upload, Download, ClipboardList,
  CreditCard, IdCard, Calendar, Trophy, Award, Bell, LifeBuoy, CheckCircle2, AlertCircle,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';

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

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'profile', label: 'School Profile', icon: Building2 },
    { id: 'students', label: 'Student Management', icon: Users },
    { id: 'bulk', label: 'Bulk Registration', icon: Upload },
    { id: 'registrations', label: 'Registration History', icon: ClipboardList },
    { id: 'payments', label: 'Payment Management', icon: CreditCard },
    { id: 'admit-cards', label: 'Admit Cards', icon: IdCard },
    { id: 'schedule', label: 'Exam Schedule', icon: Calendar },
    { id: 'results', label: 'Results & Rankings', icon: Trophy },
    { id: 'certificates', label: 'Certificates', icon: Award },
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

  const { school, students, registrations, payments, results, certificates, examinations, announcements, tickets } = data;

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
        <form onSubmit={saveProfile} className="card max-w-2xl space-y-4">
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
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Order Ref</th><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {payments.map((p: any) => (
                <tr key={p.id}><td className="px-4 py-3 font-mono text-xs">{p.orderRef}</td><td className="px-4 py-3 text-xs">{p.batchRef || 'Individual'}</td><td className="px-4 py-3 font-bold">{formatCurrency(p.amount)}</td><td className="px-4 py-3"><span className={p.status === 'SUCCESS' ? 'badge-emerald' : 'badge-amber'}>{p.status}</span></td><td className="px-4 py-3 text-right">{p.status === 'CREATED' && <button onClick={() => settleBatchPayment(p.orderRef)} className="text-xs font-bold text-gold-700 hover:underline">Pay Now</button>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'admit-cards' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase"><tr><th className="px-4 py-3">Roll No.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Examination</th><th className="px-4 py-3">Published</th><th className="px-4 py-3 text-right">PDF</th></tr></thead>
            <tbody className="divide-y divide-ivory-200">
              {registrations.filter((r: any) => r.admitCard).map((r: any) => (
                <tr key={r.id}><td className="px-4 py-3 font-mono font-bold text-xs">{r.admitCard.rollNumber}</td><td className="px-4 py-3">{r.student.fullName}</td><td className="px-4 py-3">{r.examination.shortTitle}</td><td className="px-4 py-3"><span className={r.admitCard.published ? 'badge-emerald' : 'badge-amber'}>{r.admitCard.published ? 'YES' : 'NO'}</span></td><td className="px-4 py-3 text-right">{r.admitCard.published && <a href={`/api/admit-cards/${r.admitCard.id}/pdf`} className="text-xs font-bold text-gold-700 hover:underline">Download</a>}</td></tr>
              ))}
            </tbody>
          </table>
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

      {tab === 'announcements' && <div className="space-y-3">{announcements.map((a: any) => <div key={a.id} className="card"><h3 className="font-serif text-xl font-bold">{a.title}</h3><p className="text-sm text-imperial-600 mt-1">{a.content}</p></div>)}</div>}

      {tab === 'support' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={createTicket} className="card space-y-4">
            <h3 className="font-serif text-xl font-bold">Raise School Support Ticket</h3>
            <div><label className="label">Subject</label><input required className="input" value={ticketForm.subject} onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })} /></div>
            <div><label className="label">Message</label><textarea required rows={4} className="input" value={ticketForm.message} onChange={(e) => setTicketForm({ ...ticketForm, message: e.target.value })} /></div>
            <button type="submit" className="btn-gold">Submit Ticket</button>
          </form>
          <div className="space-y-3">{tickets.map((t: any) => <div key={t.id} className="card"><div className="flex justify-between text-xs"><b className="font-mono">{t.ticketNumber}</b><span className="badge-navy">{t.status}</span></div><div className="font-bold text-sm mt-1">{t.subject}</div><p className="text-xs text-imperial-600">{t.message}</p></div>)}</div>
        </div>
      )}
    </PortalShell>
  );
}
