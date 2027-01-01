'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Send,
  Trophy,
  XCircle,
} from 'lucide-react';

function fmtTime(sec: number) {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function PracticeAttemptPage() {
  const params = useParams();
  const router = useRouter();
  const attemptId = String(params?.attemptId || '');

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(`/api/student/practice/attempts/${attemptId}`, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) {
        setErr(d.error || 'Unable to load practice attempt.');
      } else {
        setData(d);
        if (d.attempt.status === 'IN_PROGRESS' && d.attempt.expiresAt) {
          const diff = Math.max(0, Math.floor((new Date(d.attempt.expiresAt).getTime() - new Date(d.attempt.serverNow).getTime()) / 1000));
          setRemainingSec(diff);
        } else {
          setRemainingSec(null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [attemptId]);

  useEffect(() => {
    if (attemptId) load();
  }, [attemptId, load]);

  const submitFinal = useCallback(async () => {
    setSubmitting(true);
    setConfirmOpen(false);
    setErr(null);
    try {
      const r = await fetch(`/api/student/practice/attempts/${attemptId}/submit`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Submission failed. Your saved answers are safe; please retry.');
      else await load();
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, load]);

  useEffect(() => {
    if (remainingSec === null || !data || data.attempt.status !== 'IN_PROGRESS') return;
    if (remainingSec <= 0) {
      submitFinal();
      return;
    }
    const t = setTimeout(() => setRemainingSec((s) => (s !== null ? s - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [remainingSec, data, submitFinal]);

  async function saveAnswer(questionId: string, selectedOption: string | null | undefined, markedForReview?: boolean) {
    if (!data || data.attempt.status !== 'IN_PROGRESS') return;
    // Optimistic UI update
    setData((prev: any) => ({
      ...prev,
      questions: prev.questions.map((q: any) =>
        q.id === questionId
          ? {
              ...q,
              ...(selectedOption !== undefined ? { selectedOption } : {}),
              ...(markedForReview !== undefined ? { markedForReview } : {}),
            }
          : q
      ),
    }));
    setSaving(true);
    try {
      const r = await fetch(`/api/student/practice/attempts/${attemptId}/answer`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, selectedOption, markedForReview }),
      });
      if (r.status === 409) {
        await load();
      }
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-ivory-50 flex items-center justify-center p-6 text-sm text-imperial-600">
        Loading examination environment…
      </div>
    );
  }

  if (err && !data) {
    return (
      <div className="min-h-screen bg-ivory-50 flex items-center justify-center p-6">
        <div className="card max-w-md w-full text-center space-y-4 p-8">
          <AlertCircle className="h-10 w-10 text-rose-600 mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-imperial-950">Access Restricted</h1>
          <p className="text-xs text-imperial-600">{err}</p>
          <Link href="/student" className="btn-primary text-xs inline-flex">
            <ArrowLeft className="h-4 w-4" /> Back to Student Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const att = data.attempt;
  const set = data.set;
  const questions = data.questions || [];
  const isCompleted = att.status === 'COMPLETED';
  const curQ = questions[idx];

  // ========== COMPLETED RESULT & ANSWER REVIEW PAGE ==========
  if (isCompleted) {
    return (
      <div className="min-h-screen bg-ivory-50 py-10 px-4">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/student" className="btn-outline text-xs py-2 px-3">
              <ArrowLeft className="h-4 w-4" /> Back to Student Dashboard
            </Link>
            <span className="inline-flex items-center gap-1.5 badge-emerald text-xs">
              <Lock className="h-3.5 w-3.5" /> Permanently Closed (No Reattempt)
            </span>
          </div>

          <div className="card p-6 space-y-4 border-gold-300 bg-gradient-to-br from-imperial-950 to-imperial-900 text-ivory-50">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] uppercase tracking-widest text-gold-300 font-bold">{set.setType} Result</div>
                <h1 className="font-serif text-3xl font-bold mt-1">{set.title}</h1>
                <p className="text-xs text-ivory-200 mt-1">
                  {data.student?.fullName} ({data.student?.studentUid}) &bull; Submitted {att.submittedAt ? new Date(att.submittedAt).toLocaleString('en-IN') : ''}
                </p>
              </div>
              <div className="text-center bg-white/10 rounded-2xl px-6 py-4 border border-white/15">
                <Trophy className="h-6 w-6 text-gold-300 mx-auto" />
                <div className="font-sans lining-nums text-3xl font-bold text-gold-300 mt-1">{att.percentage}%</div>
                <div className="text-[11px] text-ivory-200">{att.marksObtained} / {att.totalMarks} Marks</div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center text-xs pt-2">
              <div className="bg-white/10 rounded-xl p-3"><div className="text-ivory-300">Total Qs</div><div className="font-bold text-lg">{att.totalQuestions}</div></div>
              <div className="bg-emerald-500/20 rounded-xl p-3"><div className="text-emerald-200">Correct</div><div className="font-bold text-lg text-emerald-300">{att.correctCount}</div></div>
              <div className="bg-rose-500/20 rounded-xl p-3"><div className="text-rose-200">Incorrect</div><div className="font-bold text-lg text-rose-300">{att.incorrectCount}</div></div>
              <div className="bg-white/10 rounded-xl p-3"><div className="text-ivory-300">Unanswered</div><div className="font-bold text-lg">{att.unansweredCount}</div></div>
              <div className="bg-white/10 rounded-xl p-3"><div className="text-ivory-300">Time Taken</div><div className="font-bold text-lg">{fmtTime(att.timeTakenSeconds || 0)}</div></div>
            </div>

            <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/40 p-3 text-xs text-emerald-100">
              Completed – Your score has been generated. This Practice Set is now closed and cannot be attempted again. The next sequential set (if available) is now unlocked in your Student Dashboard!
            </div>
          </div>

          {set.revealAnswers && (
            <div className="space-y-3">
              <h2 className="font-serif text-2xl font-bold text-imperial-950">Answer Review</h2>
              {questions.map((q: any, i: number) => (
                <div key={q.id} className="card p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-imperial-950">
                      Q{i + 1}. {q.questionText}
                    </div>
                    {q.isCorrect === true && <span className="badge-emerald shrink-0"><CheckCircle2 className="h-3.5 w-3.5 inline mr-1" /> Correct</span>}
                    {q.isCorrect === false && <span className="badge-rose shrink-0"><XCircle className="h-3.5 w-3.5 inline mr-1" /> Incorrect</span>}
                    {q.isCorrect === null && <span className="badge-navy shrink-0">Unanswered</span>}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs">
                    {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                      const val = q[`option${opt}`];
                      const isRight = q.correctOption === opt;
                      const isPicked = q.selectedOption === opt;
                      return (
                        <div
                          key={opt}
                          className={`rounded-lg border p-2.5 ${
                            isRight
                              ? 'border-emerald-400 bg-emerald-50 font-semibold text-emerald-950'
                              : isPicked
                              ? 'border-rose-400 bg-rose-50 text-rose-900'
                              : 'border-ivory-200 bg-ivory-50/40 text-imperial-700'
                          }`}
                        >
                          <b>{opt}.</b> {val} {isRight && ' ✓ (Correct Answer)'}{isPicked && !isRight && ' (Your Answer)'}
                        </div>
                      );
                    })}
                  </div>
                  {q.explanation && (
                    <div className="rounded-lg bg-gold-50 border border-gold-200 p-2.5 text-xs text-imperial-800">
                      <b>Explanation:</b> {q.explanation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ========== ACTIVE MCQ EXAMINATION RUNNER ==========
  const answeredCount = questions.filter((q: any) => Boolean(q.selectedOption)).length;
  const markedCount = questions.filter((q: any) => Boolean(q.markedForReview)).length;

  return (
    <div className="min-h-screen bg-ivory-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-imperial-950 text-ivory-50 px-4 py-3 border-b border-gold-500/30 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-gold-300 font-bold">
              THE IMPERIAL EXPRESS &bull; {set.setType}
            </div>
            <h1 className="font-serif text-lg font-bold">{set.title}</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-ivory-200">{saving ? 'Saving…' : 'Auto-saved'}</span>
            {remainingSec !== null && (
              <span className={`font-mono font-bold text-sm px-3 py-1 rounded-lg border ${remainingSec < 120 ? 'bg-rose-600 border-rose-400 text-white' : 'bg-white/10 border-white/20 text-gold-300'}`}>
                <Clock className="h-3.5 w-3.5 inline mr-1" /> {fmtTime(remainingSec)}
              </span>
            )}
            <button type="button" onClick={() => setConfirmOpen(true)} disabled={submitting} className="btn-gold py-1.5 px-4 text-xs font-bold">
              <Send className="h-3.5 w-3.5" /> Submit Test
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-6xl w-full mx-auto flex-1 grid lg:grid-cols-4 gap-5 p-4 sm:p-6">
        {/* Main Question Area */}
        <div className="lg:col-span-3 space-y-4">
          {err && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" /> {err}
            </div>
          )}

          {curQ && (
            <div className="card p-6 space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-ivory-200 pb-3">
                <span className="badge-navy">Question {idx + 1} of {questions.length}</span>
                <span className="text-xs font-semibold text-imperial-500">Marks: {curQ.marks}</span>
              </div>
              <div className="text-base sm:text-lg font-semibold text-imperial-950 leading-relaxed">
                {curQ.questionText}
              </div>
              <div className="space-y-2.5">
                {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                  const picked = curQ.selectedOption === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => saveAnswer(curQ.id, opt)}
                      className={`w-full text-left rounded-xl border p-4 text-sm transition flex items-center gap-3 ${
                        picked
                          ? 'border-gold-500 bg-gold-50 ring-2 ring-gold-400 font-semibold text-imperial-950'
                          : 'border-ivory-300 bg-white hover:border-gold-300 text-imperial-800'
                      }`}
                    >
                      <span className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${picked ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'}`}>
                        {opt}
                      </span>
                      <span>{curQ[`option${opt}`]}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-ivory-200">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => saveAnswer(curQ.id, curQ.selectedOption, !curQ.markedForReview)}
                    className={`btn-outline py-1.5 px-3 text-xs ${curQ.markedForReview ? 'border-amber-500 bg-amber-50 text-amber-800' : ''}`}
                  >
                    <Flag className="h-3.5 w-3.5" /> {curQ.markedForReview ? 'Unmark Review' : 'Mark for Review'}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveAnswer(curQ.id, null)}
                    className="btn-outline py-1.5 px-3 text-xs"
                  >
                    Clear Response
                  </button>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} className="btn-outline py-1.5 px-4 text-xs disabled:opacity-40">
                    Previous
                  </button>
                  <button type="button" disabled={idx >= questions.length - 1} onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))} className="btn-primary py-1.5 px-4 text-xs disabled:opacity-40">
                    Next Question
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Question Palette */}
        <aside className="card p-4 h-fit space-y-4">
          <div className="text-xs font-bold uppercase text-imperial-700">Question Palette</div>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q: any, i: number) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setIdx(i)}
                className={`h-9 rounded-lg text-xs font-bold border transition ${
                  i === idx ? 'ring-2 ring-imperial-950' : ''
                } ${
                  q.markedForReview
                    ? 'bg-amber-400 text-imperial-950 border-amber-500'
                    : q.selectedOption
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white text-imperial-700 border-ivory-300'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="text-[11px] space-y-1 text-imperial-600 pt-2 border-t border-ivory-200">
            <div><span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600 mr-1.5" /> Answered: <b>{answeredCount}</b></div>
            <div><span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-400 mr-1.5" /> Marked for Review: <b>{markedCount}</b></div>
            <div><span className="inline-block h-2.5 w-2.5 rounded-sm bg-white border border-ivory-400 mr-1.5" /> Unanswered: <b>{questions.length - answeredCount}</b></div>
          </div>
          <button type="button" onClick={() => router.push('/student')} className="btn-outline w-full py-1.5 text-[11px]">
            Save &amp; Continue Later
          </button>
        </aside>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-serif text-xl font-bold text-imperial-950">Submit Final Answers?</h3>
            <p className="text-xs text-imperial-600">
              Answered: <b>{answeredCount}/{questions.length}</b> &bull; Unanswered: <b>{questions.length - answeredCount}</b>.
              <br /><br />
              Once submitted, this set will be <b>permanently locked</b> and cannot be attempted again. Your score will be calculated immediately and the next set will unlock.
            </p>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setConfirmOpen(false)} className="btn-outline py-2 px-4 text-xs">Cancel</button>
              <button type="button" disabled={submitting} onClick={submitFinal} className="btn-gold py-2 px-4 text-xs font-bold">
                {submitting ? 'Evaluating…' : 'Confirm & Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
