'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { formatDate } from '@/lib/utils';

export function AdminAdmitCardsPanel({
  notify,
  role,
}: {
  notify: (msg: string) => void;
  role?: string;
}) {
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [examId, setExamId] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (examId) qs.set('examinationId', examId);
      if (schoolId) qs.set('schoolId', schoolId);
      const res = await fetch(`/api/admin/admit-cards?${qs.toString()}`);
      const json = await res.json();
      setData(json);
      if (!examId && json?.exams?.[0]?.id) {
        setExamId(json.exams[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [examId, schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(payload: Record<string, any>) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/admit-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.ok) {
        notify(json.warning ? `${json.message} ⚠️ ${json.warning}` : json.message || 'Done!');
        await load();
      } else {
        notify(json.error || 'Operation failed.');
      }
    } finally {
      setBusy(false);
    }
  }

  const c = data?.counts || {};
  const cards: any[] = data?.admitCards || [];
  const notGen: any[] = data?.notGenerated || [];
  const exams: any[] = data?.exams || [];
  const schools: any[] = data?.schools || [];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-gold-300 bg-gold-50/60 px-4 py-3 text-xs text-imperial-900 flex items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 text-gold-700 shrink-0 mt-0.5" />
        <div>
          <b>Strict Super Admin Release Control:</b> Completing registration never auto-issues an Admit Card. Generate/prepare cards first (hidden, zero emails), preview them, and release only when ready via the final <b>Release Admit Cards</b> button.
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Not Generated', val: c.notGenerated ?? 0, tone: 'bg-white' },
          { label: 'Awaiting Release', val: c.awaitingRelease ?? 0, tone: 'bg-amber-50 border-amber-200' },
          { label: 'Released', val: c.released ?? 0, tone: 'bg-emerald-50 border-emerald-200' },
          { label: 'Email Failed', val: c.emailFailed ?? 0, tone: (c.emailFailed || 0) > 0 ? 'bg-rose-50 border-rose-200' : 'bg-white' },
        ].map((k) => (
          <div key={k.label} className={`rounded-xl border border-ivory-300 p-3.5 ${k.tone}`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <select className="input max-w-sm text-xs" value={examId} onChange={(e) => setExamId(e.target.value)}>
            <option value="">All Examinations</option>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.shortTitle} – {e.title}</option>)}
          </select>
          <select className="input max-w-sm text-xs" value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            <option value="">All Schools</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.schoolName} ({s.schoolCode})</option>)}
          </select>
          <button type="button" onClick={load} className="btn-outline py-2 px-3 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy || !examId}
            onClick={() => runAction({ action: 'generate_bulk', examinationId: examId, schoolId: schoolId || undefined })}
            className="btn-primary py-2 px-4 text-xs"
          >
            1. Generate All Admit Cards (Hidden)
          </button>

          <a
            href={`/api/admin/documents/zip?type=admit-cards${examId ? `&examinationId=${encodeURIComponent(examId)}` : ''}${schoolId ? `&schoolId=${encodeURIComponent(schoolId)}` : ''}`}
            className="btn-outline py-2 px-3 text-xs"
          >
            Download All Admit Cards (ZIP)
          </a>

          {isSuperAdmin && (
            <>
              <button
                type="button"
                disabled={busy || (!examId && !schoolId)}
                onClick={() => {
                  const targetLabel = schoolId
                    ? `selected school's Admit Cards`
                    : `ALL eligible Admit Cards for this examination`;
                  if (!window.confirm(`Confirm Official Release?\n\nThis will immediately make ${targetLabel} available in the Student & School Portals and trigger official email notifications to those students and their schools.`)) {
                    return;
                  }
                  runAction({
                    action: 'release',
                    scope: schoolId ? 'school' : 'all',
                    examinationId: examId || undefined,
                    schoolId: schoolId || undefined,
                  });
                }}
                className="btn-gold py-2 px-4 text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> 2. Release All Admit Cards {schoolId ? '(Selected School)' : ''}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => runAction({ action: 'retry_emails', examinationId: examId || undefined })}
                className="btn-outline py-2 px-3 text-xs"
              >
                <Mail className="h-3.5 w-3.5" /> Retry Failed Emails
              </button>
            </>
          )}
        </div>
      </div>

      {/* Eligible but Not Yet Generated */}
      {notGen.length > 0 && (
        <div className="card space-y-2">
          <h3 className="font-serif text-lg font-bold text-imperial-950">
            Paid Registrations — Admit Card Not Generated ({notGen.length})
          </h3>
          <div className="flex flex-wrap gap-2 text-xs">
            {notGen.slice(0, 20).map((r) => (
              <span key={r.id} className="rounded-lg bg-ivory-100 border border-ivory-300 px-2.5 py-1">
                <b>{r.student?.fullName}</b> ({r.regNumber}) • {r.examination?.shortTitle}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Generated / Released Table */}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm text-left">
          <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Roll No.</th>
              <th className="px-4 py-3">Student / School</th>
              <th className="px-4 py-3">Exam</th>
              <th className="px-4 py-3">Release Status</th>
              <th className="px-4 py-3">Emails (Student / School)</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200">
            {cards.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-sm text-imperial-500">No Admit Cards generated yet for this filter.</td></tr>
            ) : (
              cards.map((ac) => (
                <tr key={ac.id}>
                  <td className="px-4 py-3 font-mono font-bold text-xs">{ac.rollNumber}</td>
                  <td className="px-4 py-3 text-xs">
                    <b>{ac.student?.fullName}</b> ({ac.student?.studentUid})
                    <div className="text-imperial-500">{ac.student?.schoolName}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{ac.examination?.shortTitle}</td>
                  <td className="px-4 py-3 text-xs">
                    <span className={ac.published ? 'badge-emerald' : 'badge-amber'}>
                      {ac.published ? (ac.releaseStatus || 'RELEASED') : 'AWAITING RELEASE'}
                    </span>
                    {ac.releasedAt && <div className="text-[10px] text-imperial-500 mt-0.5">{formatDate(ac.releasedAt)}</div>}
                  </td>
                  <td className="px-4 py-3 text-[10px] space-y-0.5">
                    <div>Student: <b>{ac.studentEmailStatus || 'NOT_SENT'}</b></div>
                    <div>School: <b>{ac.schoolEmailStatus || 'NOT_SENT'}</b></div>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    <a href={`/api/admit-cards/${ac.id}/pdf`} className="text-xs font-bold text-imperial-800 hover:underline">
                      Preview PDF
                    </a>
                    {isSuperAdmin && !ac.published && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Release Admit Card for ${ac.student?.fullName}? This will notify the student and their school.`)) return;
                          runAction({ action: 'release', scope: 'individual', admitCardIds: [ac.id] });
                        }}
                        className="text-xs font-bold text-emerald-700 hover:underline"
                      >
                        Release
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
