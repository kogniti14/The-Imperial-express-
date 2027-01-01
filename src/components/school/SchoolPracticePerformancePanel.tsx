'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react';

function fmtDur(sec: number | null) {
  if (!sec) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function statusBadge(st: string) {
  if (st === 'COMPLETED') return <span className="badge-emerald text-[10px]">Completed</span>;
  if (st === 'IN_PROGRESS') return <span className="badge-amber text-[10px]">In Progress</span>;
  if (st === 'LOCKED') return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold"><Lock className="h-2.5 w-2.5" /> Locked</span>;
  if (st === 'TECHNICAL_ERROR') return <span className="badge-rose text-[10px]">Technical Error</span>;
  return <span className="px-2 py-0.5 rounded-full bg-ivory-200 text-imperial-700 text-[10px] font-bold">Not Started</span>;
}

export function SchoolPracticePerformancePanel() {
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'students' | 'completed' | 'incomplete'>('students');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('');
  const [q, setQ] = useState('');
  const [minScore, setMinScore] = useState('');
  const [maxScore, setMaxScore] = useState('');
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<any>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const sp = new URLSearchParams({ status: statusFilter });
      if (classFilter) sp.set('classLevel', classFilter);
      if (q.trim()) sp.set('q', q.trim());
      if (minScore) sp.set('minScore', minScore);
      if (maxScore) sp.set('maxScore', maxScore);
      const r = await fetch(`/api/school/practice-performance?${sp.toString()}`, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) setErr(d.error || 'Could not load student practice performance.');
      else setData(d);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, classFilter, q, minScore, maxScore]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000); // Automatic live refresh fallback every 30s
    return () => clearInterval(timer);
  }, [load]);

  async function openStudent(studentId: string) {
    setInspectLoading(true);
    setInspectData(null);
    try {
      const r = await fetch(`/api/school/practice-performance?studentId=${encodeURIComponent(studentId)}`, { cache: 'no-store' });
      const d = await r.json();
      if (r.ok) setInspectData(d);
      else setErr(d.error || 'Unable to load student performance details.');
    } finally {
      setInspectLoading(false);
    }
  }

  function exportFile(fmt: 'xlsx' | 'pdf') {
    const sp = new URLSearchParams({ export: fmt, status: statusFilter });
    if (classFilter) sp.set('classLevel', classFilter);
    if (q.trim()) sp.set('q', q.trim());
    if (minScore) sp.set('minScore', minScore);
    if (maxScore) sp.set('maxScore', maxScore);
    window.open(`/api/school/practice-performance?${sp.toString()}`, '_blank');
  }

  const s = data?.summary || {};
  const students = data?.students || [];
  const recent = data?.recentAttempts || [];

  const kpiCards = [
    { label: 'Eligible Students', val: s.totalEligible ?? 0, filter: 'ELIGIBLE', cls: 'text-imperial-950' },
    { label: 'Started Practice', val: s.studentsStarted ?? 0, filter: 'STARTED', cls: 'text-emerald-700' },
    { label: 'Not Started', val: s.studentsNotStarted ?? 0, filter: 'NOT_STARTED', cls: 'text-slate-600' },
    { label: 'PYQs Assigned', val: s.totalPyqsAssigned ?? 0, filter: 'ALL', cls: 'text-imperial-950' },
    { label: 'PYQs Completed', val: s.pyqsCompleted ?? 0, filter: 'COMPLETED', cls: 'text-emerald-700' },
    { label: 'PYQs In Progress', val: s.pyqsInProgress ?? 0, filter: 'IN_PROGRESS', cls: 'text-amber-700' },
    { label: 'PYQs Not Started', val: s.pyqsNotStarted ?? 0, filter: 'NOT_STARTED', cls: 'text-slate-600' },
    { label: 'Sets Assigned', val: s.totalSetsAssigned ?? 0, filter: 'ALL', cls: 'text-imperial-950' },
    { label: 'Sets Completed', val: s.setsCompleted ?? 0, filter: 'COMPLETED', cls: 'text-emerald-700' },
    { label: 'Sets In Progress', val: s.setsInProgress ?? 0, filter: 'IN_PROGRESS', cls: 'text-amber-700' },
    { label: 'Sets Not Started', val: s.setsNotStarted ?? 0, filter: 'NOT_STARTED', cls: 'text-slate-600' },
    { label: 'Completed Attempts', val: s.completedAttempts ?? 0, filter: 'COMPLETED', cls: 'text-gold-700' },
    { label: 'Avg Score', val: `${s.avgScorePct ?? 0}%`, filter: 'ALL', cls: 'text-emerald-800' },
    { label: 'Highest Score', val: `${s.highestPct ?? 0}%`, filter: 'ALL', cls: 'text-emerald-700' },
    { label: 'Lowest Score', val: `${s.lowestPct ?? 0}%`, filter: 'ALL', cls: 'text-rose-700' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-bold text-imperial-950 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-gold-600" /> Student PYQ &amp; Practice Performance
          </h2>
          <p className="text-xs text-imperial-600">
            Read-only live monitoring of your school&apos;s students (auto-refreshes every 30s). Scores &amp; sequential locks cannot be modified by schools.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => exportFile('xlsx')} className="btn-outline text-xs py-1.5 px-3">
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
          </button>
          <button type="button" onClick={() => exportFile('pdf')} className="btn-outline text-xs py-1.5 px-3">
            <Download className="h-3.5 w-3.5" /> Export PDF
          </button>
          <button type="button" onClick={load} className="btn-primary text-xs py-1.5 px-3">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* 15 Clickable KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-center">
        {kpiCards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => { setSubTab('students'); setStatusFilter(c.filter); }}
            className={`card p-3 cursor-pointer hover:border-gold-400 hover:shadow-md transition ${statusFilter === c.filter && c.filter !== 'ALL' ? 'ring-2 ring-gold-500 border-gold-500 bg-gold-50/40' : ''}`}
          >
            <div className="text-[10px] font-bold uppercase text-imperial-500">{c.label}</div>
            <div className={`text-xl font-bold mt-0.5 tabular-nums ${c.cls}`}>{c.val}</div>
          </button>
        ))}
      </div>

      {err && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {err}</div>}

      {/* Subsections */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ivory-200 pb-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setSubTab('students')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${subTab === 'students' ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300'}`}>Student-Wise Progress ({students.length})</button>
          <button type="button" onClick={() => setSubTab('completed')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${subTab === 'completed' ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300'}`}>Completed Attempts</button>
          <button type="button" onClick={() => setSubTab('incomplete')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${subTab === 'incomplete' ? 'bg-imperial-950 text-gold-300' : 'bg-white border border-ivory-300'}`}>Incomplete (In Progress)</button>
        </div>
        {data?.refreshedAt && (
          <span className="text-[10px] text-imperial-400">Updated {new Date(data.refreshedAt).toLocaleTimeString('en-IN')}</span>
        )}
      </div>

      {/* Filters */}
      {subTab === 'students' && (
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-imperial-400 absolute left-3 top-2.5" />
            <input className="input pl-8 py-1.5 text-xs" placeholder="Search Student Name, Student ID, Exam…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input py-1.5 text-xs w-32" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">All Classes</option>
            {['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}
          </select>
          <select className="input py-1.5 text-xs w-36" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            <option value="ELIGIBLE">Eligible Only</option>
            <option value="STARTED">Started Practice</option>
            <option value="COMPLETED">All Completed</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="NOT_STARTED">Not Started</option>
          </select>
          <input type="number" min={0} max={100} className="input py-1.5 text-xs w-24" placeholder="Min %" value={minScore} onChange={(e) => setMinScore(e.target.value)} />
          <input type="number" min={0} max={100} className="input py-1.5 text-xs w-24" placeholder="Max %" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />
        </div>
      )}

      {/* STUDENT-WISE TABLE */}
      {subTab === 'students' && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-ivory-50 uppercase">
              <tr>
                <th className="p-3">Student / ID</th>
                <th className="p-3">Class &amp; Exam</th>
                <th className="p-3 text-center">PYQs (C/I/P)</th>
                <th className="p-3 text-center">Sets (C/I/P)</th>
                <th className="p-3 text-center">Avg Score</th>
                <th className="p-3 text-center">Progress</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200">
              {!loading && students.length === 0 && (
                <tr><td colSpan={8} className="p-8 text-center text-imperial-500">No students match the selected filter.</td></tr>
              )}
              {students.map((st: any) => (
                <tr key={st.id} className="hover:bg-ivory-100/50">
                  <td className="p-3">
                    <div className="font-semibold text-imperial-950">{st.fullName}</div>
                    <div className="font-mono text-[10px] text-gold-700">{st.studentUid}</div>
                  </td>
                  <td className="p-3 text-[11px]">
                    <div>Class {st.currentClass}</div>
                    <div className="text-imperial-500 truncate max-w-[180px]">{st.examNames}</div>
                  </td>
                  <td className="p-3 text-center font-mono text-[11px]">
                    <span className="text-emerald-700 font-bold">{st.pyqsCompleted}</span> /{' '}
                    <span className="text-amber-700">{st.pyqsIncomplete}</span> /{' '}
                    <span className="text-slate-500">{st.pyqsPending}</span>
                  </td>
                  <td className="p-3 text-center font-mono text-[11px]">
                    <span className="text-emerald-700 font-bold">{st.setsCompleted}</span> /{' '}
                    <span className="text-amber-700">{st.setsIncomplete}</span> /{' '}
                    <span className="text-slate-500">{st.setsPending}</span>
                  </td>
                  <td className="p-3 text-center font-bold">
                    {st.avgScorePct !== null ? <span className="text-emerald-800">{st.avgScorePct}%</span> : '—'}
                  </td>
                  <td className="p-3 text-center">
                    <div className="w-20 mx-auto bg-ivory-200 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-emerald-600 h-full" style={{ width: `${st.overallProgressPct}%` }} />
                    </div>
                    <div className="text-[10px] text-imperial-500 mt-0.5">{st.overallProgressPct}%</div>
                  </td>
                  <td className="p-3 whitespace-nowrap">{statusBadge(st.practiceStatus)}</td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => openStudent(st.id)} className="btn-primary py-1.5 px-3 text-[11px]">
                      <Eye className="h-3.5 w-3.5" /> View Performance
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* COMPLETED / INCOMPLETE ATTEMPTS */}
      {(subTab === 'completed' || subTab === 'incomplete') && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-xs text-left">
            <thead className="bg-imperial-950 text-ivory-50 uppercase">
              <tr>
                <th className="p-3">Student</th>
                <th className="p-3">PYQ / Practice Set</th>
                <th className="p-3">Status</th>
                <th className="p-3">Score</th>
                <th className="p-3">Last Activity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200">
              {recent
                .filter((a: any) => (subTab === 'completed' ? a.status === 'COMPLETED' : a.status === 'IN_PROGRESS'))
                .map((a: any) => (
                  <tr key={a.id}>
                    <td className="p-3 font-semibold">{a.studentName}<div className="font-mono text-[10px] text-gold-700">{a.studentUid}</div></td>
                    <td className="p-3"><b>{a.setTitle}</b><div className="text-[10px] text-imperial-500">{a.setType} &bull; {a.subject}</div></td>
                    <td className="p-3">{statusBadge(a.status)}</td>
                    <td className="p-3 font-bold">
                      {a.status === 'COMPLETED' ? <span className="text-emerald-700"><Trophy className="h-3.5 w-3.5 inline mr-1" />{a.marksObtained}/{a.totalMarks} ({a.percentage}%)</span> : 'In Progress'}
                    </td>
                    <td className="p-3 text-[11px]">{new Date(a.submittedAt || a.lastSavedAt).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}

      {/* INDIVIDUAL STUDENT PERFORMANCE MODAL (READ-ONLY) */}
      {(inspectLoading || inspectData) && (
        <div className="fixed inset-0 z-50 bg-imperial-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-ivory-200 pb-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-imperial-950">Student Practice Performance Report (Read-Only)</h3>
                {inspectData?.student && (
                  <p className="text-xs text-imperial-600 mt-0.5">
                    <b>{inspectData.student.fullName}</b> ({inspectData.student.studentUid}) &bull; Class {inspectData.student.currentClass} &bull; {inspectData.student.schoolName} ({inspectData.student.schoolCode})
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setInspectData(null)} className="p-1.5 rounded-lg hover:bg-ivory-200"><X className="h-5 w-5" /></button>
            </div>

            {inspectLoading ? (
              <div className="p-8 text-center text-xs text-imperial-500">Loading student performance…</div>
            ) : inspectData && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center text-xs">
                  <div className="card p-3"><div className="text-[10px] text-imperial-500 uppercase">Assigned</div><div className="font-bold text-lg">{inspectData.overall.totalAssigned}</div></div>
                  <div className="card p-3"><div className="text-[10px] text-emerald-700 uppercase">Completed</div><div className="font-bold text-lg text-emerald-700">{inspectData.overall.totalCompleted}</div></div>
                  <div className="card p-3"><div className="text-[10px] text-amber-700 uppercase">In Progress</div><div className="font-bold text-lg text-amber-700">{inspectData.overall.totalInProgress}</div></div>
                  <div className="card p-3"><div className="text-[10px] text-imperial-500 uppercase">Avg Score</div><div className="font-bold text-lg text-emerald-800">{inspectData.overall.avgPercentage}%</div></div>
                  <div className="card p-3"><div className="text-[10px] text-gold-700 uppercase">Completion</div><div className="font-bold text-lg text-gold-700">{inspectData.overall.completionPercentage}%</div></div>
                </div>

                {(['PRACTICE SETS', 'PYQs'] as const).map((sec) => {
                  const list = sec === 'PYQs' ? inspectData.pyqs : inspectData.practiceSets;
                  return (
                    <div key={sec} className="space-y-2">
                      <h4 className="font-serif text-base font-bold text-imperial-950">{sec} ({list.length})</h4>
                      <div className="card overflow-x-auto p-0">
                        <table className="w-full text-[11px] text-left">
                          <thead className="bg-ivory-100 uppercase text-imperial-600">
                            <tr>
                              <th className="p-2.5">Set</th>
                              <th className="p-2.5">Status</th>
                              <th className="p-2.5">Attempted</th>
                              <th className="p-2.5">Score / %</th>
                              <th className="p-2.5">C / W / U</th>
                              <th className="p-2.5">Time</th>
                              <th className="p-2.5">Submitted</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-ivory-200">
                            {list.length === 0 && <tr><td colSpan={7} className="p-4 text-center text-imperial-500">None assigned.</td></tr>}
                            {list.map((x: any) => (
                              <tr key={x.setId}>
                                <td className="p-2.5 font-semibold">#{x.sequenceNumber} {x.title} <span className="text-imperial-400">({x.subject})</span></td>
                                <td className="p-2.5">{statusBadge(x.displayStatus)}</td>
                                <td className="p-2.5">{x.attemptedQuestions}/{x.totalQuestions}</td>
                                <td className="p-2.5 font-bold">{x.marksObtained !== null ? `${x.marksObtained}/${x.totalMarks} (${x.percentage}%)` : '—'}</td>
                                <td className="p-2.5">{x.correctCount !== null ? `${x.correctCount}/${x.incorrectCount}/${x.unansweredCount}` : '—'}</td>
                                <td className="p-2.5"><Clock className="h-3 w-3 inline mr-0.5" />{fmtDur(x.timeTakenSeconds)}</td>
                                <td className="p-2.5">{x.submittedAt ? new Date(x.submittedAt).toLocaleString('en-IN') : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
