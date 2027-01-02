'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';
import { StudentVerificationBadge } from '@/components/StudentVerificationBadge';
import { OnlinePaymentComingSoon } from '@/components/OnlinePaymentComingSoon';
import { formatCurrency, formatDate } from '@/lib/utils';

type SubTab = 'individual' | 'bulk';

export function SchoolExistingStudentExamRegPanel({ onChanged }: { onChanged?: () => void }) {
  const [subTab, setSubTab] = useState<SubTab>('individual');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [school, setSchool] = useState<any>(null);
  const [onlinePaymentEnabled, setOnlinePaymentEnabled] = useState(false);
  const [openExams, setOpenExams] = useState<any[]>([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedExam, setSelectedExam] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [classFilter, setClassFilter] = useState('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Individual modal state
  const [activeStudent, setActiveStudent] = useState<any>(null);
  const [step, setStep] = useState<'form' | 'review'>('form');
  const [modalExamId, setModalExamId] = useState('');
  const [missingForm, setMissingForm] = useState<any>({});
  const [paymentMode, setPaymentMode] = useState<'ONLINE' | 'CASH'>('CASH');
  const [collectedByName, setCollectedByName] = useState('');
  const [collectionDate, setCollectionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cashNotes, setCashNotes] = useState('');
  const [idCardDataUri, setIdCardDataUri] = useState('');
  const [idCardFileName, setIdCardFileName] = useState('');

  // Bulk state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPreview, setBulkPreview] = useState<any>(null);
  const [bulkReport, setBulkReport] = useState<any>(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkCollector, setBulkCollector] = useState('');
  const [bulkDate, setBulkDate] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (selectedExamId) sp.set('examinationId', selectedExamId);
      if (classFilter) sp.set('classLevel', classFilter);
      if (q.trim()) sp.set('q', q.trim());
      const r = await fetch(`/api/school/existing-student-exam-reg?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSchool(d.school);
        setOnlinePaymentEnabled(Boolean(d.onlinePaymentEnabled));
        setOpenExams(Array.isArray(d.openExams) ? d.openExams : []);
        setSelectedExam(d.selectedExam || null);
        setStudents(Array.isArray(d.students) ? d.students : []);
        setSummary(d.summary || {});
        if (!selectedExamId && d.openExams?.[0]) {
          setSelectedExamId(d.openExams[0].id);
        }
      } else {
        setErr(d.error || 'Could not load existing students.');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedExamId, classFilter, q]);

  useEffect(() => {
    load();
  }, [load]);

  function openSingleModal(student: any) {
    setActiveStudent(student);
    setStep('form');
    setModalExamId(selectedExamId || openExams[0]?.id || '');
    setMissingForm({
      dateOfBirth: student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().slice(0, 10) : '',
      gender: student.gender || '',
      parentName: student.parentName || '',
      parentMobile: student.parentMobile || '',
      city: student.city || '',
      district: student.district || '',
      state: student.state || '',
      pinCode: student.pinCode || '',
      schoolAddress: student.schoolAddress || '',
      section: student.section || 'A',
    });
    setPaymentMode(onlinePaymentEnabled ? 'ONLINE' : 'CASH');
    setCollectedByName('');
    setCashNotes('');
    setIdCardDataUri('');
    setIdCardFileName('');
    setErr(null);
    setMsg(null);
  }

  function handleIdCardFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setErr('School ID Card must be under 3 MB (PDF, JPG, JPEG, PNG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setIdCardDataUri(String(reader.result || ''));
      setIdCardFileName(file.name);
      setErr(null);
    };
    reader.readAsDataURL(file);
  }

  async function submitSingle() {
    if (!activeStudent || !modalExamId) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/school/existing-student-exam-reg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'single',
          studentId: activeStudent.id,
          examinationId: modalExamId,
          paymentMode,
          ...missingForm,
          ...(idCardDataUri ? { schoolIdCardDataUri: idCardDataUri, schoolIdCardFileName: idCardFileName } : {}),
          ...(paymentMode === 'CASH' && collectedByName.trim()
            ? { collectedByName: collectedByName.trim(), collectionDate, cashNotes }
            : {}),
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Could not submit examination registration.');
        return;
      }
      setMsg(
        `${d.resumed ? 'Resumed' : 'Submitted'} examination registration ${d.registration.regNumber} for ${activeStudent.fullName} (${activeStudent.studentUid}). Student Dashboard updated automatically!`
      );
      setActiveStudent(null);
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function runBulkPreview() {
    if (!selectedExamId) { setErr('Select an examination first.'); return; }
    if (selectedIds.length === 0) { setErr('Select at least one existing student.'); return; }
    setBusy(true);
    setErr(null);
    setBulkReport(null);
    setBulkConfirm(false);
    try {
      const r = await fetch('/api/school/existing-student-exam-reg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_preview',
          examinationId: selectedExamId,
          studentIds: selectedIds,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setErr(d.error || 'Bulk validation failed.'); return; }
      setBulkPreview(d);
    } finally {
      setBusy(false);
    }
  }

  async function runBulkCommit() {
    if (!selectedExamId || !bulkPreview || !bulkConfirm) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/school/existing-student-exam-reg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_commit',
          examinationId: selectedExamId,
          studentIds: selectedIds,
          paymentMode: 'CASH',
          ...(bulkCollector.trim() ? { collectedByName: bulkCollector.trim(), collectionDate: bulkDate } : {}),
        }),
      });
      const d = await r.json();
      if (!r.ok) { setErr(d.error || 'Bulk registration failed.'); return; }
      setBulkReport(d);
      setBulkPreview(null);
      setSelectedIds([]);
      setMsg(`Batch ${d.batchRef}: ${d.summary.created} created, ${d.summary.resumed} resumed, ${d.summary.alreadyRegistered} already registered, ${d.summary.ineligible + d.summary.missingInfo + d.summary.failed} require attention.`);
      await load();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  const eligibleForBulkIds = students
    .filter((s) => s.eligibilityStatus === 'ELIGIBLE' || s.eligibilityStatus === 'DRAFT_RESUMABLE')
    .map((s) => s.id);
  const allEligibleSelected =
    eligibleForBulkIds.length > 0 && eligibleForBulkIds.every((id) => selectedIds.includes(id));

  const modalExam = openExams.find((e) => e.id === modalExamId) || selectedExam;

  function eligBadge(st: string) {
    switch (st) {
      case 'ELIGIBLE':
        return <span className="badge-emerald">Eligible</span>;
      case 'DRAFT_RESUMABLE':
        return <span className="badge-amber">Draft / Resume</span>;
      case 'ALREADY_REGISTERED':
        return <span className="badge-navy">Already Registered</span>;
      case 'INELIGIBLE_CLASS':
        return <span className="badge-rose">Class Ineligible</span>;
      case 'MISSING_REQUIRED_INFO':
        return <span className="badge-amber">Missing Info</span>;
      default:
        return <span className="text-imperial-400">Select Exam</span>;
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950">
            Examination Registration (Existing Students)
          </h2>
          <p className="text-xs text-imperial-600 mt-0.5">
            Complete examination forms on behalf of existing students of <b>{school?.schoolName}</b> using their existing Student ID. No duplicate account or Student ID is ever created.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setSubTab('individual'); setBulkPreview(null); setBulkReport(null); }}
            className={subTab === 'individual' ? 'btn-gold text-xs' : 'btn-outline text-xs'}
          >
            <ClipboardCheck className="h-4 w-4" /> Individual Registration
          </button>
          <button
            type="button"
            onClick={() => setSubTab('bulk')}
            className={subTab === 'bulk' ? 'btn-gold text-xs' : 'btn-outline text-xs'}
          >
            <Users className="h-4 w-4" /> Bulk Registration
          </button>
          <button type="button" onClick={load} className="btn-outline text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {/* Examination selector + KPIs */}
      <div className="card p-4 space-y-3 bg-ivory-50/60 border-gold-200">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[240px]">
            <label className="label text-xs">Select Live Published Examination *</label>
            <select
              className="input text-xs font-semibold"
              value={selectedExamId}
              onChange={(e) => {
                setSelectedExamId(e.target.value);
                setSelectedIds([]);
                setBulkPreview(null);
                setBulkReport(null);
              }}
            >
              <option value="">-- Choose an open examination --</option>
              {openExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.code}) — Fee: {formatCurrency(ex.fee)} — Classes: {ex.eligibleClassesList.join(', ') || 'All'}
                </option>
              ))}
            </select>
          </div>
          <select className="input w-auto text-xs" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">All Classes</option>
            {['3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].map((c) => (
              <option key={c} value={c}>Class {c}</option>
            ))}
          </select>
          <div className="relative min-w-[200px]">
            <Search className="h-4 w-4 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input className="input pl-9 text-xs" placeholder="Search name or Student ID…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {openExams.length === 0 && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
            No examinations currently have an open registration window. Please ask the Super Admin to publish or open an examination.
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center text-xs">
          {[
            { l: 'Total Mapped', v: summary.total ?? 0, c: 'text-imperial-950' },
            { l: 'Eligible', v: summary.eligible ?? 0, c: 'text-emerald-700' },
            { l: 'Draft / Resume', v: summary.draftResumable ?? 0, c: 'text-amber-700' },
            { l: 'Already Reg.', v: summary.alreadyRegistered ?? 0, c: 'text-sky-700' },
            { l: 'Ineligible', v: summary.ineligible ?? 0, c: 'text-rose-700' },
            { l: 'Pending Verify', v: summary.pendingVerification ?? 0, c: 'text-amber-800' },
          ].map((k) => (
            <div key={k.l} className="rounded-xl bg-white border border-ivory-200 py-2 px-1">
              <div className="text-[10px] font-semibold text-imperial-500">{k.l}</div>
              <div className={`text-lg font-bold ${k.c}`}>{k.v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Bulk toolbar */}
      {subTab === 'bulk' && (
        <div className="card p-4 border-gold-300 bg-gold-50/40 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 font-bold text-imperial-950 cursor-pointer">
              <input
                type="checkbox"
                checked={allEligibleSelected}
                onChange={(e) => setSelectedIds(e.target.checked ? eligibleForBulkIds : [])}
                className="accent-imperial-950"
              />
              Select All Eligible ({eligibleForBulkIds.length})
            </label>
            <span className="text-imperial-600">Selected: <b>{selectedIds.length}</b></span>
          </div>
          <button
            type="button"
            disabled={busy || !selectedExamId || selectedIds.length === 0}
            onClick={runBulkPreview}
            className="btn-gold text-xs"
          >
            Preview &amp; Validate Selected ({selectedIds.length})
          </button>
        </div>
      )}

      {/* Existing Students Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-xs text-left">
          <thead className="bg-imperial-950 text-ivory-50 uppercase text-[10px]">
            <tr>
              {subTab === 'bulk' && <th className="px-3 py-3 w-10">Sel</th>}
              <th className="px-4 py-3">Student &amp; ID</th>
              <th className="px-4 py-3">Class</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Verification</th>
              <th className="px-4 py-3">Exam Eligibility</th>
              <th className="px-4 py-3">Previous Regs</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {loading ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-imperial-500">Loading existing students…</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-imperial-500">No existing students mapped to your school yet.</td></tr>
            ) : (
              students.map((s) => {
                const canSelect = s.eligibilityStatus === 'ELIGIBLE' || s.eligibilityStatus === 'DRAFT_RESUMABLE';
                return (
                  <tr key={s.id} className="hover:bg-ivory-50">
                    {subTab === 'bulk' && (
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          disabled={!canSelect}
                          checked={selectedIds.includes(s.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? Array.from(new Set([...prev, s.id])) : prev.filter((id) => id !== s.id)
                            )
                          }
                          className="accent-imperial-950"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <StudentPhotoAvatar
                          studentUid={s.studentUid}
                          hasPhoto={s.hasPhoto}
                          photoUpdatedAt={s.photoUpdatedAt}
                          photoStatus={s.photoStatus}
                          name={s.fullName}
                          size="sm"
                        />
                        <div>
                          <div className="font-bold text-imperial-950">{s.fullName}</div>
                          <div className="font-mono text-[10px] text-gold-700 font-bold">{s.studentUid}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">Class {s.currentClass}{s.section ? `-${s.section}` : ''}</td>
                    <td className="px-4 py-3"><span className="badge-emerald">{s.accountStatus}</span></td>
                    <td className="px-4 py-3"><StudentVerificationBadge status={s.identityVerificationStatus} short /></td>
                    <td className="px-4 py-3 space-y-0.5">
                      <div>{eligBadge(s.eligibilityStatus)}</div>
                      <div className="text-[10px] text-imperial-500">{s.eligibilityNote}</div>
                    </td>
                    <td className="px-4 py-3 text-[10px] text-imperial-600">
                      {s.previousRegistrations.length === 0
                        ? 'None'
                        : s.previousRegistrations.map((pr: any) => `${pr.examTitle} (${pr.paymentStatus})`).join(', ')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {s.eligibilityStatus === 'ALREADY_REGISTERED' ? (
                        <span className="text-[10px] font-bold text-emerald-700">Registered</span>
                      ) : (
                        <button
                          type="button"
                          disabled={openExams.length === 0 || s.eligibilityStatus === 'INELIGIBLE_CLASS'}
                          onClick={() => openSingleModal(s)}
                          className="btn-gold py-1.5 px-3 text-[11px] disabled:opacity-40"
                        >
                          {s.eligibilityStatus === 'DRAFT_RESUMABLE' ? 'Resume Form' : 'Register for Exam'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bulk Preview Panel */}
      {bulkPreview && (
        <div className="card border-gold-400 bg-white space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-serif text-xl font-bold text-imperial-950">Bulk Validation Preview — {bulkPreview.exam.title}</h3>
              <p className="text-xs text-imperial-600">Fee per student: <b>{formatCurrency(bulkPreview.exam.fee)}</b> • Estimated Total: <b>{formatCurrency(bulkPreview.summary.totalFee)}</b></p>
            </div>
            <button onClick={() => setBulkPreview(null)} className="p-1"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center text-xs">
            <div className="rounded-lg bg-emerald-50 p-2"><b>{bulkPreview.summary.eligible}</b><div>Eligible</div></div>
            <div className="rounded-lg bg-amber-50 p-2"><b>{bulkPreview.summary.resumable}</b><div>Resumable</div></div>
            <div className="rounded-lg bg-sky-50 p-2"><b>{bulkPreview.summary.alreadyRegistered}</b><div>Already Reg.</div></div>
            <div className="rounded-lg bg-rose-50 p-2"><b>{bulkPreview.summary.ineligible}</b><div>Ineligible</div></div>
            <div className="rounded-lg bg-orange-50 p-2"><b>{bulkPreview.summary.missingInfo}</b><div>Missing Info</div></div>
            <div className="rounded-lg bg-rose-100 p-2"><b>{bulkPreview.summary.failed}</b><div>Blocked</div></div>
          </div>

          {!onlinePaymentEnabled && <OnlinePaymentComingSoon compact />}

          <div className="grid sm:grid-cols-2 gap-3 text-xs bg-ivory-50 p-3 rounded-xl border border-ivory-200">
            <div>
              <label className="label text-[11px]">Optional Cash Collector Name (records pending receipt)</label>
              <input className="input text-xs" placeholder="e.g. Coordinator Name" value={bulkCollector} onChange={(e) => setBulkCollector(e.target.value)} />
            </div>
            <div>
              <label className="label text-[11px]">Collection Date</label>
              <input type="date" className="input text-xs" value={bulkDate} onChange={(e) => setBulkDate(e.target.value)} />
            </div>
          </div>

          <label className="flex items-start gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={bulkConfirm} onChange={(e) => setBulkConfirm(e.target.checked)} className="mt-0.5 accent-emerald-700" />
            <span>I confirm submitting examination registrations for <b>{bulkPreview.summary.eligible + bulkPreview.summary.resumable}</b> eligible existing students using their existing Student IDs. Payment remains UNPAID / PENDING until confirmed.</span>
          </label>
          <div className="flex justify-end gap-2">
            <button onClick={() => setBulkPreview(null)} className="btn-outline text-xs">Cancel</button>
            <button disabled={busy || !bulkConfirm || (bulkPreview.summary.eligible + bulkPreview.summary.resumable === 0)} onClick={runBulkCommit} className="btn-gold text-xs">
              {busy ? 'Processing…' : 'Submit Bulk Registrations'}
            </button>
          </div>
        </div>
      )}

      {/* Bulk Report Panel */}
      {bulkReport && (
        <div className="card border-emerald-300 bg-emerald-50/30 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-lg font-bold text-imperial-950">Bulk Registration Report — {bulkReport.batchRef}</h3>
            <button onClick={() => setBulkReport(null)} className="p-1"><X className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-wrap gap-3 font-semibold">
            <span className="text-emerald-800">Created: {bulkReport.summary.created}</span>
            <span className="text-amber-800">Resumed: {bulkReport.summary.resumed}</span>
            <span className="text-sky-800">Already Registered: {bulkReport.summary.alreadyRegistered}</span>
            <span className="text-rose-800">Ineligible: {bulkReport.summary.ineligible}</span>
            <span className="text-orange-800">Missing Info: {bulkReport.summary.missingInfo}</span>
            <span className="text-rose-900">Failed: {bulkReport.summary.failed}</span>
          </div>
          {(bulkReport.alreadyRegistered?.length > 0 || bulkReport.ineligible?.length > 0 || bulkReport.missingInfo?.length > 0 || bulkReport.failed?.length > 0) && (
            <div className="bg-white border border-ivory-200 rounded-xl p-3 max-h-48 overflow-y-auto space-y-1">
              {[...bulkReport.alreadyRegistered, ...bulkReport.ineligible, ...bulkReport.missingInfo, ...bulkReport.failed].map((x: any, idx: number) => (
                <div key={idx} className="text-[11px] text-imperial-800">
                  <b>{x.fullName || x.studentId}</b> ({x.studentUid || '—'}): {x.reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Individual Student Exam Registration Modal */}
      {activeStudent && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">
                  {activeStudent.eligibilityStatus === 'DRAFT_RESUMABLE' ? 'Resume Examination Registration' : 'Register Existing Student for Examination'}
                </h3>
                <div className="text-xs font-mono text-gold-700 font-bold">{activeStudent.studentUid} • {activeStudent.schoolCode}</div>
              </div>
              <button onClick={() => setActiveStudent(null)} className="p-1 rounded hover:bg-ivory-100"><X className="h-4 w-4" /></button>
            </div>

            {err && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">{err}</div>
            )}

            {/* Read-only auto-prefilled existing student profile */}
            <div className="rounded-xl bg-ivory-50 border border-ivory-200 p-4 flex flex-wrap gap-3 items-center text-xs">
              <StudentPhotoAvatar
                studentUid={activeStudent.studentUid}
                hasPhoto={activeStudent.hasPhoto}
                photoUpdatedAt={activeStudent.photoUpdatedAt}
                photoStatus={activeStudent.photoStatus}
                name={activeStudent.fullName}
                size="lg"
              />
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 flex-1">
                <div>Name: <b>{activeStudent.fullName}</b></div>
                <div>Student ID: <b className="font-mono">{activeStudent.studentUid}</b></div>
                <div>Class: <b>Class {activeStudent.currentClass}{activeStudent.section ? `-${activeStudent.section}` : ''}</b></div>
                <div>Email: <b>{activeStudent.email}</b></div>
                <div>School: <b>{activeStudent.schoolName}</b></div>
                <div>Verification: <StudentVerificationBadge status={activeStudent.identityVerificationStatus} short /></div>
              </div>
            </div>

            {activeStudent.identityVerificationStatus === 'PENDING_VERIFICATION' && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
                <b>Note:</b> This student’s school identity verification is currently <b>Pending Verification</b>. Submitting this examination form will NOT automatically mark the student as Verified.
              </div>
            )}

            {step === 'form' ? (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="label text-xs">Examination *</label>
                  <select className="input text-xs font-semibold" value={modalExamId} onChange={(e) => setModalExamId(e.target.value)}>
                    <option value="">-- Select Examination --</option>
                    {openExams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.title} ({ex.code}) — Fee: {formatCurrency(ex.fee)} — Session: {ex.academicSession}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Collect ONLY genuinely missing mandatory fields */}
                {activeStudent.missingFields?.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/50 p-3 space-y-2.5">
                    <div className="font-bold text-amber-900">Complete Missing Mandatory Details</div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      {!activeStudent.dateOfBirth && (
                        <div><label className="label text-[11px]">Date of Birth *</label><input type="date" className="input text-xs" value={missingForm.dateOfBirth} onChange={(e) => setMissingForm({ ...missingForm, dateOfBirth: e.target.value })} /></div>
                      )}
                      {!activeStudent.parentName && (
                        <div><label className="label text-[11px]">Parent / Guardian Name *</label><input className="input text-xs" value={missingForm.parentName} onChange={(e) => setMissingForm({ ...missingForm, parentName: e.target.value })} /></div>
                      )}
                      {!activeStudent.parentMobile && (
                        <div><label className="label text-[11px]">Parent Mobile *</label><input className="input text-xs" value={missingForm.parentMobile} onChange={(e) => setMissingForm({ ...missingForm, parentMobile: e.target.value })} /></div>
                      )}
                      {!activeStudent.city && (
                        <div><label className="label text-[11px]">City *</label><input className="input text-xs" value={missingForm.city} onChange={(e) => setMissingForm({ ...missingForm, city: e.target.value })} /></div>
                      )}
                      {!activeStudent.state && (
                        <div><label className="label text-[11px]">State *</label><input className="input text-xs" value={missingForm.state} onChange={(e) => setMissingForm({ ...missingForm, state: e.target.value })} /></div>
                      )}
                      {!activeStudent.pinCode && (
                        <div><label className="label text-[11px]">PIN Code *</label><input className="input text-xs" value={missingForm.pinCode} onChange={(e) => setMissingForm({ ...missingForm, pinCode: e.target.value })} /></div>
                      )}
                    </div>
                  </div>
                )}

                <div>
                  <label className="label text-xs">Optional School ID Card Upload (PDF/JPG/PNG, max 3 MB)</label>
                  <label className="flex items-center gap-2 rounded-xl border border-dashed border-ivory-400 bg-ivory-50 px-3 py-2 cursor-pointer hover:border-gold-500">
                    <Upload className="h-4 w-4 text-gold-700" />
                    <span>{idCardFileName || 'Attach School ID Card (if available)'}</span>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={handleIdCardFile} />
                  </label>
                </div>

                {/* Payment Section */}
                <div className="space-y-2.5 border-t border-ivory-200 pt-3">
                  <div className="font-bold text-imperial-950">Payment Method</div>
                  {!onlinePaymentEnabled && <OnlinePaymentComingSoon compact />}
                  <div className="flex gap-3">
                    {onlinePaymentEnabled && (
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" checked={paymentMode === 'ONLINE'} onChange={() => setPaymentMode('ONLINE')} /> Online Payment
                      </label>
                    )}
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input type="radio" checked={paymentMode === 'CASH'} onChange={() => setPaymentMode('CASH')} /> Authorised School Cash Collection (Pending Confirmation)
                    </label>
                  </div>
                  {paymentMode === 'CASH' && (
                    <div className="grid sm:grid-cols-2 gap-3 bg-ivory-50 p-3 rounded-xl border border-ivory-200">
                      <div>
                        <label className="label text-[11px]">Collecting Representative Name (optional now)</label>
                        <input className="input text-xs" placeholder="Coordinator Name" value={collectedByName} onChange={(e) => setCollectedByName(e.target.value)} />
                      </div>
                      <div>
                        <label className="label text-[11px]">Collection Date</label>
                        <input type="date" className="input text-xs" value={collectionDate} onChange={(e) => setCollectionDate(e.target.value)} />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label text-[11px]">Notes</label>
                        <input className="input text-xs" placeholder="Optional cash receipt remarks" value={cashNotes} onChange={(e) => setCashNotes(e.target.value)} />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setActiveStudent(null)} className="btn-outline text-xs">Cancel</button>
                  <button type="button" disabled={!modalExamId} onClick={() => setStep('review')} className="btn-gold text-xs">
                    Review Before Submitting →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-4 space-y-1.5">
                  <div className="font-bold text-imperial-950 text-sm">Complete Registration Review</div>
                  <div>Existing Student ID: <b className="font-mono">{activeStudent.studentUid}</b> (Unchanged)</div>
                  <div>Examination: <b>{modalExam?.title} ({modalExam?.code})</b></div>
                  <div>Academic Session: <b>{modalExam?.academicSession}</b></div>
                  <div>Exam Date: <b>{modalExam?.examDate ? formatDate(modalExam.examDate) : '—'}</b></div>
                  <div>Applicable Fee: <b>{formatCurrency(modalExam?.fee ?? 0)}</b></div>
                  <div>Payment Mode: <b>{paymentMode === 'CASH' ? 'School Cash (Pending Confirmation)' : 'Online'}</b></div>
                  <div>Registration Source: <b>SCHOOL_PORTAL</b></div>
                  <div>Identity Verification Status: <StudentVerificationBadge status={activeStudent.identityVerificationStatus} short /></div>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setStep('form')} className="btn-outline text-xs">← Back to Edit</button>
                  <button type="button" disabled={busy} onClick={submitSingle} className="btn-gold text-xs">
                    {busy ? 'Submitting…' : 'Confirm & Submit Examination Registration'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
