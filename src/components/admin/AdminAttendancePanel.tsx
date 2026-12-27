'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Download, CheckCircle2, AlertCircle, Save, Users } from 'lucide-react';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';

type AttStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';

export function AdminAttendancePanel({ notify }: { notify: (msg: string) => void }) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [type, setType] = useState<'DAILY' | 'CLASS' | 'EXAM'>('DAILY');
  const [classLevel, setClassLevel] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [examinationId, setExaminationId] = useState('');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const [data, setData] = useState<any>(null);
  const [draft, setDraft] = useState<Record<string, { status: AttStatus; remarks: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'mark' | 'history'>('mark');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ date, type, month });
      if (classLevel) qs.set('classLevel', classLevel);
      if (schoolId) qs.set('schoolId', schoolId);
      if (type === 'EXAM' && examinationId) qs.set('examinationId', examinationId);
      const res = await fetch(`/api/admin/attendance?${qs.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Unable to load attendance.');
        return;
      }
      setData(json);
      const nextDraft: Record<string, { status: AttStatus; remarks: string }> = {};
      for (const stu of json.roster || []) {
        nextDraft[stu.id] = {
          status: (stu.status || 'PRESENT') as AttStatus,
          remarks: stu.remarks || '',
        };
      }
      setDraft(nextDraft);
      if (type === 'EXAM' && !examinationId && json.examinations?.[0]?.id) {
        setExaminationId(json.examinations[0].id);
      }
    } catch {
      setError('Network error loading attendance.');
    } finally {
      setLoading(false);
    }
  }, [date, type, classLevel, schoolId, examinationId, month]);

  useEffect(() => {
    load();
  }, [load]);

  function markAll(status: AttStatus) {
    const next: Record<string, { status: AttStatus; remarks: string }> = {};
    for (const stu of data?.roster || []) {
      next[stu.id] = { status, remarks: draft[stu.id]?.remarks || '' };
    }
    setDraft(next);
  }

  async function saveAttendance() {
    const roster = data?.roster || [];
    if (roster.length === 0) return;
    if (type === 'EXAM' && !examinationId) {
      setError('Select an examination before saving Exam Attendance.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const entries = roster.map((s: any) => ({
        studentId: s.id,
        status: draft[s.id]?.status || 'PRESENT',
        remarks: draft[s.id]?.remarks || '',
      }));
      const res = await fetch('/api/admin/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date,
          type,
          examinationId: type === 'EXAM' ? examinationId : null,
          entries,
        }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error || 'Failed to save attendance.');
      else {
        notify(json.message || 'Attendance saved safely!');
        load();
      }
    } catch {
      setError('Network error saving attendance.');
    } finally {
      setSaving(false);
    }
  }

  const exportQs = new URLSearchParams({ date, type, month, format: 'csv' });
  if (classLevel) exportQs.set('classLevel', classLevel);
  if (schoolId) exportQs.set('schoolId', schoolId);
  if (type === 'EXAM' && examinationId) exportQs.set('examinationId', examinationId);

  const s = data?.summary || {};
  const roster: any[] = data?.roster || [];
  const history: any[] = data?.history || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 p-5 text-white border border-gold-500/30">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-gold-500/20 border border-gold-400/40 flex items-center justify-center">
              <CalendarCheck className="h-6 w-6 text-gold-400" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-400">Zero Data Loss Protected · Vault Synced</div>
              <h2 className="font-serif text-2xl font-bold">Attendance Management</h2>
              <p className="text-xs text-ivory-300">Daily, Class-wise, and Examination attendance with historical tracking &amp; CSV reports.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/admin/attendance?${exportQs.toString().replace('format=csv', 'format=pdf')}`} className="btn-gold py-1.5 px-3 text-xs inline-flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5" /> Download Dual-Branded PDF Sheet
            </a>
            <a href={`/api/admin/attendance?${exportQs.toString()}`} className="btn-outline py-1.5 px-3 text-xs bg-white/10 text-white border-white/20 inline-flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </a>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Mode & View Controls */}
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['DAILY', 'CLASS', 'EXAM'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${type === t ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700 hover:bg-ivory-300'}`}
              >
                {t === 'DAILY' ? 'Daily Attendance' : t === 'CLASS' ? 'Class-wise' : 'Examination Attendance'}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setView('mark')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === 'mark' ? 'bg-gold-100 text-gold-900 border border-gold-300' : 'text-imperial-600'}`}
            >
              Mark Attendance
            </button>
            <button
              type="button"
              onClick={() => setView('history')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${view === 'history' ? 'bg-gold-100 text-gold-900 border border-gold-300' : 'text-imperial-600'}`}
            >
              Historical Reports
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="label">{view === 'history' ? 'Month' : 'Date'}</label>
            {view === 'history' ? (
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="input py-2 text-xs" />
            ) : (
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input py-2 text-xs" />
            )}
          </div>
          <div>
            <label className="label">Class</label>
            <select value={classLevel} onChange={(e) => setClassLevel(e.target.value)} className="input py-2 text-xs">
              <option value="">All Classes (4–9)</option>
              {['4', '5', '6', '7', '8', '9'].map((c) => (
                <option key={c} value={c}>Class {c}</option>
              ))}
            </select>
          </div>
          {(data?.schools || []).length > 0 && (
            <div>
              <label className="label">School</label>
              <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} className="input py-2 text-xs">
                <option value="">All Schools</option>
                {(data?.schools || []).map((sc: any) => (
                  <option key={sc.id} value={sc.id}>{sc.schoolName}</option>
                ))}
              </select>
            </div>
          )}
          {type === 'EXAM' && (
            <div>
              <label className="label">Examination</label>
              <select value={examinationId} onChange={(e) => setExaminationId(e.target.value)} className="input py-2 text-xs">
                <option value="">Select Exam</option>
                {(data?.examinations || []).map((ex: any) => (
                  <option key={ex.id} value={ex.id}>{ex.shortTitle} — {ex.title}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Students', val: s.totalStudents ?? 0 },
          { label: 'Present', val: s.present ?? 0 },
          { label: 'Absent', val: s.absent ?? 0 },
          { label: 'Late / Excused', val: (s.late ?? 0) + (s.excused ?? 0) },
          { label: 'Attendance %', val: `${s.ratePercent ?? 0}%` },
        ].map((k) => (
          <div key={k.label} className="card p-3.5">
            <div className="text-[10px] font-semibold uppercase text-imperial-500">{k.label}</div>
            <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{k.val}</div>
          </div>
        ))}
      </div>

      {view === 'mark' ? (
        <div className="table-wrap bg-white">
          <div className="px-4 py-3 border-b border-ivory-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-serif text-lg font-bold text-imperial-950">
              <Users className="h-5 w-5 text-gold-700" /> Attendance Roster ({roster.length})
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => markAll('PRESENT')} className="btn-outline py-1.5 px-3 text-xs">
                Mark All Present
              </button>
              <button type="button" onClick={() => markAll('ABSENT')} className="btn-outline py-1.5 px-3 text-xs">
                Mark All Absent
              </button>
              <button type="button" disabled={saving || roster.length === 0} onClick={saveAttendance} className="btn-gold py-1.5 px-4 text-xs inline-flex items-center gap-1.5">
                <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Attendance'}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-imperial-500">Loading student roster…</div>
          ) : roster.length === 0 ? (
            <div className="p-8 text-center text-xs text-imperial-500">No students match the selected filter.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-ivory-200 uppercase text-[10px] text-imperial-600">
                  <tr>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-4 py-2.5">Class</th>
                    <th className="px-4 py-2.5">School</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {roster.map((stu) => {
                    const cur = draft[stu.id]?.status || 'PRESENT';
                    return (
                      <tr key={stu.id}>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <StudentPhotoAvatar
                              studentUid={stu.studentUid}
                              hasPhoto={Boolean(stu.hasPhoto ?? stu.photoUrl)}
                              photoUpdatedAt={stu.photoUpdatedAt}
                              photoStatus={stu.photoStatus}
                              name={stu.fullName}
                              size="xs"
                            />
                            <div>
                              <div className="font-semibold text-imperial-950">{stu.fullName}</div>
                              <div className="font-mono text-[10px] text-imperial-500">{stu.studentUid}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">Class {stu.currentClass} {stu.section || ''}</td>
                        <td className="px-4 py-2.5 text-imperial-600">{stu.schoolName}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as AttStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setDraft((prev) => ({ ...prev, [stu.id]: { status: st, remarks: prev[stu.id]?.remarks || '' } }))}
                                className={`rounded-md px-2 py-1 text-[10px] font-bold border transition ${
                                  cur === st
                                    ? st === 'PRESENT'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : st === 'ABSENT'
                                      ? 'bg-rose-600 text-white border-rose-600'
                                      : st === 'LATE'
                                      ? 'bg-amber-500 text-white border-amber-500'
                                      : 'bg-sky-600 text-white border-sky-600'
                                    : 'bg-white text-imperial-600 border-ivory-300 hover:bg-ivory-100'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            value={draft[stu.id]?.remarks || ''}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                [stu.id]: { status: prev[stu.id]?.status || 'PRESENT', remarks: e.target.value },
                              }))
                            }
                            placeholder="Optional note…"
                            className="input py-1 px-2 text-[11px] min-w-[140px]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="table-wrap bg-white">
          <div className="px-4 py-3 border-b border-ivory-200 font-serif text-lg font-bold text-imperial-950">
            Historical Attendance Records ({history.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-ivory-200 uppercase text-[10px] text-imperial-600">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-4 py-2.5">Class</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Marked By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {history.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-6 text-center text-imperial-500">No historical attendance records found for this filter.</td></tr>
                ) : (
                  history.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2 whitespace-nowrap font-mono">{String(r.date).slice(0, 10)}</td>
                      <td className="px-4 py-2">{r.type}{r.examination?.shortTitle ? ` · ${r.examination.shortTitle}` : ''}</td>
                      <td className="px-4 py-2"><b>{r.student?.fullName}</b> <span className="font-mono text-[10px] text-imperial-500">{r.student?.studentUid}</span></td>
                      <td className="px-4 py-2">Class {r.classLevel}</td>
                      <td className="px-4 py-2">
                        <span className={r.status === 'PRESENT' ? 'badge-emerald' : r.status === 'ABSENT' ? 'badge-rose' : r.status === 'LATE' ? 'badge-amber' : 'badge-navy'}>
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-imperial-500">{r.markedByName || '—'}</td>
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
