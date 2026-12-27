'use client';

import React, { useState } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Search, Award, Download, CheckCircle2, AlertCircle } from 'lucide-react';
import { DualBrandHeader } from '@/components/DualBrandHeader';

interface ResultData {
  id: string;
  studentUid?: string;
  studentName: string;
  schoolId?: string | null;
  schoolCode?: string | null;
  schoolLogoStatus?: string | null;
  schoolLogoUrl?: string | null;
  schoolName: string;
  city: string;
  state: string;
  rollNumber: string;
  regNumber: string;
  examinationName: string;
  examCode: string;
  academicSession: string;
  classLevel: string;
  section: string;
  marksObtained: number;
  totalMarks: number;
  percentage: number;
  schoolRank: number | null;
  classRank: number | null;
  districtRank: number | null;
  stateRank: number | null;
  nationalRank: number | null;
  achievementCategory: string | null;
  status: string;
  subjectBreakdown: Array<{ topic: string; obtained: number; total: number }>;
  certificates: Array<{ id: string; verificationCode: string; category: string }>;
}

export default function ResultsPage() {
  const [query, setQuery] = useState('');
  const [classLevel, setClassLevel] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResultData | null>(null);

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (classLevel) params.set('classLevel', classLevel);
      const res = await fetch(`/api/results/lookup?${params}`);
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Result not found.');
      else setResult(data.result);
    } catch {
      setError('Unable to reach result verification server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicLayout>
      <PageHero
        badge="Official Scorecards"
        title="Examination Results"
        subtitle="Enter your Roll Number or Registration Number to securely view your verified scorecard, section analysis, and multi-tier rankings."
      />
      <section className="py-14">
        <div className="container-page max-w-4xl space-y-8">
          <form onSubmit={lookup} className="card border-gold-300 shadow-imperial space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="label">Roll Number or Registration Number</label>
                <input
                  required
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. 26IEMO080001 or IE26-IEMO-C8-S001"
                  className="input"
                />
              </div>
              <div>
                <label className="label">Class (Optional)</label>
                <select className="input" value={classLevel} onChange={(e) => setClassLevel(e.target.value)}>
                  <option value="">All Classes</option>
                  {['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-imperial-500">Enter the Roll Number or Registration Number printed on your Admit Card.</p>
              <button type="submit" disabled={loading} className="btn-gold">
                <Search className="h-4 w-4" /> {loading ? 'Verifying…' : 'View Result'}
              </button>
            </div>
          </form>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-center gap-3 text-sm text-rose-800">
              <AlertCircle className="h-5 w-5 shrink-0" /> {error}
            </div>
          )}

          {result && (
            <div className="card border-2 border-gold-400 p-0 overflow-hidden shadow-imperial-lg">
              <div className="bg-imperial-950 text-ivory-50 p-6 space-y-4">
                <DualBrandHeader
                  schoolId={result.schoolId}
                  schoolName={result.schoolName}
                  schoolCode={result.schoolCode}
                  schoolLogoStatus={result.schoolLogoStatus}
                  schoolLogoUrl={result.schoolLogoUrl}
                  size="md"
                  theme="dark"
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="badge bg-gold-500 text-imperial-950 mb-2">{result.examCode} • Session {result.academicSession}</span>
                  <h2 className="font-serif text-3xl font-bold">{result.studentName}</h2>
                  <div className="text-sm text-imperial-200 mt-1">Class {result.classLevel}-{result.section} • {result.schoolName}</div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-xs uppercase tracking-wider text-gold-300">Overall Score</div>
                  <div className="font-serif text-4xl font-bold text-gold-300">{result.percentage}%</div>
                  <div className="text-xs text-imperial-200">{result.marksObtained} / {result.totalMarks} Marks</div>
                </div>
                </div>
              </div>

              <div className="p-6 space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                  {[
                    { label: 'National Rank', val: result.nationalRank },
                    { label: 'State Rank', val: result.stateRank },
                    { label: 'District Rank', val: result.districtRank },
                    { label: 'Class Rank', val: result.classRank },
                    { label: 'School Rank', val: result.schoolRank },
                  ].map((rk) => (
                    <div key={rk.label} className="rounded-xl bg-ivory-100 border border-ivory-300 p-3">
                      <div className="text-[11px] font-semibold text-imperial-500 uppercase">{rk.label}</div>
                      <div className="font-serif text-2xl font-bold text-imperial-950 mt-0.5">{rk.val ? `#${rk.val}` : '—'}</div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="badge-emerald text-sm py-1 px-3"><CheckCircle2 className="h-4 w-4" /> Status: {result.status}</span>
                  {result.achievementCategory && <span className="badge-gold text-sm py-1 px-3"><Award className="h-4 w-4" /> {result.achievementCategory}</span>}
                  <span className="text-xs text-imperial-500 ml-auto">Roll: <b>{result.rollNumber}</b> • Reg: <b>{result.regNumber}</b></span>
                </div>

                {result.subjectBreakdown.length > 0 && (
                  <div>
                    <h3 className="font-serif text-xl font-bold text-imperial-950 mb-3">Section-wise Performance</h3>
                    <div className="space-y-3">
                      {result.subjectBreakdown.map((sec) => {
                        const pct = Math.min(100, Math.round((sec.obtained / Math.max(sec.total, 1)) * 100));
                        return (
                          <div key={sec.topic}>
                            <div className="flex justify-between text-xs font-semibold mb-1">
                              <span className="text-imperial-900">{sec.topic}</span>
                              <span className="text-imperial-600">{sec.obtained} / {sec.total} ({pct}%)</span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-ivory-200 overflow-hidden">
                              <div className="h-full rounded-full bg-gradient-to-r from-imperial-900 to-gold-500" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="border-t border-ivory-200 pt-4 flex flex-wrap gap-3">
                  <a href={`/api/results/${result.id}/pdf`} className="btn-primary text-xs">
                    <Download className="h-4 w-4" /> Download Dual-Branded Result Card / Mark Sheet PDF
                  </a>
                  {result.certificates.map((c) => (
                    <a key={c.id} href={`/api/certificates/${c.id}/pdf`} className="btn-gold text-xs">
                      <Download className="h-4 w-4" /> Download {c.category} Certificate ({c.verificationCode})
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
