import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Download, FileText, PlayCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PracticePapersPage() {
  const resources = await prisma.resource.findMany({
    where: { published: true, category: { in: ['PRACTICE_SET', 'PREPARATION'] } },
    orderBy: { createdAt: 'desc' },
  });
  return (
    <PublicLayout>
      <PageHero badge="Exam Readiness" title="Practice Papers & Timed Mock Tests" subtitle="Download targeted practice sets or log in to the Student Dashboard for live timed MCQ practice tests." />
      <section className="py-14 space-y-8">
        <div className="container-page">
          <div className="rounded-2xl bg-imperial-950 text-ivory-50 p-7 flex flex-col sm:flex-row items-center justify-between gap-5">
            <div>
              <h2 className="font-serif text-2xl font-bold text-gold-300">Interactive Online Practice Engine</h2>
              <p className="text-sm text-imperial-200 mt-1">Timed questions, randomised option order, mark-for-review palette &amp; instant score analysis.</p>
            </div>
            <Link href="/login/student" className="btn-gold shrink-0"><PlayCircle className="h-4 w-4" /> Launch from Dashboard</Link>
          </div>
        </div>
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {resources.map((r) => (
            <div key={r.id} className="card-hover flex flex-col justify-between">
              <div>
                <div className="flex justify-between mb-3"><span className="badge-navy">{r.subject}</span>{r.classLevel && <span className="badge-gold">Class {r.classLevel}</span>}</div>
                <FileText className="h-6 w-6 text-gold-600 mb-2" />
                <h3 className="font-semibold text-base text-imperial-950">{r.title}</h3>
                <p className="text-xs text-imperial-600 mt-1">{r.description}</p>
              </div>
              <a href={r.fileUrl} target="_blank" rel="noopener noreferrer" className="btn-outline mt-5 text-xs"><Download className="h-4 w-4" /> Download Practice PDF</a>
            </div>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
