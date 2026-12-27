'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Clock, Flag, CheckCircle2, AlertCircle, ChevronLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { BrandCrest } from '@/components/BrandCrest';
import { StudentPhotoAvatar } from '@/components/StudentPhotoAvatar';

export default function OnlineExamRunner({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = React.use(params);
  const [data, setData] = useState<any>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [review, setReview] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/exams/attempt/${attemptId}`);
    const json = await res.json();
    if (!res.ok) { setError(json.error || 'Could not load examination session.'); return; }
    setData(json);
    setAnswers(json.attempt.answers || {});
    setReview(json.attempt.markedForReview || []);
    const rem = Math.max(0, Math.floor((new Date(json.attempt.expiresAt).getTime() - Date.now()) / 1000));
    setSecondsLeft(rem);
  }, [attemptId]);

  useEffect(() => { load(); }, [load]);

  const submitExam = useCallback(async () => {
    setSubmitting(true);
    await fetch(`/api/exams/attempt/${attemptId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submit' }),
    });
    await load();
    setSubmitting(false);
  }, [attemptId, load]);

  useEffect(() => {
    if (!data || data.attempt.status !== 'IN_PROGRESS' || secondsLeft === null) return;
    if (secondsLeft <= 0) { submitExam(); return; }
    const t = setTimeout(() => setSecondsLeft((s) => (s !== null ? s - 1 : 0)), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft, data, submitExam]);

  async function selectOption(questionId: string, optionIndex: number) {
    setAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
    setSaving(true);
    await fetch(`/api/exams/attempt/${attemptId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId, optionIndex }),
    });
    setSaving(false);
  }

  async function toggleReview(questionId: string) {
    setReview((prev) => (prev.includes(questionId) ? prev.filter((id) => id !== questionId) : [...prev, questionId]));
    await fetch(`/api/exams/attempt/${attemptId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questionId, toggleReview: true }),
    });
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ivory-100 p-6">
        <div className="card max-w-md text-center space-y-4">
          <AlertCircle className="h-10 w-10 text-rose-600 mx-auto" />
          <p className="text-sm text-imperial-800">{error}</p>
          <Link href="/student" className="btn-primary">Back to Dashboard</Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="min-h-screen flex items-center justify-center bg-ivory-100 text-imperial-600">Preparing secure examination session…</div>;
  }

  const { attempt, examination, questions } = data;
  const q = questions[currentIdx];
  const mins = Math.floor((secondsLeft || 0) / 60);
  const secs = (secondsLeft || 0) % 60;

  // Completed View
  if (attempt.status !== 'IN_PROGRESS') {
    return (
      <div className="min-h-screen bg-ivory-100 py-10 px-4">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="card bg-imperial-950 text-ivory-50 text-center p-8 space-y-4">
            <CheckCircle2 className="h-14 w-14 text-gold-400 mx-auto" />
            <span className="badge bg-gold-500 text-imperial-950">{attempt.status} • {attempt.isPractice ? 'PRACTICE' : 'OFFICIAL'}</span>
            <h1 className="font-serif text-3xl font-bold">{examination.title}</h1>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
              <div className="rounded-xl bg-imperial-900 p-3"><div className="text-xs text-imperial-300">Score</div><div className="font-serif text-2xl font-bold text-gold-300">{attempt.score}/{attempt.maxScore}</div></div>
              <div className="rounded-xl bg-imperial-900 p-3"><div className="text-xs text-imperial-300">Correct</div><div className="font-serif text-2xl font-bold text-emerald-400">{attempt.correctCount}</div></div>
              <div className="rounded-xl bg-imperial-900 p-3"><div className="text-xs text-imperial-300">Wrong</div><div className="font-serif text-2xl font-bold text-rose-400">{attempt.wrongCount}</div></div>
              <div className="rounded-xl bg-imperial-900 p-3"><div className="text-xs text-imperial-300">Skipped</div><div className="font-serif text-2xl font-bold text-ivory-200">{attempt.unansweredCount}</div></div>
            </div>
            <Link href="/student" className="btn-gold mt-4">Return to Student Dashboard</Link>
          </div>

          {attempt.revealAnswers ? (
            <div className="space-y-4">
              <h2 className="font-serif text-2xl font-bold text-imperial-950">Answer Key &amp; Explanations</h2>
              {questions.map((item: any) => {
                const chosen = answers[item.id];
                const isRight = chosen === item.correctOption;
                return (
                  <div key={item.id} className="card space-y-2">
                    <div className="flex justify-between text-xs"><span className="font-bold text-imperial-500">Q{item.number} • {item.topic}</span><span className={isRight ? 'badge-emerald' : 'badge-rose'}>{chosen === undefined ? 'UNANSWERED' : isRight ? 'CORRECT' : 'INCORRECT'}</span></div>
                    <p className="font-semibold text-sm text-imperial-950">{item.questionText}</p>
                    <div className="text-xs text-emerald-800"><b>Correct Answer:</b> {item.options[item.correctOption]}</div>
                    {item.explanation && <div className="text-xs text-imperial-600 bg-ivory-100 rounded-lg p-2.5">{item.explanation}</div>}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="card text-center text-sm text-imperial-600">
              <ShieldCheck className="h-6 w-6 text-gold-600 mx-auto mb-2" />
              Answer keys remain sealed until their authorised release by the Academic Council.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-ivory-100">
      <header className="bg-imperial-950 text-ivory-50 px-4 sm:px-6 py-3 flex items-center justify-between border-b-2 border-gold-500 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <BrandCrest className="h-8 w-8 shrink-0" />
          <div className="truncate">
            <div className="font-serif text-base font-bold truncate">{examination.title}</div>
            <div className="text-[11px] text-gold-300">{attempt.isPractice ? 'Timed Practice Mode' : 'Official Secure Examination'} • {saving ? 'Saving…' : 'Auto-saved'}</div>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {data.candidate && (
            <StudentPhotoAvatar
              studentUid={data.candidate.studentUid}
              hasPhoto={data.candidate.hasPhoto}
              photoUpdatedAt={data.candidate.photoUpdatedAt}
              photoStatus={data.candidate.photoStatus}
              name={data.candidate.fullName}
              size="xs"
            />
          )}
          <div className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-bold ${(secondsLeft || 0) < 120 ? 'bg-rose-600 text-white' : 'bg-imperial-900 text-gold-300 border border-gold-500/40'}`}>
            <Clock className="h-4 w-4" /> {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </div>
          <button disabled={submitting} onClick={submitExam} className="btn-gold py-1.5 px-4 text-xs">
            {submitting ? 'Submitting…' : 'Submit Exam'}
          </button>
        </div>
      </header>

      <div className="flex-1 container-page py-6 grid lg:grid-cols-4 gap-6">
        {/* Question Card */}
        <div className="lg:col-span-3 space-y-5">
          <div className="card p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-200 pb-3">
              <div className="flex items-center gap-2">
                <span className="badge-navy">Question {q.number} of {questions.length}</span>
                <span className="badge-gold">{q.topic}</span>
                <span className="text-xs text-imperial-500">+{q.marks} / -{q.negativeMarks}</span>
              </div>
              <button
                type="button"
                onClick={() => toggleReview(q.id)}
                className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border ${
                  review.includes(q.id) ? 'bg-amber-100 text-amber-800 border-amber-300' : 'text-imperial-600 border-ivory-300'
                }`}
              >
                <Flag className="h-3.5 w-3.5" /> {review.includes(q.id) ? 'Marked for Review' : 'Mark for Review'}
              </button>
            </div>

            <h2 className="text-base sm:text-lg font-semibold text-imperial-950 leading-relaxed">{q.questionText}</h2>

            <div className="space-y-2.5">
              {q.options.map((opt: string, idx: number) => {
                const selected = answers[q.id] === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => selectOption(q.id, idx)}
                    className={`w-full text-left rounded-xl border p-4 text-sm flex items-center gap-3 transition ${
                      selected
                        ? 'border-2 border-gold-500 bg-gold-50 font-semibold text-imperial-950'
                        : 'border-ivory-300 bg-white hover:border-imperial-300 text-imperial-800'
                    }`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${selected ? 'bg-imperial-950 text-gold-300' : 'bg-ivory-200 text-imperial-700'}`}>
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-ivory-200">
              <button disabled={currentIdx === 0} onClick={() => setCurrentIdx((i) => i - 1)} className="btn-outline py-2 text-xs">
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
              <button disabled={currentIdx >= questions.length - 1} onClick={() => setCurrentIdx((i) => i + 1)} className="btn-primary py-2 text-xs">
                Next <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Question Palette */}
        <aside className="card h-fit space-y-4">
          <h3 className="font-serif text-lg font-bold text-imperial-950">Question Palette</h3>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((item: any, idx: number) => {
              const isAns = answers[item.id] !== undefined;
              const isRev = review.includes(item.id);
              const isCurr = idx === currentIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-9 rounded-lg text-xs font-bold border transition ${
                    isCurr ? 'ring-2 ring-imperial-950 ring-offset-1' : ''
                  } ${
                    isRev
                      ? 'bg-amber-400 text-imperial-950 border-amber-500'
                      : isAns
                      ? 'bg-emerald-600 text-white border-emerald-700'
                      : 'bg-white text-imperial-700 border-ivory-300'
                  }`}
                >
                  {item.number}
                </button>
              );
            })}
          </div>
          <div className="text-[11px] space-y-1 text-imperial-600 border-t border-ivory-200 pt-3">
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-emerald-600" /> Answered ({Object.keys(answers).length})</div>
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded bg-amber-400" /> Marked for Review ({review.length})</div>
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-ivory-300 bg-white" /> Unanswered ({questions.length - Object.keys(answers).length})</div>
          </div>
        </aside>
      </div>
    </div>
  );
}
