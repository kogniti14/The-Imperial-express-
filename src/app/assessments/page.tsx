import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatCurrency, formatDate, safeJsonParse } from '@/lib/utils';
import { ArrowRight } from 'lucide-react';
import { AdSenseSlot } from '@/components/AdSenseSlot';

export const dynamic = 'force-dynamic';

export default async function AssessmentsPage() {
  const exams = await prisma.examination.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ featured: 'desc' }, { examDate: 'asc' }],
  });

  return (
    <PublicLayout>
      <PageHero
        badge="Session 2026–27"
        title="Our Assessments"
        subtitle="Six flagship national Olympiads crafted to evaluate conceptual mastery, reasoning agility, and academic excellence for Classes 4 through 9."
      />
      <AdSenseSlot placement="LISTING" />
      <section className="py-14">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {exams.map((exam) => {
            const classes = safeJsonParse<string[]>(exam.eligibleClasses, []);
            return (
              <div key={exam.id} className="card-hover flex flex-col justify-between overflow-hidden relative">
                <div className="absolute top-0 inset-x-0 h-1.5" style={{ backgroundColor: exam.colorAccent || '#C59B38' }} />
                <div>
                  <div className="flex items-center justify-between mb-3 pt-1">
                    <span className="rounded-lg bg-imperial-950 px-3 py-1 text-xs font-bold tracking-widest text-gold-300">
                      {exam.shortTitle}
                    </span>
                    <span className="badge-emerald">{exam.examMode}</span>
                  </div>
                  <h2 className="font-serif text-2xl font-bold text-imperial-950">{exam.title}</h2>
                  <p className="mt-2 text-sm text-imperial-600 leading-relaxed">{exam.description}</p>
                  <div className="mt-4 rounded-xl bg-ivory-100 p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between"><span className="text-imperial-500">Subject:</span><span className="font-semibold text-imperial-900">{exam.subject}</span></div>
                    <div className="flex justify-between"><span className="text-imperial-500">Classes:</span><span className="font-semibold text-imperial-900">Classes {classes.join(', ')}</span></div>
                    <div className="flex justify-between"><span className="text-imperial-500">Exam Date:</span><span className="font-semibold text-imperial-900">{formatDate(exam.examDate)}</span></div>
                    <div className="flex justify-between"><span className="text-imperial-500">Duration &amp; Marks:</span><span className="font-semibold text-imperial-900">{exam.durationMinutes} min • {exam.totalMarks} marks</span></div>
                    <div className="flex justify-between"><span className="text-imperial-500">Fee:</span><span className="font-bold text-imperial-950">{formatCurrency(exam.fee)}</span></div>
                  </div>
                </div>
                <div className="mt-5 flex gap-2">
                  <Link href={`/register/student?exam=${exam.id}`} className="btn-gold py-2 text-xs flex-1">
                    Register Now
                  </Link>
                  <Link href={`/assessments/${exam.slug}`} className="btn-outline py-2 text-xs">
                    Details <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </PublicLayout>
  );
}
