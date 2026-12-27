'use client';

import React, { useEffect, useState } from 'react';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Trophy } from 'lucide-react';

interface MeritRow {
  id: string;
  studentName: string;
  schoolId?: string | null;
  schoolCode?: string | null;
  schoolLogoStatus?: string | null;
  schoolLogoUrl?: string | null;
  schoolName: string;
  city: string;
  state: string;
  classLevel: string;
  examCode: string;
  percentage: number;
  marksObtained: number;
  totalMarks: number;
  schoolRank: number | null;
  classRank: number | null;
  districtRank: number | null;
  stateRank: number | null;
  nationalRank: number | null;
  achievementCategory: string | null;
}

export default function RankingsPage() {
  const [rows, setRows] = useState<MeritRow[]>([]);
  const [classLevel, setClassLevel] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (classLevel) params.set('classLevel', classLevel);
    fetch(`/api/rankings?${params}`)
      .then((r) => r.json())
      .then((d) => setRows(d.meritList || []))
      .finally(() => setLoading(false));
  }, [classLevel]);

  return (
    <PublicLayout>
      <PageHero badge="National Merit Lists" title="Rankings & Leaderboard" subtitle="Multi-tier published standings across National, State, District, Class, and School divisions." />
      <section className="py-14">
        <div className="container-page space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-imperial-900">
              <Trophy className="h-5 w-5 text-gold-600" /> Showing {rows.length} published merit records
            </div>
            <select className="input w-48" value={classLevel} onChange={(e) => setClassLevel(e.target.value)}>
              <option value="">All Classes (4–9)</option>
              {['4', '5', '6', '7', '8', '9'].map((c) => <option key={c} value={c}>Class {c}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-ivory-300 bg-white shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3.5">Nat. Rank</th>
                  <th className="px-4 py-3.5">Scholar</th>
                  <th className="px-4 py-3.5">School</th>
                  <th className="px-4 py-3.5">Class</th>
                  <th className="px-4 py-3.5">Examination</th>
                  <th className="px-4 py-3.5">Score</th>
                  <th className="px-4 py-3.5">State / Dist.</th>
                  <th className="px-4 py-3.5">Honour</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {loading ? (
                  <tr><td colSpan={8} className="px-5 py-8 text-center text-imperial-500">Loading merit list…</td></tr>
                ) : rows.length === 0 ? (
                  <tr><td colSpan={8} className="px-5 py-8 text-center text-imperial-500">No published rankings found for this filter.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id} className="hover:bg-gold-50/40">
                      <td className="px-4 py-3.5 font-serif text-lg font-bold text-imperial-950">#{r.nationalRank ?? '—'}</td>
                      <td className="px-4 py-3.5 font-semibold text-imperial-950">{r.studentName}</td>
                      <td className="px-4 py-3.5 text-imperial-600 text-xs">
                        <div className="flex items-center gap-2.5">
                          {r.schoolLogoUrl && r.schoolLogoStatus === 'APPROVED' ? (
                            <img
                              src={r.schoolLogoUrl}
                              alt={r.schoolName}
                              className="h-8 w-8 rounded-lg border border-gold-300 bg-white p-0.5 object-contain shrink-0"
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-lg border border-dashed border-amber-300 bg-amber-50 flex items-center justify-center text-[7px] font-bold text-amber-700 shrink-0 text-center leading-tight">
                              LOGO PND
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-imperial-900">{r.schoolName}</div>
                            <div className="text-imperial-400">{r.city}, {r.state}{r.schoolCode ? ` · ${r.schoolCode}` : ''}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-medium">Class {r.classLevel}</td>
                      <td className="px-4 py-3.5"><span className="badge-navy">{r.examCode}</span></td>
                      <td className="px-4 py-3.5 font-bold text-imperial-950">{r.percentage}% <span className="text-xs text-imperial-500 font-normal">({r.marksObtained}/{r.totalMarks})</span></td>
                      <td className="px-4 py-3.5 text-xs text-imperial-700">State #{r.stateRank ?? '—'} • Dist #{r.districtRank ?? '—'}</td>
                      <td className="px-4 py-3.5"><span className="badge-gold">{r.achievementCategory || 'Merit'}</span></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
