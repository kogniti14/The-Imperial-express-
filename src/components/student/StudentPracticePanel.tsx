'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  PlayCircle,
  RefreshCw,
  Trophy,
} from 'lucide-react';

function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function StudentPracticePanel() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'PRACTICE_SET' | 'PYQ' | 'HISTORY'>('PRACTICE_SET');

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch('/api/student/practice', { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not load PYQ & Practice Sets.');
      else setData(d);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function startOrResume(setId: string) {
    setStartingId(setId);
    setErr(null);
    try {
      const r = await fetch('/api/student/practice/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ setId }),
      });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Unable to open this set.');
        await load();
        return;
      }
      if (d.attemptId) {
        router.push(`/practice/${d.attemptId}`);
      }
    } finally {
      setStartingId(null);
    }
  }

  function renderSetList(items: any[]) {
    if (items.length === 0) {
      return (
        <div className="card p-8 text-center text-xs text-imperial-500">
          No published sets assigned to your class/examination yet. Check back soon!
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {items.map((s) => {
          const st = s.accessStatus;
          return (
            <div
              key={s.id}
              className={`card p-4 flex flex-wrap items-center justify-between gap-4 ${
                st === 'LOCKED'
                  ? 'opacity-75 bg-ivory-50/70'
                  : st === 'COMPLETED'
                  ? 'border-emerald-200 bg-emerald-50/30'
                  : 'border-gold-300'
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-gold-700">Set #{String(s.sequenceNumber).padStart(2, '0')}</span>
                  <h4 className="font-serif text-lg font-bold text-imperial-950">{s.title}</h4>
                  {st === 'LOCKED' && <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold"><Lock className="h-3 w-3" /> Locked</span>}
                  {st === 'AVAILABLE' && <span className="badge-gold text-[10px]">Available</span>}
                  {st === 'IN_PROGRESS' && <span className="badge-amber text-[10px]">In Progress</span>}
                  {st === 'COMPLETED' && <span className="badge-emerald text-[10px]">Completed &amp; Closed</span>}
                </div>
                <div className="text-[11px] text-imperial-600 flex flex-wrap gap-3">
                  <span>Subject: <b>{s.subject}</b></span>
                  <span>Class: <b>{s.classLevel === 'ALL' ? 'All Classes' : `Class ${s.classLevel}`}</b></span>
                  <span>Questions: <b>{s.totalQuestions} MCQs</b></span>
                  <span>Marks: <b>{s.totalMarks}</b></span>
                  <span>Duration: <b>{s.durationMinutes > 0 ? `${s.durationMinutes} min` : 'Untimed'}</b></span>
                  <span>Attempts: <b>1 (Permanent Lock)</b></span>
                </div>
                {st === 'COMPLETED' && s.attempt && (
                  <div className="text-[11px] text-emerald-800 font-semibold pt-0.5">
                    Score: {s.attempt.marksObtained} / {s.attempt.totalMarks} ({s.attempt.percentage}%) &bull; Completed — This set is closed and cannot be attempted again.
                  </div>
                )}
                {st === 'LOCKED' && (
                  <div className="text-[10px] text-slate-600">
                    Complete and submit the previous unlocked set to unlock this one.
                  </div>
                )}
              </div>

              <div className="shrink-0">
                {st === 'LOCKED' && (
                  <span className="btn-outline opacity-60 cursor-not-allowed text-xs py-2 px-3">
                    <Lock className="h-3.5 w-3.5" /> Locked
                  </span>
                )}
                {(st === 'AVAILABLE' || st === 'IN_PROGRESS') && (
                  <button
                    type="button"
                    disabled={startingId === s.id}
                    onClick={() => startOrResume(s.id)}
                    className="btn-gold text-xs py-2 px-4 font-bold"
                  >
                    <PlayCircle className="h-4 w-4" />
                    {startingId === s.id ? 'Opening…' : st === 'IN_PROGRESS' ? 'Resume Attempt' : 'Start Test'}
                  </button>
                )}
                {st === 'COMPLETED' && s.attempt && (
                  <button
                    type="button"
                    onClick={() => router.push(`/practice/${s.attempt.id}`)}
                    className="btn-outline text-xs py-2 px-3 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                  >
                    <Eye className="h-3.5 w-3.5" /> View Result
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-gold-600" /> PYQ &amp; Practice Sets (Sequential MCQ)
          </h2>
          <p className="text-xs text-imperial-600">
            Strict one-by-one sequence: complete and submit each set to view your instant score and unlock the next set. Completed sets are permanently locked.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline py-1.5 px-3 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {err && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {err}
        </div>
      )}

      {!loading && data && !data.eligible && (
        <div className="card border-amber-300 bg-amber-50/70 p-6 space-y-2 text-center">
          <Lock className="h-9 w-9 text-amber-700 mx-auto" />
          <h3 className="font-serif text-xl font-bold text-imperial-950">PYQ &amp; Practice Sets Locked</h3>
          <p className="text-xs text-amber-900 max-w-xl mx-auto">{data.reason}</p>
        </div>
      )}

      {!loading && data?.eligible && (
        <>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{data.message}</span>
          </div>

          <div className="flex flex-wrap gap-2 border-b border-ivory-200 pb-2">
            {[
              ['PRACTICE_SET', `Practice Sets (${(data.practiceSets || []).length})`],
              ['PYQ', `Previous Year Question Papers (${(data.pyqs || []).length})`],
              ['HISTORY', `My Practice History (${(data.history || []).length})`],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubTab(k as any)}
                className={`px-4 py-2 rounded-lg text-xs font-bold ${
                  subTab === k ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300 text-imperial-700 hover:border-gold-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {subTab === 'PRACTICE_SET' && renderSetList(data.practiceSets || [])}
          {subTab === 'PYQ' && renderSetList(data.pyqs || [])}
          {subTab === 'HISTORY' && (
            <div className="card overflow-x-auto p-0">
              <table className="w-full text-xs text-left">
                <thead className="bg-imperial-950 text-ivory-50 uppercase">
                  <tr>
                    <th className="p-3">Set Name</th>
                    <th className="p-3">Submitted</th>
                    <th className="p-3">Score</th>
                    <th className="p-3">Correct / Wrong / Skip</th>
                    <th className="p-3">Time Taken</th>
                    <th className="p-3 text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {(data.history || []).length === 0 && (
                    <tr><td colSpan={6} className="p-8 text-center text-imperial-500">No completed attempts yet.</td></tr>
                  )}
                  {(data.history || []).map((h: any) => (
                    <tr key={h.id}>
                      <td className="p-3 font-semibold text-imperial-950">
                        <div>{h.title}</div>
                        <div className="text-[10px] text-imperial-500">{h.setType} &bull; {h.subject}</div>
                      </td>
                      <td className="p-3 text-[11px]">{h.attempt?.submittedAt ? new Date(h.attempt.submittedAt).toLocaleString('en-IN') : '—'}</td>
                      <td className="p-3 font-bold text-emerald-700">
                        <Trophy className="h-3.5 w-3.5 inline mr-1" />
                        {h.attempt?.marksObtained}/{h.attempt?.totalMarks} ({h.attempt?.percentage}%)
                      </td>
                      <td className="p-3 text-[11px]">
                        <span className="text-emerald-700 font-bold">{h.attempt?.correctCount}C</span> /{' '}
                        <span className="text-rose-700 font-bold">{h.attempt?.incorrectCount}W</span> /{' '}
                        <span className="text-slate-600">{h.attempt?.unansweredCount}U</span>
                      </td>
                      <td className="p-3 text-[11px]"><Clock className="h-3 w-3 inline mr-1" />{fmtDuration(h.attempt?.timeTakenSeconds || 0)}</td>
                      <td className="p-3 text-right">
                        <button type="button" onClick={() => router.push(`/practice/${h.attempt.id}`)} className="text-gold-700 hover:underline font-bold">
                          Review Result
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
