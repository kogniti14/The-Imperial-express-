'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';

export function AdminPracticePanel({ notify }: { notify?: (m: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<any>({});
  const [sets, setSets] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [subTab, setSubTab] = useState<'sets' | 'performance'>('sets');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [newSet, setNewSet] = useState({
    title: '',
    setType: 'PRACTICE_SET',
    classLevel: '8',
    subject: 'Mathematics',
    examinationId: '',
    sequenceNumber: 1,
    durationMinutes: 30,
    marksPerCorrect: 1,
    negativeMarks: 0,
    revealAnswers: true,
  });

  const [manageSet, setManageSet] = useState<any>(null);
  const [newQ, setNewQ] = useState({
    questionText: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    correctOption: 'A',
    explanation: '',
    marks: 1,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/admin/practice', { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) {
        setSummary(d.summary || {});
        setSets(d.sets || []);
        setExams(d.exams || []);
        setAttempts(d.attempts || []);
      } else setErr(d.error || 'Could not load practice module.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function openQuestions(setId: string) {
    const r = await fetch(`/api/admin/practice?setId=${encodeURIComponent(setId)}`, { cache: 'no-store' });
    const d = await r.json();
    if (r.ok) setManageSet(d.set);
  }

  async function createSet(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const r = await fetch('/api/admin/practice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_SET', ...newSet }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Could not create set.');
    else {
      setMsg(`Created ${d.set.setCode} (${d.set.title}). Add MCQ questions and then publish!`);
      setNewSet({ ...newSet, title: '', sequenceNumber: newSet.sequenceNumber + 1 });
      await load();
    }
  }

  async function setStatus(id: string, status: string) {
    setErr(null);
    const r = await fetch('/api/admin/practice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'UPDATE_SET_STATUS', id, status }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Status update failed.');
    else {
      setMsg(`Updated set status to ${status}.`);
      notify?.(`Set status updated to ${status}`);
      await load();
    }
  }

  async function addQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!manageSet) return;
    setErr(null);
    const r = await fetch('/api/admin/practice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ADD_QUESTION', setId: manageSet.id, ...newQ }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Could not add question.');
    else {
      setNewQ({ questionText: '', optionA: '', optionB: '', optionC: '', optionD: '', correctOption: 'A', explanation: '', marks: manageSet.marksPerCorrect || 1 });
      await openQuestions(manageSet.id);
      await load();
    }
  }

  async function deleteQuestion(qId: string) {
    if (!manageSet || !window.confirm('Delete this MCQ question?')) return;
    const r = await fetch('/api/admin/practice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'DELETE_QUESTION', questionId: qId }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Could not delete question.');
    else {
      await openQuestions(manageSet.id);
      await load();
    }
  }

  async function resetAttempt(attId: string, name: string) {
    const reason = window.prompt(`Enter mandatory audit reason to reset ${name}'s completed attempt:`);
    if (!reason || reason.trim().length < 5) return;
    const r = await fetch('/api/admin/practice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'RESET_ATTEMPT', attemptId: attId, reason: reason.trim() }),
    });
    const d = await r.json();
    if (!r.ok) setErr(d.error || 'Reset failed.');
    else {
      setMsg(d.message || 'Attempt reset.');
      await load();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-gold-600" /> PYQ &amp; Practice Set Management
          </h2>
          <p className="text-xs text-imperial-600">
            Create sequential MCQ Practice Sets &amp; PYQs, manage answer keys, monitor student scores, and audit attempt resets.
          </p>
        </div>
        <button type="button" onClick={load} className="btn-outline text-xs py-1.5 px-3">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 text-center">
        {[
          ['Sets', summary.totalSets ?? 0],
          ['Published', summary.publishedSets ?? 0],
          ['Eligible', summary.eligibleStudents ?? 0],
          ['Started', summary.studentsStarted ?? 0],
          ['Completed', summary.studentsCompleted ?? 0],
          ['In Progress', summary.inProgressAttempts ?? 0],
          ['Attempts', summary.completedAttempts ?? 0],
          ['Avg %', `${summary.avgScorePct ?? 0}%`],
          ['High %', `${summary.highestPct ?? 0}%`],
          ['Low %', `${summary.lowestPct ?? 0}%`],
        ].map(([lbl, val]) => (
          <div key={String(lbl)} className="card p-2.5">
            <div className="text-[9px] font-bold uppercase text-imperial-500">{lbl}</div>
            <div className="text-lg font-bold text-imperial-950 tabular-nums">{val}</div>
          </div>
        ))}
      </div>

      {msg && <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> {msg}</div>}
      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      <div className="flex gap-2 border-b border-ivory-200 pb-2">
        <button type="button" onClick={() => setSubTab('sets')} className={`px-4 py-2 rounded-lg text-xs font-bold ${subTab === 'sets' ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300'}`}>Sets &amp; Questions ({sets.length})</button>
        <button type="button" onClick={() => setSubTab('performance')} className={`px-4 py-2 rounded-lg text-xs font-bold ${subTab === 'performance' ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300'}`}>Student Performance ({attempts.length})</button>
      </div>

      {subTab === 'sets' && (
        <div className="space-y-5">
          <form onSubmit={createSet} className="card p-4 grid sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
            <input className="input py-1.5 sm:col-span-2" placeholder="Set Title (e.g. Practice Set 01 – Algebra)" value={newSet.title} onChange={(e) => setNewSet({ ...newSet, title: e.target.value })} required />
            <select className="input py-1.5" value={newSet.setType} onChange={(e) => setNewSet({ ...newSet, setType: e.target.value })}>
              <option value="PRACTICE_SET">Practice Set</option>
              <option value="PYQ">PYQ (Previous Year Paper)</option>
            </select>
            <select className="input py-1.5" value={newSet.classLevel} onChange={(e) => setNewSet({ ...newSet, classLevel: e.target.value })}>
              <option value="ALL">All Classes</option>
              {['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}
            </select>
            <input className="input py-1.5" placeholder="Subject" value={newSet.subject} onChange={(e) => setNewSet({ ...newSet, subject: e.target.value })} />
            <select className="input py-1.5" value={newSet.examinationId} onChange={(e) => setNewSet({ ...newSet, examinationId: e.target.value })}>
              <option value="">All Eligible Exams</option>
              {exams.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
            </select>
            <input type="number" min={1} className="input py-1.5" placeholder="Seq #" value={newSet.sequenceNumber} onChange={(e) => setNewSet({ ...newSet, sequenceNumber: Number(e.target.value) })} />
            <input type="number" min={0} className="input py-1.5" placeholder="Duration (min)" value={newSet.durationMinutes} onChange={(e) => setNewSet({ ...newSet, durationMinutes: Number(e.target.value) })} />
            <input type="number" step="0.25" min={0.25} className="input py-1.5" placeholder="Marks / Correct" value={newSet.marksPerCorrect} onChange={(e) => setNewSet({ ...newSet, marksPerCorrect: Number(e.target.value) })} />
            <input type="number" step="0.25" min={0} className="input py-1.5" placeholder="Negative Marks" value={newSet.negativeMarks} onChange={(e) => setNewSet({ ...newSet, negativeMarks: Number(e.target.value) })} />
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={newSet.revealAnswers} onChange={(e) => setNewSet({ ...newSet, revealAnswers: e.target.checked })} /> Reveal answers after submit</label>
            <button type="submit" className="btn-gold py-2 text-xs font-bold"><Plus className="h-4 w-4" /> Create Set</button>
          </form>

          <div className="card overflow-x-auto p-0">
            <table className="w-full text-xs text-left">
              <thead className="bg-imperial-950 text-ivory-50 uppercase">
                <tr>
                  <th className="p-3">Seq / Code</th>
                  <th className="p-3">Title &amp; Subject</th>
                  <th className="p-3">Type / Class</th>
                  <th className="p-3">Qs / Marks / Time</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {sets.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-imperial-500">No PYQs or Practice Sets created yet.</td></tr>}
                {sets.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3 font-mono"><b>#{String(s.sequenceNumber).padStart(2, '0')}</b><div className="text-[10px] text-gold-700">{s.setCode}</div></td>
                    <td className="p-3 font-semibold">{s.title}<div className="text-[10px] text-imperial-500">{s.subject}</div></td>
                    <td className="p-3 text-[11px]">{s.setType} &bull; Class {s.classLevel}</td>
                    <td className="p-3 text-[11px]">{s._count?.questions ?? 0} Qs / {s.totalMarks} M / {s.durationMinutes}m</td>
                    <td className="p-3"><span className={s.status === 'PUBLISHED' ? 'badge-emerald' : 'badge-amber'}>{s.status}</span></td>
                    <td className="p-3 text-right space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => openQuestions(s.id)} className="btn-outline py-1 px-2.5 text-[11px]">Manage Qs</button>
                      {s.status !== 'PUBLISHED' ? (
                        <button type="button" onClick={() => setStatus(s.id, 'PUBLISHED')} className="btn-primary bg-emerald-700 hover:bg-emerald-800 py-1 px-2.5 text-[11px]">Publish</button>
                      ) : (
                        <button type="button" onClick={() => setStatus(s.id, 'UNPUBLISHED')} className="btn-outline py-1 px-2.5 text-[11px]">Unpublish</button>
                      )}
                      <button type="button" onClick={() => setStatus(s.id, 'ARCHIVED')} className="text-rose-600 hover:underline text-[11px]">Archive</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'performance' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-ivory-50 uppercase">
              <tr>
                <th className="p-3">Student</th>
                <th className="p-3">Set</th>
                <th className="p-3">Status</th>
                <th className="p-3">Score / %</th>
                <th className="p-3">Submitted</th>
                <th className="p-3 text-right">Reset</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200">
              {attempts.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-imperial-500">No student attempts recorded yet.</td></tr>}
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td className="p-3 font-semibold">{a.student?.fullName || 'Student'}<div className="text-[10px] text-imperial-500 font-mono">{a.student?.studentUid}</div></td>
                  <td className="p-3">{a.practiceSet?.title}</td>
                  <td className="p-3"><span className={a.status === 'COMPLETED' ? 'badge-emerald' : 'badge-amber'}>{a.status}</span></td>
                  <td className="p-3 font-bold">{a.marksObtained}/{a.totalMarks} ({a.percentage}%)</td>
                  <td className="p-3 text-[11px]">{a.submittedAt ? new Date(a.submittedAt).toLocaleString('en-IN') : 'In Progress'}</td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => resetAttempt(a.id, a.student?.fullName || 'student')} className="text-rose-700 hover:underline font-semibold inline-flex items-center gap-1">
                      <RotateCcw className="h-3.5 w-3.5" /> Audited Reset
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Question Manager Modal */}
      {manageSet && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">MCQ Questions — {manageSet.title}</h3>
                <p className="text-xs text-imperial-500 font-mono">{manageSet.setCode} &bull; {(manageSet.questions || []).length} questions</p>
              </div>
              <button type="button" onClick={() => setManageSet(null)} className="p-1.5 rounded-lg hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>

            <form onSubmit={addQuestion} className="bg-ivory-50 rounded-xl p-4 border border-ivory-200 grid sm:grid-cols-2 gap-3 text-xs">
              <textarea className="input sm:col-span-2 bg-white min-h-[60px]" placeholder="Enter MCQ question text…" value={newQ.questionText} onChange={(e) => setNewQ({ ...newQ, questionText: e.target.value })} required />
              <input className="input py-1.5 bg-white" placeholder="Option A" value={newQ.optionA} onChange={(e) => setNewQ({ ...newQ, optionA: e.target.value })} required />
              <input className="input py-1.5 bg-white" placeholder="Option B" value={newQ.optionB} onChange={(e) => setNewQ({ ...newQ, optionB: e.target.value })} required />
              <input className="input py-1.5 bg-white" placeholder="Option C" value={newQ.optionC} onChange={(e) => setNewQ({ ...newQ, optionC: e.target.value })} required />
              <input className="input py-1.5 bg-white" placeholder="Option D" value={newQ.optionD} onChange={(e) => setNewQ({ ...newQ, optionD: e.target.value })} required />
              <select className="input py-1.5 bg-white" value={newQ.correctOption} onChange={(e) => setNewQ({ ...newQ, correctOption: e.target.value })}>
                <option value="A">Correct: A</option><option value="B">Correct: B</option><option value="C">Correct: C</option><option value="D">Correct: D</option>
              </select>
              <input className="input py-1.5 bg-white" placeholder="Explanation (optional)" value={newQ.explanation} onChange={(e) => setNewQ({ ...newQ, explanation: e.target.value })} />
              <button type="submit" className="btn-primary sm:col-span-2 py-2 text-xs font-bold"><Plus className="h-4 w-4" /> Add MCQ Question</button>
            </form>

            <div className="divide-y divide-ivory-200 text-xs">
              {(manageSet.questions || []).map((q: any, i: number) => (
                <div key={q.id} className="py-3 flex justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-bold text-imperial-950">Q{i + 1}. {q.questionText}</div>
                    <div className="text-[11px] text-imperial-600">A: {q.optionA} | B: {q.optionB} | C: {q.optionC} | D: {q.optionD} — <b className="text-emerald-700">Ans: {q.correctOption}</b></div>
                  </div>
                  <button type="button" onClick={() => deleteQuestion(q.id)} className="text-rose-600 hover:text-rose-800 shrink-0"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
