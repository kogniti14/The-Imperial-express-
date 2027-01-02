'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';
import { PassportPhotoUploader } from '@/components/PassportPhotoUploader';
import { PolicyAcceptanceCheckbox } from '@/components/PolicyAcceptanceCheckbox';
import { OnlinePaymentComingSoon } from '@/components/OnlinePaymentComingSoon';
import { SchoolExistingStudentExamRegPanel } from '@/components/school/SchoolExistingStudentExamRegPanel';
import { GUARDIAN_CONSENT_TEXT, POLICY_VALIDATION_ERROR, GUARDIAN_CONSENT_ERROR } from '@/lib/policy-constants';
import { formatCurrency } from '@/lib/utils';
import {
  BulkActionToolbar,
  SelectAllCheckbox,
  exportRowsToCsv,
  useRowSelection,
} from '@/components/ui/UniversalBulkSelection';

type PanelMode = 'list' | 'single' | 'bulk' | 'exam-reg';

const EMPTY_SINGLE = {
  fullName: '',
  dateOfBirth: '',
  gender: '',
  parentName: '',
  parentMobile: '',
  email: '',
  currentClass: '',
  section: 'A',
  residentialAddress: '',
  photoDataUri: '',
  examinationId: '',
  paymentMode: 'ONLINE' as 'ONLINE' | 'CASH',
  parentConsent: false,
  policyAccepted: false,
};

export function SchoolStudentManagementPanel({
  initialMode = 'list',
  onChanged,
  onSettlePayment,
}: {
  initialMode?: PanelMode;
  onChanged?: () => void;
  onSettlePayment?: (orderRef: string) => void;
}) {
  const [mode, setMode] = useState<PanelMode>(initialMode);
  const [loading, setLoading] = useState(true);
  const [school, setSchool] = useState<any>(null);
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(false);

  useEffect(() => {
    fetch('/api/public/payment-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const en = d?.enabled === true;
        setOnlinePaymentEnabled(en);
        if (!en) {
          setSingle((s) => ({ ...s, paymentMode: 'CASH' }));
          setBulkPaymentMode('CASH');
        }
      })
      .catch(() => {
        setOnlinePaymentEnabled(false);
        setSingle((s) => ({ ...s, paymentMode: 'CASH' }));
        setBulkPaymentMode('CASH');
      });
  }, []);
  const [activeSession, setActiveSession] = useState('2026-27');
  const [summary, setSummary] = useState({ total: 0, active: 0, pendingReg: 0, incompleteProfiles: 0, rejectedReg: 0, examRegistered: 0 });
  const [students, setStudents] = useState<any[]>([]);
  const [openExams, setOpenExams] = useState<any[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Filters
  const [q, setQ] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [examFilter, setExamFilter] = useState('');

  // Single registration form
  const [single, setSingle] = useState(EMPTY_SINGLE);
  const [singleAttempted, setSingleAttempted] = useState(false);
  const [savingSingle, setSavingSingle] = useState(false);
  const [singlePendingPayment, setSinglePendingPayment] = useState<any>(null);

  // Bulk registration wizard state
  const [bulkExamId, setBulkExamId] = useState('');
  const [bulkPaymentMode, setBulkPaymentMode] = useState<'ONLINE' | 'CASH'>('ONLINE');
  const [bulkFile, setBulkFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [previewTab, setPreviewTab] = useState<'VALID' | 'ERROR' | 'DUPLICATE' | 'INCOMPLETE'>('VALID');
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkReport, setBulkReport] = useState<any>(null);

  // View / Edit modal
  const [viewStudent, setViewStudent] = useState<any>(null);
  const [editStudent, setEditStudent] = useState<any>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/school/students', { cache: 'no-store' });
      const d = await res.json();
      if (res.ok) {
        setSchool(d.school);
        setActiveSession(d.activeSession || '2026-27');
        if (d.summary) setSummary(d.summary);
        setStudents(Array.isArray(d.students) ? d.students : []);
        setOpenExams(Array.isArray(d.openExams) ? d.openExams : []);
      } else {
        setErr(d.error || 'Could not load student roster.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function submitSingle(e: React.FormEvent) {
    e.preventDefault();
    setSingleAttempted(true);
    setErr(null);
    setMsg(null);
    if (!single.examinationId) {
      setErr('Please select an examination to continue.');
      return;
    }
    if (!single.policyAccepted) {
      setErr(POLICY_VALIDATION_ERROR);
      return;
    }
    if (!single.parentConsent) {
      setErr(GUARDIAN_CONSENT_ERROR);
      return;
    }
    if (!single.photoDataUri) {
      setErr('Passport Size Photograph is Required.');
      return;
    }
    setSavingSingle(true);
    try {
      const res = await fetch('/api/school/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...single,
          academicSession: activeSession,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'Could not register student.');
      } else {
        setMsg(d.message || `Student ID ${d.student?.studentUid} generated. Pending payment to complete registration.`);
        setSinglePendingPayment(d);
        setSingle(EMPTY_SINGLE);
        setSingleAttempted(false);
        await load();
        onChanged?.();
      }
    } catch {
      setErr('Network error while registering student. Your entered details remain preserved.');
    } finally {
      setSavingSingle(false);
    }
  }

  async function runBulkPreview(e: React.FormEvent) {
    e.preventDefault();
    if (!bulkExamId) {
      setErr('Please select an examination to continue.');
      return;
    }
    if (!bulkFile) {
      setErr('Please upload an Excel (.xlsx) or CSV (.csv) file first.');
      return;
    }
    setBulkBusy(true);
    setErr(null);
    setMsg(null);
    setPreviewData(null);
    setBulkReport(null);
    setConfirmBulk(false);
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      fd.append('mode', 'preview');
      fd.append('paymentMode', bulkPaymentMode);
      if (bulkExamId) fd.append('examinationId', bulkExamId);
      const res = await fetch('/api/school/bulk-register', { method: 'POST', body: fd });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'Could not validate spreadsheet.');
      } else {
        setPreviewData(d);
        if (d.summary.valid > 0) setPreviewTab('VALID');
        else if (d.summary.errors > 0) setPreviewTab('ERROR');
        else if (d.summary.incomplete > 0) setPreviewTab('INCOMPLETE');
        else setPreviewTab('DUPLICATE');
      }
    } catch {
      setErr('Network error while validating spreadsheet.');
    } finally {
      setBulkBusy(false);
    }
  }

  async function commitBulkImport() {
    if (!bulkFile || !confirmBulk) return;
    setBulkBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      fd.append('mode', 'commit');
      fd.append('paymentMode', bulkPaymentMode);
      if (bulkExamId) fd.append('examinationId', bulkExamId);
      const res = await fetch('/api/school/bulk-register', { method: 'POST', body: fd });
      const d = await res.json();
      if (!res.ok) {
        setErr(d.error || 'Bulk registration failed.');
      } else {
        setBulkReport(d);
        setPreviewData(null);
        setConfirmBulk(false);
        setMsg(`Batch ${d.batchRef} completed: ${d.summary.created} registered with auto-generated Student IDs, ${d.summary.duplicates} duplicates, ${d.summary.errors + d.summary.incomplete + d.summary.failed} requiring correction.`);
        await load();
        onChanged?.();
      }
    } catch {
      setErr('Network error while processing bulk registration.');
    } finally {
      setBulkBusy(false);
    }
  }

  async function downloadImportReport() {
    if (!bulkReport) return;
    const res = await fetch('/api/school/bulk-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'export_report',
        batchRef: bulkReport.batchRef,
        created: bulkReport.created || [],
        errors: [...(bulkReport.invalid || []), ...(bulkReport.failed || []).map((f: any) => ({ rowNumber: f.rowNumber, category: 'FAILED', fullName: f.fullName, parentMobile: f.parentMobile, reason: f.reason }))],
        duplicates: bulkReport.duplicates || [],
      }),
    });
    if (!res.ok) {
      setErr('Could not generate Excel report.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bulk-Import-Report-${bulkReport.batchRef}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadFailedCsv() {
    if (!bulkReport) return;
    const rowsToFix = [
      ...(bulkReport.invalid || []),
      ...(bulkReport.failed || []).map((f: any) => f.raw || f),
    ];
    if (rowsToFix.length === 0) return;
    const headers = ['full_name', 'date_of_birth', 'gender', 'parent_name', 'parent_mobile', 'email', 'current_class', 'section', 'academic_session', 'residential_address'];
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [
      headers.join(','),
      ...rowsToFix.map((r: any) => headers.map((h) => esc(
        h === 'full_name' ? r.fullName :
        h === 'date_of_birth' ? r.dateOfBirth :
        h === 'gender' ? r.gender :
        h === 'parent_name' ? r.parentName :
        h === 'parent_mobile' ? r.parentMobile :
        h === 'email' ? r.email :
        h === 'current_class' ? r.currentClass :
        h === 'section' ? r.section :
        h === 'academic_session' ? r.academicSession :
        r.residentialAddress
      )).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Retry-Rows-${bulkReport.batchRef}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function toggleStudentActive(s: any) {
    const next = !s.isActive;
    if (!window.confirm(`${next ? 'Restore' : 'Disable'} access for ${s.fullName} (${s.studentUid})?`)) return;
    const res = await fetch('/api/school/students', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: s.id, action: 'TOGGLE_ACTIVE', isActive: next }),
    });
    const d = await res.json();
    if (!res.ok) setErr(d.error || 'Could not update status.');
    else {
      setMsg(`Student access ${next ? 'restored' : 'disabled'}.`);
      load();
    }
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editStudent) return;
    setSavingEdit(true);
    setErr(null);
    try {
      const res = await fetch('/api/school/students', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: editStudent.id, ...editForm }),
      });
      const d = await res.json();
      if (!res.ok) setErr(d.error || 'Could not update student.');
      else {
        setMsg(`Updated ${editStudent.fullName} (${editStudent.studentUid}).`);
        setEditStudent(null);
        load();
      }
    } finally {
      setSavingEdit(false);
    }
  }

  const sessions = Array.from(new Set(students.map((s) => s.academicSession).filter(Boolean)));
  const sections = Array.from(new Set(students.map((s) => s.section).filter(Boolean)));
  const filtered = students.filter((s) => {
    if (q.trim()) {
      const term = q.trim().toLowerCase();
      if (![s.fullName, s.studentUid, s.parentMobile, s.parentName, s.email].some((v) => String(v || '').toLowerCase().includes(term))) {
        return false;
      }
    }
    if (classFilter && String(s.currentClass) !== classFilter) return false;
    if (sectionFilter && String(s.section || '') !== sectionFilter) return false;
    if (sessionFilter && String(s.academicSession || '') !== sessionFilter) return false;
    if (statusFilter === 'ACTIVE' && !s.isActive) return false;
    if (statusFilter === 'DISABLED' && s.isActive) return false;
    if (statusFilter === 'INCOMPLETE' && s.profileStatus === 'COMPLETED' && s.hasPhoto) return false;
    if (examFilter === 'REGISTERED' && s.regCount === 0) return false;
    if (examFilter === 'UNREGISTERED' && s.regCount > 0) return false;
    if (examFilter === 'PENDING_PAY' && !s.hasPendingReg) return false;
    if (examFilter === 'REJECTED' && !s.hasRejectedReg) return false;
    return true;
  });
  const sel = useRowSelection(filtered.map((s) => s.id), filtered.length);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);

  async function runBulkStudents(actionId: string) {
    const target = filtered.filter((s) => sel.isSelected(s.id));
    if (actionId === 'EXPORT') {
      exportRowsToCsv(
        'Selected-School-Students.csv',
        ['Student ID', 'Full Name', 'Class', 'Section', 'Parent Name', 'Parent Mobile', 'Session', 'Profile Status', 'Payment Status'],
        target.map((s) => [s.studentUid, s.fullName, s.currentClass, s.section || 'A', s.parentName, s.parentMobile, s.academicSession, s.profileStatus, s.latestRegistration?.paymentStatus || 'UNPAID'])
      );
      setMsg(`Exported ${target.length} selected student(s).`);
      return;
    }
    setBulkActionBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fetch('/api/school/students', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'BULK_ACTION', bulkOp: actionId, studentIds: sel.selectedIds }),
      });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Bulk action failed.');
      else {
        setMsg(d.message || `Updated ${d.succeeded} student(s).`);
        sel.clearSelection();
        await load();
      }
    } finally {
      setBulkActionBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Dual Prominent Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">Student Management</h2>
          <p className="text-xs text-imperial-600">
            {school?.schoolName} ({school?.schoolCode}) &bull; Student IDs are <b>automatically generated</b> centrally upon registration.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setMode('single'); setErr(null); setMsg(null); }}
            className={mode === 'single' ? 'btn-gold text-xs' : 'btn-primary text-xs'}
          >
            <Plus className="h-4 w-4" /> Register Single Student
          </button>
          <button
            type="button"
            onClick={() => { setMode('bulk'); setErr(null); setMsg(null); }}
            className={mode === 'bulk' ? 'btn-gold text-xs' : 'btn-outline text-xs'}
          >
            <Upload className="h-4 w-4" /> Bulk Student Registration
          </button>
          <button
            type="button"
            onClick={() => { setMode('exam-reg'); setErr(null); setMsg(null); }}
            className={mode === 'exam-reg' ? 'btn-gold text-xs' : 'btn-outline text-xs'}
          >
            <ShieldCheck className="h-4 w-4" /> Examination Registration
          </button>
          <a href="/api/school/bulk-register" className="btn-outline text-xs">
            <Download className="h-4 w-4" /> Export (.xlsx)
          </a>
        </div>
      </div>

      {/* Mode Switch Pills */}
      {mode !== 'list' && (
        <div>
          <button type="button" onClick={() => setMode('list')} className="text-xs font-bold text-imperial-700 hover:underline">
            ← Back to Student Management Table ({summary.total})
          </button>
        </div>
      )}

      {mode === 'exam-reg' && (
        <SchoolExistingStudentExamRegPanel
          onChanged={() => {
            load();
            onChanged?.();
          }}
        />
      )}

      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> <span>{err}</span>
        </div>
      )}

      {/* KPI Strip (Clickable Filters) */}
      {mode !== 'exam-reg' && (
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
        {[
          { label: 'Total Registered', val: summary.total, cls: 'text-imperial-950', sf: '' },
          { label: 'Active Students', val: summary.active, cls: 'text-emerald-700', sf: 'ACTIVE' },
          { label: 'Pending Reg.', val: summary.pendingReg, cls: 'text-amber-700', sf: 'PENDING_PAY' },
          { label: 'Incomplete Profiles', val: summary.incompleteProfiles, cls: 'text-sky-700', sf: 'INCOMPLETE' },
          { label: 'Rejected Reg.', val: summary.rejectedReg, cls: 'text-rose-700', sf: 'REJECTED' },
          { label: 'Exam-Registered', val: summary.examRegistered, cls: 'text-gold-700', sf: 'REGISTERED' },
        ].map((k) => {
          const isActive = mode === 'list' && statusFilter === k.sf;
          return (
            <button
              key={k.label}
              type="button"
              onClick={() => { setMode('list'); setStatusFilter(k.sf); }}
              className={`card p-3 cursor-pointer hover:border-gold-400 hover:shadow-md transition text-center ${isActive ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
            >
              <div className="text-[10px] font-bold uppercase text-imperial-500">{k.label}</div>
              <div className={`text-2xl font-bold mt-0.5 tabular-nums ${k.cls}`}>{k.val}</div>
              <div className="text-[9px] text-imperial-400">View →</div>
            </button>
          );
        })}
      </div>
      )}

      {/* MODE: SINGLE STUDENT REGISTRATION */}
      {mode === 'single' && (
        <form onSubmit={submitSingle} className="card space-y-5 border-gold-300">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-200 pb-3">
            <div>
              <h3 className="font-serif text-xl font-bold text-imperial-950">Single Student Registration</h3>
              <p className="text-xs text-imperial-600">School details are locked automatically from your verified account.</p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-imperial-950 text-gold-300 px-3 py-1 text-[10px] font-bold uppercase">
              <Lock className="h-3 w-3" /> Student ID: Auto-Generated
            </span>
          </div>

          {/* Read-only School Mapping Strip */}
          <div className="grid sm:grid-cols-4 gap-3 rounded-xl bg-ivory-100 border border-ivory-300 p-3 text-xs">
            <div><span className="text-imperial-500 block text-[10px] uppercase font-bold">School Name</span><b>{school?.schoolName}</b></div>
            <div><span className="text-imperial-500 block text-[10px] uppercase font-bold">School ID</span><b className="font-mono">{school?.schoolCode}</b></div>
            <div><span className="text-imperial-500 block text-[10px] uppercase font-bold">UDISE Code</span><b className="font-mono">{school?.udiseCode || '—'}</b></div>
            <div><span className="text-imperial-500 block text-[10px] uppercase font-bold">Academic Session</span><b>{activeSession}</b></div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="label">Student Full Name *</label>
              <input className={`input ${singleAttempted && single.fullName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`} required value={single.fullName} onChange={(e) => setSingle({ ...single, fullName: e.target.value })} />
            </div>
            <div>
              <label className="label">Date of Birth *</label>
              <input type="date" className={`input ${singleAttempted && !single.dateOfBirth ? 'border-rose-400 bg-rose-50/40' : ''}`} required value={single.dateOfBirth} onChange={(e) => setSingle({ ...single, dateOfBirth: e.target.value })} />
            </div>
            <div>
              <label className="label">Gender *</label>
              <select className={`input ${singleAttempted && !single.gender ? 'border-rose-400 bg-rose-50/40' : ''}`} required value={single.gender} onChange={(e) => setSingle({ ...single, gender: e.target.value })}>
                <option value="">Select Gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="label">Class *</label>
              <select className={`input ${singleAttempted && !single.currentClass ? 'border-rose-400 bg-rose-50/40' : ''}`} required value={single.currentClass} onChange={(e) => setSingle({ ...single, currentClass: e.target.value })}>
                <option value="">Select Class</option>
                {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => <option key={c} value={c}>Class {c}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Section</label>
              <input className="input" value={single.section} onChange={(e) => setSingle({ ...single, section: e.target.value })} placeholder="A" />
            </div>
            <div>
              <label className="label">Parent / Guardian Name *</label>
              <input className={`input ${singleAttempted && single.parentName.trim().length < 2 ? 'border-rose-400 bg-rose-50/40' : ''}`} required value={single.parentName} onChange={(e) => setSingle({ ...single, parentName: e.target.value })} />
            </div>
            <div>
              <label className="label">Parent / Guardian Mobile *</label>
              <input className={`input ${singleAttempted && !/^[6-9]\d{9}$/.test(single.parentMobile.replace(/\D/g, '').slice(-10)) ? 'border-rose-400 bg-rose-50/40' : ''}`} maxLength={10} required value={single.parentMobile} onChange={(e) => setSingle({ ...single, parentMobile: e.target.value.replace(/\D/g, '') })} placeholder="10-digit mobile" />
            </div>
            <div>
              <label className="label">Student / Parent Email (Optional)</label>
              <input type="email" className="input" value={single.email} onChange={(e) => setSingle({ ...single, email: e.target.value })} placeholder="Optional for portal login" />
            </div>
            <div>
              <label className="label">Residential Address (Optional)</label>
              <input className="input" value={single.residentialAddress} onChange={(e) => setSingle({ ...single, residentialAddress: e.target.value })} placeholder="Defaults to school address" />
            </div>
          </div>

          <div className="rounded-xl border border-gold-300 bg-gold-50/40 p-4 space-y-3">
            <div className="text-xs font-bold text-imperial-950">
              Examination selection and successful payment are mandatory to complete student registration.
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Select Examination * (Mandatory)</label>
                <select
                  required
                  className={`input ${singleAttempted && !single.examinationId ? 'border-rose-400 bg-rose-50/40' : ''}`}
                  value={single.examinationId}
                  onChange={(e) => setSingle({ ...single, examinationId: e.target.value })}
                >
                  <option value="">-- Select a Live Examination --</option>
                  {openExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.shortTitle || ex.title} — {formatCurrency(ex.fee)} ({(ex.eligibleClassesList || []).length > 0 ? `Classes ${ex.eligibleClassesList.join(', ')}` : 'All Classes'})
                    </option>
                  ))}
                </select>
                {!single.examinationId && (
                  <p className="text-[11px] font-semibold text-amber-800 mt-1">
                    {openExams.length === 0
                      ? 'No live examinations are currently open for registration. Contact Super Admin.'
                      : 'Please select an examination to continue.'}
                  </p>
                )}
              </div>
              <div>
                <label className="label">Payment Mode (School Portal) *</label>
                <select className="input" value={onlinePaymentEnabled ? single.paymentMode : 'CASH'} onChange={(e) => setSingle({ ...single, paymentMode: e.target.value === 'CASH' ? 'CASH' : 'ONLINE' })}>
                  <option value="ONLINE" disabled={!onlinePaymentEnabled}>
                    {onlinePaymentEnabled ? 'Online Payment (Gateway Verification)' : 'Online Payment – Coming Soon (Disabled)'}
                  </option>
                  <option value="CASH">Cash Payment (Requires Receipt Confirmation)</option>
                </select>
                {!onlinePaymentEnabled ? (
                  <p className="text-[10px] text-amber-800 font-semibold mt-1">Online Payment – Coming Soon. Authorised School Cash Payment remains active.</p>
                ) : (
                  <p className="text-[10px] text-imperial-500 mt-1">Registration stays PENDING PAYMENT until verified &amp; confirmed.</p>
                )}
              </div>
            </div>
            {(() => {
              const sel = openExams.find((ex) => ex.id === single.examinationId);
              if (!sel) return null;
              const classMismatch = single.currentClass && (sel.eligibleClassesList || []).length > 0 && !sel.eligibleClassesList.includes(String(single.currentClass));
              return (
                <div className={`rounded-lg border p-3 text-xs flex flex-wrap justify-between items-center gap-2 ${classMismatch ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-white text-imperial-900'}`}>
                  <div>
                    <div className="font-bold">{sel.title} ({sel.academicSession})</div>
                    <div>Eligible Classes: {(sel.eligibleClassesList || []).join(', ') || 'All'} &bull; Selected Class: {single.currentClass ? `Class ${single.currentClass}` : 'Not selected yet'}</div>
                    {classMismatch && <div className="font-bold text-rose-700 mt-0.5">Selected student class is not eligible for this examination.</div>}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-imperial-500">Total Payable Fee</div>
                    <div className="text-lg font-bold text-imperial-950">{formatCurrency(sel.fee)}</div>
                  </div>
                </div>
              );
            })()}
          </div>

          <PassportPhotoUploader value={single.photoDataUri} onChange={(v) => setSingle({ ...single, photoDataUri: v })} required />

          <div className={`rounded-xl border p-3.5 ${singleAttempted && !single.parentConsent ? 'border-rose-400 bg-rose-50/70' : 'border-gold-200 bg-ivory-50'}`}>
            <label className="flex items-start gap-2.5 text-xs text-imperial-800 cursor-pointer">
              <input type="checkbox" checked={single.parentConsent} onChange={(e) => setSingle({ ...single, parentConsent: e.target.checked })} className="mt-0.5" />
              <span>{GUARDIAN_CONSENT_TEXT}</span>
            </label>
          </div>

          <PolicyAcceptanceCheckbox checked={single.policyAccepted} onChange={(c) => setSingle({ ...single, policyAccepted: c })} showError={singleAttempted} />

          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={savingSingle || !single.examinationId} className="btn-gold px-6 py-2.5 font-bold text-sm disabled:opacity-50">
              <ShieldCheck className="h-4 w-4" /> {savingSingle ? 'Creating Record & Order…' : 'Continue to Payment & Register Student'}
            </button>
            <button type="button" onClick={() => setMode('list')} className="btn-outline px-4 py-2.5 text-xs">Cancel</button>
          </div>

          {singlePendingPayment?.paymentOrder && (
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-imperial-950">Registration Pending Payment — Auto Student ID: <span className="font-mono text-gold-700">{singlePendingPayment.student?.studentUid}</span></div>
                <div>Reg No: <b className="font-mono">{singlePendingPayment.registration?.regNumber}</b> &bull; Order: <b className="font-mono">{singlePendingPayment.paymentOrder.orderRef}</b> &bull; Payable: <b>{formatCurrency(singlePendingPayment.paymentOrder.amount)}</b></div>
                <div className="text-amber-800 font-semibold">Examination registration is NOT completed until payment is verified.</div>
              </div>
              <div className="flex gap-2">
                {singlePendingPayment.paymentOrder.paymentMode === 'ONLINE' && (
                  onlinePaymentEnabled && onSettlePayment ? (
                    <button type="button" onClick={() => { onSettlePayment(singlePendingPayment.paymentOrder.orderRef); setSinglePendingPayment(null); }} className="btn-gold text-xs font-bold">
                      Pay Online Now ({formatCurrency(singlePendingPayment.paymentOrder.amount)})
                    </button>
                  ) : (
                    <OnlinePaymentComingSoon compact />
                  )
                )}
                <button type="button" onClick={() => { setSinglePendingPayment(null); setMode('list'); }} className="btn-outline text-xs">View in Table</button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* MODE: BULK STUDENT REGISTRATION 6-STEP WIZARD */}
      {mode === 'bulk' && (
        <div className="space-y-5">
          <form onSubmit={runBulkPreview} className="card space-y-4 border-gold-300">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Bulk Student Registration (XLSX / CSV)</h3>
                <p className="text-xs text-imperial-600">
                  Step 1: Download template (no manual Student ID column) → Step 2: Upload → Step 3: Preview &amp; validate → Step 4: Confirm &amp; import.
                </p>
              </div>
              <a href="/api/school/bulk-template" className="btn-outline py-2 px-3 text-xs">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" /> Download Excel Template
              </a>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="label">Select Examination * (Mandatory)</label>
                <select required className="input" value={bulkExamId} onChange={(e) => { setBulkExamId(e.target.value); setPreviewData(null); setBulkReport(null); }}>
                  <option value="">-- Select a Live Examination --</option>
                  {openExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.shortTitle || ex.title} ({formatCurrency(ex.fee)}/student)
                    </option>
                  ))}
                </select>
                {!bulkExamId && (
                  <p className="text-[11px] font-semibold text-amber-800 mt-1">
                    {openExams.length === 0 ? 'No live examinations open.' : 'Please select an examination to continue.'}
                  </p>
                )}
              </div>
              <div>
                <label className="label">Payment Mode *</label>
                <select className="input" value={onlinePaymentEnabled ? bulkPaymentMode : 'CASH'} onChange={(e) => setBulkPaymentMode(e.target.value === 'CASH' ? 'CASH' : 'ONLINE')}>
                  <option value="ONLINE" disabled={!onlinePaymentEnabled}>
                    {onlinePaymentEnabled ? 'Online Payment (Gateway Verification)' : 'Online Payment – Coming Soon (Disabled)'}
                  </option>
                  <option value="CASH">Cash Payment (Receipt Required)</option>
                </select>
              </div>
              <div>
                <label className="label">Upload Filled File (.xlsx / .csv, max 5 MB) *</label>
                <input
                  required
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={(e) => {
                    setBulkFile(e.target.files?.[0] || null);
                    setPreviewData(null);
                    setBulkReport(null);
                  }}
                  className="input"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={bulkBusy || !bulkFile || !bulkExamId} className="btn-primary text-xs disabled:opacity-50">
                <Eye className="h-4 w-4" /> {bulkBusy ? 'Validating Rows…' : 'Validate & Preview Before Import'}
              </button>
              <span className="text-[11px] text-imperial-600 font-semibold">
                Examination selection and successful payment are mandatory to complete student registration.
              </span>
            </div>
          </form>

          {/* Step 3 & 4: Dry-Run Preview & Confirmation */}
          {previewData && (
            <div className="card space-y-4 border-2 border-gold-400">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <h4 className="font-serif text-lg font-bold text-imperial-950">Step 3: Validation Preview (No records saved yet)</h4>
                <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                  <button type="button" onClick={() => setPreviewTab('VALID')} className={`px-3 py-1 rounded-full ${previewTab === 'VALID' ? 'bg-emerald-700 text-white' : 'bg-emerald-50 text-emerald-800'}`}>
                    Valid ({previewData.summary.valid})
                  </button>
                  <button type="button" onClick={() => setPreviewTab('ERROR')} className={`px-3 py-1 rounded-full ${previewTab === 'ERROR' ? 'bg-rose-700 text-white' : 'bg-rose-50 text-rose-800'}`}>
                    Errors ({previewData.summary.errors})
                  </button>
                  <button type="button" onClick={() => setPreviewTab('INCOMPLETE')} className={`px-3 py-1 rounded-full ${previewTab === 'INCOMPLETE' ? 'bg-amber-700 text-white' : 'bg-amber-50 text-amber-800'}`}>
                    Incomplete ({previewData.summary.incomplete})
                  </button>
                  <button type="button" onClick={() => setPreviewTab('DUPLICATE')} className={`px-3 py-1 rounded-full ${previewTab === 'DUPLICATE' ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-800'}`}>
                    Duplicates ({previewData.summary.duplicates})
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto max-h-80 border rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-imperial-950 text-ivory-50 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Student Name</th>
                      <th className="px-3 py-2">Class / Sec</th>
                      <th className="px-3 py-2">DOB</th>
                      <th className="px-3 py-2">Parent Mobile</th>
                      <th className="px-3 py-2">Status / Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ivory-200">
                    {(previewData.rows || []).filter((r: any) => r.category === previewTab).length === 0 ? (
                      <tr><td colSpan={6} className="p-6 text-center text-imperial-500">No rows in this category.</td></tr>
                    ) : (
                      (previewData.rows || []).filter((r: any) => r.category === previewTab).map((r: any) => (
                        <tr key={r.rowNumber} className={r.category === 'VALID' ? 'bg-emerald-50/30' : 'bg-rose-50/30'}>
                          <td className="px-3 py-2 font-mono">{r.rowNumber}</td>
                          <td className="px-3 py-2 font-semibold">{r.fullName || '—'}</td>
                          <td className="px-3 py-2">{r.currentClass || '—'}-{r.section}</td>
                          <td className="px-3 py-2 font-mono">{r.dateOfBirth || '—'}</td>
                          <td className="px-3 py-2 font-mono">{r.parentMobile || '—'}</td>
                          <td className="px-3 py-2 text-[11px]">
                            {r.category === 'VALID' ? (
                              <span className="text-emerald-700 font-bold">Ready — Auto Student ID will be issued</span>
                            ) : (
                              <span className="text-rose-700 font-semibold">
                                {(r.errors || []).map((x: any) => `[${x.column}] ${x.message}`).join(' • ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {previewData.summary.valid > 0 ? (
                <div className="rounded-xl bg-ivory-100 border border-gold-300 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap gap-4 font-semibold text-imperial-900">
                    <span>Total Uploaded: {previewData.summary.total}</span>
                    <span className="text-emerald-700">Ready to Register: {previewData.summary.valid}</span>
                    <span className="text-rose-700">Errors/Incomplete: {previewData.summary.errors + previewData.summary.incomplete}</span>
                    <span className="text-slate-700">Duplicates Skipped: {previewData.summary.duplicates}</span>
                    {previewData.examination && (
                      <span className="text-gold-800">Total Payable Fee: {formatCurrency(previewData.estimatedFee)} ({previewData.summary.valid} × {formatCurrency(previewData.unitFee || previewData.examination.fee)} • {bulkPaymentMode})</span>
                    )}
                  </div>
                  {(previewData.classBreakdown || []).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {previewData.classBreakdown.map((b: any) => (
                        <span key={b.classLevel} className="rounded-full bg-white border border-ivory-300 px-2.5 py-0.5 text-[10px] font-bold text-imperial-800">
                          Class {b.classLevel}: {b.count} × {formatCurrency(b.unitFee)} = {formatCurrency(b.subtotal)}
                        </span>
                      ))}
                    </div>
                  )}
                  <label className="flex items-start gap-2 cursor-pointer text-imperial-800">
                    <input type="checkbox" checked={confirmBulk} onChange={(e) => setConfirmBulk(e.target.checked)} className="mt-0.5" />
                    <span>
                      I confirm that all {previewData.summary.valid} valid student record(s) belong to <b>{school?.schoolName}</b>, parent consent is held on record, and Student IDs will be auto-generated centrally.
                    </span>
                  </label>
                  <button type="button" disabled={!confirmBulk || bulkBusy} onClick={commitBulkImport} className="btn-gold font-bold px-5 py-2.5">
                    <Upload className="h-4 w-4" /> {bulkBusy ? 'Importing & Generating IDs…' : `Confirm & Register ${previewData.summary.valid} Valid Student(s)`}
                  </button>
                </div>
              ) : (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 font-semibold">
                  No valid non-duplicate rows available to import. Please fix the highlighted errors and re-upload.
                </div>
              )}
            </div>
          )}

          {/* Step 6: Import Report */}
          {bulkReport && (
            <div className="card space-y-4 border-2 border-emerald-400 bg-emerald-50/30">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h4 className="font-serif text-xl font-bold text-imperial-950">Import Report — Batch {bulkReport.batchRef}</h4>
                  <p className="text-xs text-imperial-700">
                    Registered: <b>{bulkReport.summary.created}</b> &bull; Duplicates: <b>{bulkReport.summary.duplicates}</b> &bull; Failed/Invalid: <b>{bulkReport.summary.errors + bulkReport.summary.incomplete + bulkReport.summary.failed}</b>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={downloadImportReport} className="btn-primary text-xs">
                    <Download className="h-4 w-4" /> Download Excel Report
                  </button>
                  {((bulkReport.invalid?.length || 0) + (bulkReport.failed?.length || 0)) > 0 && (
                    <button type="button" onClick={downloadFailedCsv} className="btn-outline text-xs">
                      <Download className="h-4 w-4" /> Export Failed Rows (.csv)
                    </button>
                  )}
                </div>
              </div>

              {bulkReport.paymentOrder && onSettlePayment && (
                <div className="rounded-xl border border-gold-400 bg-white p-3.5 flex flex-wrap justify-between items-center gap-3 text-xs">
                  <div>
                    <div className="font-bold text-imperial-950">Pending Batch Payment Order: {bulkReport.paymentOrder.orderRef}</div>
                    <div>Amount: <b>{formatCurrency(bulkReport.paymentOrder.amount)}</b> &bull; Mode: <b>{bulkReport.paymentOrder.paymentMode}</b> &bull; Status: <b>UNPAID</b></div>
                  </div>
                  {bulkReport.paymentOrder.paymentMode === 'ONLINE' && (
                    onlinePaymentEnabled ? (
                      <button type="button" onClick={() => onSettlePayment(bulkReport.paymentOrder.orderRef)} className="btn-gold text-xs">
                        Pay Online Now ({formatCurrency(bulkReport.paymentOrder.amount)})
                      </button>
                    ) : (
                      <OnlinePaymentComingSoon compact />
                    )
                  )}
                </div>
              )}

              {(bulkReport.created || []).length > 0 && (
                <div className="overflow-x-auto max-h-64 bg-white border rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-imperial-950 text-ivory-50 uppercase sticky top-0">
                      <tr>
                        <th className="px-3 py-2">Auto Student ID</th>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Class</th>
                        <th className="px-3 py-2">Exam Reg. No.</th>
                        <th className="px-3 py-2">Payment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ivory-200">
                      {bulkReport.created.map((c: any) => (
                        <tr key={c.studentUid}>
                          <td className="px-3 py-2 font-mono font-bold text-gold-700">{c.studentUid}</td>
                          <td className="px-3 py-2 font-semibold">{c.fullName}</td>
                          <td className="px-3 py-2">Class {c.currentClass}-{c.section}</td>
                          <td className="px-3 py-2 font-mono">{c.regNumber || '—'}</td>
                          <td className="px-3 py-2"><span className="badge-amber text-[10px]">{c.paymentStatus}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE: STUDENT MANAGEMENT TABLE */}
      {mode === 'list' && (
        <div className="space-y-3">
          {/* Filters */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2">
            <div className="relative lg:col-span-2">
              <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-3" />
              <input className="input pl-8 py-2 text-xs" placeholder="Search Student Name, ID, Mobile, Email…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="input py-2 text-xs" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
              <option value="">All Classes</option>
              {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => <option key={c} value={c}>Class {c}</option>)}
            </select>
            <select className="input py-2 text-xs" value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)}>
              <option value="">All Sections</option>
              {sections.map((sec) => <option key={sec} value={sec}>Section {sec}</option>)}
            </select>
            <select className="input py-2 text-xs" value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)}>
              <option value="">All Sessions</option>
              {sessions.map((ses) => <option key={ses} value={ses}>{ses}</option>)}
            </select>
            <select className="input py-2 text-xs" value={examFilter || statusFilter} onChange={(e) => {
              const v = e.target.value;
              if (['REGISTERED', 'UNREGISTERED', 'PENDING_PAY', 'REJECTED'].includes(v)) {
                setExamFilter(v); setStatusFilter('');
              } else {
                setStatusFilter(v); setExamFilter('');
              }
            }}>
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active Accounts</option>
              <option value="DISABLED">Disabled Accounts</option>
              <option value="INCOMPLETE">Incomplete Profiles</option>
              <option value="REGISTERED">Exam Registered</option>
              <option value="UNREGISTERED">Not Exam Registered</option>
              <option value="PENDING_PAY">Payment Pending</option>
              <option value="REJECTED">Rejected Reg.</option>
            </select>
          </div>

          <BulkActionToolbar
            selectedCount={sel.effectiveCount}
            pageCount={filtered.length}
            onClear={sel.clearSelection}
            busy={bulkActionBusy}
            onAction={runBulkStudents}
            actions={[
              { id: 'EXPORT', label: 'Export Selected', variant: 'default' },
              { id: 'RESTORE', label: 'Restore Selected', variant: 'success' },
              {
                id: 'DISABLE',
                label: 'Disable Selected',
                variant: 'danger',
                requireConfirm: true,
                confirmTitle: 'Disable Selected Student Accounts',
                confirmWarning: 'Selected students will be logged out and unable to access their Student Portal until restored.',
              },
            ]}
          />

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="px-3 py-3 w-10">
                    <SelectAllCheckbox
                      checked={sel.isAllOnPageSelected}
                      indeterminate={sel.isIndeterminate}
                      onChange={sel.toggleAllOnPage}
                    />
                  </th>
                  <th className="px-3 py-3">Student ID</th>
                  <th className="px-3 py-3">Student</th>
                  <th className="px-3 py-3">Class</th>
                  <th className="px-3 py-3">Parent / Mobile</th>
                  <th className="px-3 py-3">Profile / Access</th>
                  <th className="px-3 py-3">Exam &amp; Payment</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {loading && (
                  <tr><td colSpan={8} className="p-8 text-center text-imperial-500">Loading students…</td></tr>
                )}
                {!loading && filtered.length === 0 && (
                  <tr><td colSpan={8} className="p-8 text-center text-imperial-500">No students match the current filter. Use <b>Register Single Student</b> or <b>Bulk Student Registration</b> above to add students.</td></tr>
                )}
                {filtered.map((s) => (
                  <tr key={s.id} className={`hover:bg-ivory-100/60 ${sel.isSelected(s.id) ? 'bg-gold-50/60' : ''}`}>
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${s.studentUid}`}
                        checked={sel.isSelected(s.id)}
                        onChange={() => sel.toggleOne(s.id)}
                        className="h-4 w-4 accent-gold-500 cursor-pointer rounded"
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold text-gold-700 whitespace-nowrap">
                      <div>{s.studentUid}</div>
                      <div className="text-[9px] text-imperial-400 font-normal">{s.academicSession}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <StudentPhotoAvatar studentUid={s.studentUid} hasPhoto={s.hasPhoto} photoUpdatedAt={s.photoUpdatedAt} photoStatus={s.photoStatus} name={s.fullName} size="xs" />
                        <div>
                          <div className="font-bold text-imperial-950">{s.fullName}</div>
                          <div className="text-[10px] text-imperial-500">{s.isPlaceholderEmail ? 'Portal email not set yet' : s.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">Class {s.currentClass}-{s.section || 'A'}</td>
                    <td className="px-3 py-2.5">
                      <div>{s.parentName}</div>
                      <div className="font-mono text-[10px] text-imperial-500">{s.parentMobile}</div>
                    </td>
                    <td className="px-3 py-2.5 space-y-1 whitespace-nowrap">
                      <div><span className={s.profileStatus === 'COMPLETED' ? 'badge-emerald text-[9px]' : 'badge-amber text-[9px]'}>{s.profileStatus}</span></div>
                      <div><span className={s.isActive ? 'badge-navy text-[9px]' : 'badge-rose text-[9px]'}>{s.isActive ? s.dashboardAccessStatus : 'DISABLED'}</span></div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {s.latestRegistration ? (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-imperial-900">{s.latestRegistration.examinationTitle}</div>
                          <div className="flex gap-1 items-center">
                            <span className={s.latestRegistration.paymentStatus === 'PAID' ? 'badge-emerald text-[9px]' : 'badge-amber text-[9px]'}>
                              {s.latestRegistration.paymentStatus}
                            </span>
                            {s.latestRegistration.batchRef && (
                              <span className="text-[9px] font-mono text-imperial-400">{s.latestRegistration.batchRef}</span>
                            )}
                          </div>
                          {s.latestRegistration.paymentStatus !== 'PAID' && s.latestRegistration.paymentOrderRef && s.latestRegistration.paymentOrderMode === 'ONLINE' && onSettlePayment && (
                            <button
                              type="button"
                              onClick={() => onSettlePayment(s.latestRegistration.paymentOrderRef)}
                              className="text-[10px] font-bold text-gold-700 hover:underline"
                            >
                              Pay Now ({formatCurrency(s.latestRegistration.paymentOrderAmount)})
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-imperial-400">Not registered</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                      <button type="button" title="View Student" onClick={() => setViewStudent(s)} className="text-imperial-800 hover:text-gold-700"><Eye className="h-3.5 w-3.5 inline" /></button>
                      <button
                        type="button"
                        title="Edit Details"
                        onClick={() => {
                          setEditStudent(s);
                          setEditForm({
                            fullName: s.fullName,
                            parentName: s.parentName,
                            parentMobile: s.parentMobile,
                            currentClass: s.currentClass,
                            section: s.section || 'A',
                            gender: s.gender || '',
                            dateOfBirth: s.dateOfBirth ? new Date(s.dateOfBirth).toISOString().slice(0, 10) : '',
                            schoolAddress: s.schoolAddress || '',
                          });
                        }}
                        className="text-sky-700 hover:text-sky-900"
                      >
                        <Edit3 className="h-3.5 w-3.5 inline" />
                      </button>
                      <a title="Download ID Card PDF" href={`/api/students/${encodeURIComponent(s.studentUid)}/id-card/pdf`} className="text-emerald-700 hover:text-emerald-900"><Download className="h-3.5 w-3.5 inline" /></a>
                      <button type="button" title={s.isActive ? 'Disable Access' : 'Restore Access'} onClick={() => toggleStudentActive(s)} className={s.isActive ? 'text-rose-600 hover:text-rose-800' : 'text-emerald-600 hover:text-emerald-800'}>
                        {s.isActive ? <UserX className="h-3.5 w-3.5 inline" /> : <UserCheck className="h-3.5 w-3.5 inline" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={load} className="text-[11px] text-imperial-600 hover:underline inline-flex items-center gap-1">
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Refresh Roster
            </button>
          </div>
        </div>
      )}

      {/* VIEW MODAL */}
      {viewStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-serif text-xl font-bold text-imperial-950">{viewStudent.fullName}</h3>
              <button type="button" onClick={() => setViewStudent(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="flex items-start gap-4">
              <StudentPhotoAvatar studentUid={viewStudent.studentUid} hasPhoto={viewStudent.hasPhoto} photoUpdatedAt={viewStudent.photoUpdatedAt} photoStatus={viewStudent.photoStatus} name={viewStudent.fullName} size="lg" showStatus />
              <div className="space-y-1">
                <div><b>Auto Student ID:</b> <span className="font-mono text-gold-700 font-bold">{viewStudent.studentUid}</span></div>
                <div><b>Class / Section:</b> Class {viewStudent.currentClass}-{viewStudent.section || 'A'}</div>
                <div><b>Session:</b> {viewStudent.academicSession}</div>
                <div><b>Parent / Guardian:</b> {viewStudent.parentName}</div>
                <div><b>Parent Mobile:</b> {viewStudent.parentMobile}</div>
                <div><b>Profile:</b> {viewStudent.profileStatus} &bull; <b>Access:</b> {viewStudent.isActive ? viewStudent.dashboardAccessStatus : 'DISABLED'}</div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t">
              <a href={`/api/students/${encodeURIComponent(viewStudent.studentUid)}/id-card/pdf`} className="btn-gold py-1.5 px-3 text-[11px]"><Download className="h-3.5 w-3.5" /> Student ID Card PDF</a>
              <a href={`/api/students/${encodeURIComponent(viewStudent.studentUid)}/profile/pdf`} className="btn-outline py-1.5 px-3 text-[11px]"><Download className="h-3.5 w-3.5" /> Profile Dossier PDF</a>
              {viewStudent.latestRegistration?.resultId && (
                <a href={`/api/results/${encodeURIComponent(viewStudent.latestRegistration.resultId)}/pdf`} className="btn-outline py-1.5 px-3 text-[11px]"><Download className="h-3.5 w-3.5" /> Report Card PDF</a>
              )}
              {viewStudent.latestCertificateId && (
                <a href={`/api/certificates/${encodeURIComponent(viewStudent.latestCertificateId)}/pdf`} className="btn-outline py-1.5 px-3 text-[11px]"><Download className="h-3.5 w-3.5" /> Certificate PDF</a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* EDIT MODAL (Student ID is strictly read-only!) */}
      {editStudent && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 text-xs shadow-2xl">
            <div className="flex justify-between items-center border-b pb-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-imperial-950">Edit Student Details</h3>
                <div className="font-mono text-[10px] text-gold-700 font-bold">Student ID (Locked): {editStudent.studentUid}</div>
              </div>
              <button type="button" onClick={() => setEditStudent(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div><label className="label">Student Full Name</label><input className="input" required value={editForm.fullName || ''} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} /></div>
              <div><label className="label">Class</label><select className="input" value={editForm.currentClass || ''} onChange={(e) => setEditForm({ ...editForm, currentClass: e.target.value })}>{['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => <option key={c} value={c}>Class {c}</option>)}</select></div>
              <div><label className="label">Section</label><input className="input" value={editForm.section || ''} onChange={(e) => setEditForm({ ...editForm, section: e.target.value })} /></div>
              <div><label className="label">Date of Birth</label><input type="date" className="input" value={editForm.dateOfBirth || ''} onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })} /></div>
              <div><label className="label">Parent / Guardian Name</label><input className="input" required value={editForm.parentName || ''} onChange={(e) => setEditForm({ ...editForm, parentName: e.target.value })} /></div>
              <div><label className="label">Parent Mobile</label><input className="input" maxLength={10} required value={editForm.parentMobile || ''} onChange={(e) => setEditForm({ ...editForm, parentMobile: e.target.value.replace(/\D/g, '') })} /></div>
              <div className="sm:col-span-2"><label className="label">Address</label><input className="input" value={editForm.schoolAddress || ''} onChange={(e) => setEditForm({ ...editForm, schoolAddress: e.target.value })} /></div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setEditStudent(null)} className="btn-outline px-4 py-2 text-xs">Cancel</button>
              <button type="submit" disabled={savingEdit} className="btn-gold px-4 py-2 text-xs font-bold">{savingEdit ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
