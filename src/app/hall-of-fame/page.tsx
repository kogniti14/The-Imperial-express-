import React from 'react';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Trophy } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function HallOfFamePage() {
  const awards = await prisma.award.findMany({ where: { approved: true }, orderBy: [{ featured: 'desc' }, { academicSession: 'desc' }] });
  return (
    <PublicLayout>
      <PageHero badge="National Honour Roll" title="Hall of Fame" subtitle="Administrator-approved champions, medalists, class toppers, and partner schools of distinction." />
      <section className="py-14">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {awards.map((a) => (
            <div key={a.id} className="rounded-2xl border-2 border-gold-300/80 bg-imperial-950 text-ivory-50 p-6 shadow-imperial">
              <div className="flex items-center justify-between mb-4">
                <span className="inline-flex items-center gap-1 rounded-full bg-gold-500 px-3 py-0.5 text-xs font-bold text-imperial-950">
                  <Trophy className="h-3 w-3" /> {a.medal || 'LAUREATE'}
                </span>
                <span className="text-xs text-gold-300">{a.academicSession}</span>
              </div>
              <div className="flex items-center gap-4 mb-4">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-gold-400 bg-imperial-900 font-serif text-xl font-bold text-gold-300">
                  {a.studentName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h2 className="font-serif text-2xl font-bold text-ivory-50">{a.studentName}</h2>
                  <div className="text-xs font-semibold text-gold-300">{a.rank}</div>
                </div>
              </div>
              <div className="text-sm text-imperial-200">{a.schoolName}</div>
              <div className="text-xs text-imperial-300 mt-1">{a.examinationName} {a.classLevel !== 'All' ? `• Class ${a.classLevel}` : ''}</div>
              {a.achievementText && <p className="mt-3 text-xs text-ivory-200/90 border-t border-imperial-800 pt-3">{a.achievementText}</p>}
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
