import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatCurrency, formatDate, safeJsonParse } from '@/lib/utils';
import { Calendar, Clock, Award, FileText, Download } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AssessmentDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const exam = await prisma.examination.findUnique({
    where: { slug },
    include: { resources: { where: { published: true } } },
  });
  if (!exam) return notFound();
  const classes = safeJsonParse<string[]>(exam.eligibleClasses, []);

  return (
    <PublicLayout>
      <PageHero badge={`${exam.shortTitle} • ${exam.subject}`} title={exam.title} subtitle={exam.description}>
        <Link href={`/register/student?exam=${exam.id}`} className="btn-gold">Register as Student</Link>
        <Link href="/register/school" className="btn-outline-light">School Bulk Registration</Link>
      </PageHero>

      <section className="py-14">
        <div className="container-page grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="card">
              <h2 className="font-serif text-2xl font-bold text-imperial-950 mb-3">Examination Pattern</h2>
              <p className="text-sm text-imperial-700 leading-relaxed">{exam.patternSummary || 'Structured multi-section MCQ assessment testing conceptual depth and analytical reasoning.'}</p>
            </div>
            <div className="card">
              <h2 className="font-serif text-2xl font-bold text-imperial-950 mb-3">Candidate Guidelines</h2>
              <p className="text-sm text-imperial-700 leading-relaxed">{exam.guidelinesText || 'Report 30 minutes before examination start time with printed Admit Card.'}</p>
            </div>
            {exam.resources.length > 0 && (
              <div className="card">
                <h2 className="font-serif text-2xl font-bold text-imperial-950 mb-4">Official Downloads</h2>
                <div className="space-y-2.5">
                  {exam.resources.map((r) => (
                    <a key={r.id} href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-xl border border-ivory-300 bg-ivory-100 p-3.5 hover:border-gold-400 transition">
                      <div className="flex items-center gap-3">
                        <FileText className="h-5 w-5 text-gold-700" />
                        <div>
                          <div className="text-sm font-semibold text-imperial-950">{r.title}</div>
                          <div className="text-xs text-imperial-500">{r.category.replace('_', ' ')} • {r.fileSize || 'PDF'}</div>
                        </div>
                      </div>
                      <Download className="h-4 w-4 text-imperial-700" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-5">
            <div className="card border-gold-300 bg-gradient-to-b from-white to-gold-50/40">
              <h3 className="font-serif text-xl font-bold text-imperial-950 mb-4">Key Specifications</h3>
              <dl className="space-y-3 text-sm">
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500 flex items-center gap-1.5"><Calendar className="h-4 w-4 text-gold-600" /> Exam Date</dt><dd className="font-bold text-imperial-950">{formatDate(exam.examDate)}</dd></div>
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500 flex items-center gap-1.5"><Clock className="h-4 w-4 text-gold-600" /> Time Slot</dt><dd className="font-semibold text-imperial-900">{exam.examTimeSlot}</dd></div>
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500">Reg. Deadline</dt><dd className="font-semibold text-imperial-900">{formatDate(exam.registrationCloseAt)}</dd></div>
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500">Eligible Classes</dt><dd className="font-semibold text-imperial-900">{classes.join(', ')}</dd></div>
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500">Total Marks</dt><dd className="font-semibold text-imperial-900">{exam.totalMarks} ({exam.totalQuestions} Qs)</dd></div>
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500">Negative Marking</dt><dd className="font-semibold text-imperial-900">{exam.negativeMarking > 0 ? `-${exam.negativeMarking}` : 'None'}</dd></div>
                <div className="flex items-center justify-between border-b border-ivory-200 pb-2"><dt className="text-imperial-500">Mode</dt><dd className="badge-emerald">{exam.examMode}</dd></div>
                <div className="flex items-center justify-between pt-1"><dt className="text-imperial-700 font-semibold flex items-center gap-1.5"><Award className="h-4 w-4 text-gold-600" /> Exam Fee</dt><dd className="font-serif text-2xl font-bold text-imperial-950">{formatCurrency(exam.fee)}</dd></div>
              </dl>
              <Link href={`/register/student?exam=${exam.id}`} className="btn-gold w-full mt-5">
                Register for {exam.shortTitle}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
