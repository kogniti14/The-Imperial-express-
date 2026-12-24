import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatDate, safeJsonParse } from '@/lib/utils';
import { CheckCircle2, Layers, ShieldCheck, Globe } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function ExamInfoPage() {
  const exams = await prisma.examination.findMany({ where: { status: 'PUBLISHED' }, orderBy: { examDate: 'asc' } });
  return (
    <PublicLayout>
      <PageHero badge="Official Framework" title="Examination Information" subtitle="Everything students, parents, and partner schools need to know about eligibility, assessment modes, and evaluation." />
      <section className="py-14 space-y-10">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { icon: Layers, title: 'Classes 4 to 9', desc: 'Tailored difficulty bands aligned with national curricula.' },
            { icon: Globe, title: 'Offline & Online', desc: 'Hybrid examination delivery with automated proctoring norms.' },
            { icon: ShieldCheck, title: 'Fair Evaluation', desc: 'Standardised grading with audited tie-breaking rankings.' },
            { icon: CheckCircle2, title: 'Verified Honours', desc: 'QR-backed certificates, scorecards, and national awards.' },
          ].map((c) => (
            <div key={c.title} className="card">
              <c.icon className="h-7 w-7 text-gold-600 mb-3" />
              <h3 className="font-serif text-xl font-bold text-imperial-950">{c.title}</h3>
              <p className="text-sm text-imperial-600 mt-1">{c.desc}</p>
            </div>
          ))}
        </div>
        <div className="container-page">
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Examination</th>
                  <th className="px-5 py-3.5">Subject</th>
                  <th className="px-5 py-3.5">Classes</th>
                  <th className="px-5 py-3.5">Mode</th>
                  <th className="px-5 py-3.5">Exam Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {exams.map((e) => (
                  <tr key={e.id} className="hover:bg-ivory-100">
                    <td className="px-5 py-3.5 font-bold text-imperial-950">{e.shortTitle}</td>
                    <td className="px-5 py-3.5"><Link href={`/assessments/${e.slug}`} className="font-semibold text-imperial-900 hover:text-gold-700">{e.title}</Link></td>
                    <td className="px-5 py-3.5 text-imperial-600">{e.subject}</td>
                    <td className="px-5 py-3.5 text-imperial-600">{safeJsonParse<string[]>(e.eligibleClasses, []).join(', ')}</td>
                    <td className="px-5 py-3.5"><span className="badge-navy">{e.examMode}</span></td>
                    <td className="px-5 py-3.5 font-semibold text-imperial-900">{formatDate(e.examDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
