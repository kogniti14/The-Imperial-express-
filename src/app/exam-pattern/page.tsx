import React from 'react';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';

export const dynamic = 'force-dynamic';

export default async function ExamPatternPage() {
  const exams = await prisma.examination.findMany({ where: { status: 'PUBLISHED' }, orderBy: { examDate: 'asc' } });
  return (
    <PublicLayout>
      <PageHero badge="Blueprint & Marking" title="Examination Pattern" subtitle="Detailed section structure, question counts, duration, and negative marking norms for each assessment." />
      <section className="py-14">
        <div className="container-page space-y-5">
          {exams.map((e) => (
            <div key={e.id} className="card flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-1.5 max-w-2xl">
                <span className="badge-gold">{e.shortTitle} • {e.subject}</span>
                <h2 className="font-serif text-2xl font-bold text-imperial-950">{e.title}</h2>
                <p className="text-sm text-imperial-600">{e.patternSummary}</p>
              </div>
              <div className="grid grid-cols-3 gap-3 shrink-0 text-center">
                <div className="rounded-xl bg-ivory-100 px-4 py-3"><div className="text-xs text-imperial-500">Questions</div><div className="font-bold text-lg text-imperial-950">{e.totalQuestions}</div></div>
                <div className="rounded-xl bg-ivory-100 px-4 py-3"><div className="text-xs text-imperial-500">Marks</div><div className="font-bold text-lg text-imperial-950">{e.totalMarks}</div></div>
                <div className="rounded-xl bg-ivory-100 px-4 py-3"><div className="text-xs text-imperial-500">Negative</div><div className="font-bold text-lg text-imperial-950">{e.negativeMarking > 0 ? `-${e.negativeMarking}` : '0'}</div></div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
