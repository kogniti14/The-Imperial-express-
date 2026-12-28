'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Mail,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';

export function AdminExamDocumentsPanel({
  mode,
  notify,
  role,
}: {
  mode: 'results' | 'certificates';
  notify: (msg: string) => void;
  role?: string;
}) {
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [examId, setExamId] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [marksInput, setMarksInput] = useState('');
  const [maxMarksInput, setMaxMarksInput] = useState('100');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (examId) qs.set('examinationId', examId);
      if (schoolId) qs.set('schoolId', schoolId);
      if (q.trim()) qs.set('q', q.trim());
      const res = await fetch(`/api/admin/exam-documents?${qs.toString()}`);
      const json = await res.json();
      setData(json);
      if (!examId && json?.exams?.[0]?.id) setExamId(json.exams[0].id);
    } finally {
      setLoading(false);
    }
  }, [examId, schoolId, q]);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(payload: Record<string, any>) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/exam-documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        notify(json.message || 'Done!');
        await load();
        return json;
      }
      notify(json.error || 'Operation failed.');
      return json;
    } finally {
      setBusy(false);
    }
  }

  const s = data?.summary || {};
  const rows: any[] = data?.rows || [];
  const certs: any[] = data?.certificates || [];
  const exams: any[] = data?.exams || [];
  const schools: any[] = data?.schools || [];
  const zipReportUrl = `/api/admin/documents/zip?type=report-cards${examId ? `&examinationId=${encodeURIComponent(examId)}` : ''}${schoolId ? `&schoolId=${encodeURIComponent(schoolId)}` : ''}`;

  return (
    <div className="space-y-5">
      {/* Header Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="input max-w-xs text-xs" value={examId} onChange={(e) => setExamId(e.target.value)}>
          <option value="">All Examinations</option>
          {exams.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
        </select>
        <select className="input max-w-xs text-xs" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
          <option value="">All Schools</option>
          {schools.map((sc) => <option key={sc.id} value={sc.id}>{sc.schoolName} ({sc.schoolCode})</option>)}
        </select>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            placeholder="Search Student ID, name, school, roll no..."
            className="input py-2 pl-9 text-xs"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {mode === 'results' ? (
        <>
          <div className="rounded-xl border border-gold-300 bg-gold-50/60 px-4 py-3 text-xs text-imperial-900 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-gold-700 shrink-0 mt-0.5" />
            <div>
              <b>Strict Draft → Report Card → Publish Workflow:</b> Saving individual student marks keeps them <b>Draft / Unpublished</b> (hidden from students &amp; schools). <b>Generate All Report Cards</b> is separate from <b>Publish All Results</b>. Publishing automatically generates &amp; issues eligible Certificates and sends certificate emails <b>ONLY to Schools</b>.
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {[
              { label: 'Total Students', val: s.totalRegistered ?? 0, tone: 'bg-white' },
              { label: 'Not Entered', val: s.notEntered ?? 0, tone: 'bg-ivory-100' },
              { label: 'Draft Saved', val: s.draftSaved ?? 0, tone: 'bg-amber-50 border-amber-200' },
              { label: 'Verified', val: s.verified ?? 0, tone: 'bg-sky-50 border-sky-200' },
              { label: 'Report Cards', val: s.reportCardsGenerated ?? 0, tone: 'bg-indigo-50 border-indigo-200' },
              { label: 'Published', val: s.published ?? 0, tone: 'bg-emerald-50 border-emerald-200' },
              { label: 'Invalid', val: s.invalidCount ?? 0, tone: (s.invalidCount || 0) > 0 ? 'bg-rose-50 border-rose-300' : 'bg-white' },
            ].map((k) => (
              <div key={k.label} className={`rounded-xl border border-ivory-300 p-3 ${k.tone}`}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
                <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
              </div>
            ))}
          </div>

          {/* Separate Action Toolbar */}
          <div className="card space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy || !examId}
                onClick={() => postAction({ action: 'verify_all', examinationId: examId })}
                className="btn-outline py-2 px-3.5 text-xs"
              >
                1. Verify Saved Marks
              </button>

              <button
                type="button"
                disabled={busy || !examId}
                onClick={() => postAction({ action: 'generate_report_cards', examinationId: examId, schoolId: schoolId || undefined })}
                className="btn-primary py-2 px-4 text-xs"
              >
                <FileText className="h-3.5 w-3.5" /> 2. Generate All Report Cards (Unpublished)
              </button>

              <a href={zipReportUrl} className="btn-outline py-2 px-3.5 text-xs">
                <Download className="h-3.5 w-3.5" /> Download All Report Cards (ZIP)
              </a>

              {isSuperAdmin && (
                <button
                  type="button"
                  disabled={busy || !examId}
                  onClick={async () => {
                    const summaryText =
                      `Publication Readiness Summary:\n` +
                      `• Total Registered Students: ${s.totalRegistered ?? 0}\n` +
                      `• Marks Entered: ${s.marksEntered ?? 0}\n` +
                      `• Draft Saved: ${s.draftSaved ?? 0}\n` +
                      `• Verified: ${s.verified ?? 0}\n` +
                      `• Missing Marks: ${s.missingCount ?? 0}\n` +
                      `• Invalid Marks: ${s.invalidCount ?? 0}\n` +
                      `• Eligible for Publication: ${s.eligibleForPublication ?? 0}\n\n` +
                      `Proceed to Publish All Results and automatically issue eligible Certificates (emails to Schools ONLY)?`;
                    if (!window.confirm(summaryText)) return;
                    const res = await postAction({ action: 'publish_all_results', examinationId: examId, allowPartial: false });
                    if (res?.code === 'MISSING_MARKS') {
                      if (window.confirm(`${res.missingCount} student(s) have no marks entered.\n\nClick OK to explicitly publish ONLY the ${s.eligibleForPublication} completed records now (leaving missing ones unpublished).`)) {
                        await postAction({ action: 'publish_all_results', examinationId: examId, allowPartial: true });
                      }
                    }
                  }}
                  className="btn-gold py-2 px-4 text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> 3. Publish All Results &amp; Auto-Issue Certificates
                </button>
              )}
            </div>

            {isSuperAdmin && (
              <label className="inline-flex items-center gap-2 text-xs text-imperial-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={Boolean(data?.studentResultEmailEnabled)}
                  onChange={(e) => postAction({ action: 'toggle_student_result_emails', enabled: e.target.checked })}
                  className="h-4 w-4 accent-imperial-950"
                />
                <span>Also email individual students when results are published (default OFF; Schools always notified)</span>
              </label>
            )}
          </div>

          {/* Individual Marks Entry Editor */}
          {editing && (
            <div className="card border-2 border-gold-400 bg-gold-50/40 space-y-3">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="font-serif text-lg font-bold text-imperial-950">
                    Enter Marks (Saved as Draft / Unpublished): {editing.student.fullName}
                  </h3>
                  <div className="text-xs text-imperial-600">
                    Student ID: <span className="font-mono">{editing.student.studentUid}</span> • Exam: {editing.examination.shortTitle}
                  </div>
                </div>
                <button type="button" onClick={() => setEditing(null)} className="btn-outline py-1 px-3 text-xs">Cancel</button>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="label">Marks Obtained</label>
                  <input type="number" step="0.5" min={0} className="input" value={marksInput} onChange={(e) => setMarksInput(e.target.value)} />
                </div>
                <div>
                  <label className="label">Maximum Marks</label>
                  <input type="number" min={1} className="input" value={maxMarksInput} onChange={(e) => setMaxMarksInput(e.target.value)} />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const res = await postAction({
                      action: 'save_marks',
                      registrationId: editing.registrationId,
                      marksObtained: Number(marksInput),
                      totalMarks: Number(maxMarksInput),
                      workflowStatus: 'SAVED_UNPUBLISHED',
                    });
                    if (res?.success) setEditing(null);
                  }}
                  className="btn-primary py-2.5 text-xs"
                >
                  Save Marks (Draft – Unpublished)
                </button>
              </div>
            </div>
          )}

          {/* Student Marks Table */}
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Student / ID</th>
                  <th className="px-4 py-3">School</th>
                  <th className="px-4 py-3">Exam</th>
                  <th className="px-4 py-3">Marks / %</th>
                  <th className="px-4 py-3">Workflow Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {rows.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-imperial-500">No registrations found for this filter.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.registrationId}>
                      <td className="px-4 py-3 text-xs">
                        <b>{r.student.fullName}</b>
                        <div className="font-mono text-[10px] text-imperial-500">{r.student.studentUid}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">{r.student.schoolName}</td>
                      <td className="px-4 py-3 text-xs">{r.examination.shortTitle}</td>
                      <td className="px-4 py-3 text-xs font-bold">
                        {r.result ? `${r.result.marksObtained}/${r.result.totalMarks} (${r.result.percentage}% • ${r.result.grade || r.result.status})` : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={r.stage === 'PUBLISHED' ? 'badge-emerald' : r.stage === 'VERIFIED' ? 'badge-navy' : r.stage === 'NOT_ENTERED' ? 'bg-ivory-200 text-imperial-700 px-2 py-0.5 rounded-full text-[10px] font-bold' : 'badge-amber'}>
                          {r.stage.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {r.stage !== 'PUBLISHED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(r);
                              setMarksInput(r.result ? String(r.result.marksObtained) : '');
                              setMaxMarksInput(String(r.result?.totalMarks || r.examination.totalMarks || 100));
                            }}
                            className="text-xs font-bold text-gold-700 hover:underline"
                          >
                            {r.result ? 'Edit Draft Marks' : 'Enter Marks'}
                          </button>
                        )}
                        {r.result && (
                          <a href={`/api/results/${r.result.id}/pdf`} className="text-xs font-bold text-imperial-800 hover:underline">
                            Report Card PDF
                          </a>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* MODULE 3: CERTIFICATE MANAGEMENT (SCHOOLS-ONLY NOTIFICATIONS) */
        <div className="space-y-4">
          <div className="rounded-xl border border-gold-300 bg-gold-50/60 px-4 py-3 text-xs text-imperial-900">
            <b>Automatic Certificate Issuance (Schools-Only Notification):</b> Eligible certificates are automatically generated &amp; issued when Super Admin clicks <b>Publish All Results</b>. Certificate availability emails are sent <b>EXCLUSIVELY to registered Schools</b> — never to students.
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total Issued', val: s.certIssued ?? 0, tone: 'bg-emerald-50 border-emerald-200' },
              { label: 'Total Records', val: s.certTotal ?? 0, tone: 'bg-white' },
              { label: 'Reissued', val: s.certReissued ?? 0, tone: 'bg-amber-50 border-amber-200' },
              { label: 'School Email Pending', val: s.certSchoolEmailPending ?? 0, tone: 'bg-sky-50 border-sky-200' },
            ].map((k) => (
              <div key={k.label} className={`rounded-xl border border-ivory-300 p-3.5 ${k.tone}`}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
                <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
              </div>
            ))}
          </div>

          {isSuperAdmin && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => postAction({ action: 'retry_certificate_emails' })}
                className="btn-outline py-2 px-4 text-xs"
              >
                <Mail className="h-3.5 w-3.5" /> Retry School Certificate Emails
              </button>
            </div>
          )}

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Certificate No. / Code</th>
                  <th className="px-4 py-3">Recipient / School</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Issued On</th>
                  <th className="px-4 py-3">School Email</th>
                  <th className="px-4 py-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {certs.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-imperial-500">No certificates issued yet. Publish Results to auto-generate eligible certificates.</td></tr>
                ) : (
                  certs.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-mono text-xs">
                        <div>{c.certificateNumber}</div>
                        <div className="text-imperial-500">{c.verificationCode}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <b>{c.recipientName}</b>
                        <div className="text-imperial-500">{c.school?.schoolName || c.schoolName || '—'}</div>
                      </td>
                      <td className="px-4 py-3"><span className="badge-gold">{c.category}</span></td>
                      <td className="px-4 py-3 text-xs">{formatDate(c.issueDate)}</td>
                      <td className="px-4 py-3 text-xs font-semibold">{c.schoolEmailStatus || 'NOT_SENT'}</td>
                      <td className="px-4 py-3 text-right">
                        {!c.revoked ? (
                          <a href={`/api/certificates/${c.id}/pdf`} className="text-xs font-bold text-gold-700 hover:underline">PDF</a>
                        ) : (
                          <span className="badge-rose">REVOKED</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
