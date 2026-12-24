import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatCurrency, formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function SchedulePage() {
  const exams = await prisma.examination.findMany({ where: { status: 'PUBLISHED' }, orderBy: { examDate: 'asc' } });
  return (
    <PublicLayout>
      <PageHero badge="Academic Calendar" title="Examination Schedule" subtitle="Official Session 2026–27 examination dates, reporting slots, and registration closing deadlines." />
      <section className="py-14">
        <div className="container-page">
          <div className="overflow-x-auto rounded-2xl border border-ivory-300 bg-white shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-50 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-4">Code</th>
                  <th className="px-5 py-4">Assessment</th>
                  <th className="px-5 py-4">Reg. Opens</th>
                  <th className="px-5 py-4">Reg. Closes</th>
                  <th className="px-5 py-4">Exam Date</th>
                  <th className="px-5 py-4">Time Slot</th>
                  <th className="px-5 py-4">Fee</th>
                  <th className="px-5 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200">
                {exams.map((e) => (
                  <tr key={e.id} className="hover:bg-gold-50/40">
                    <td className="px-5 py-4 font-bold text-imperial-950">{e.shortTitle}</td>
                    <td className="px-5 py-4 font-semibold text-imperial-900">{e.title}</td>
                    <td className="px-5 py-4 text-imperial-600">{formatDate(e.registrationOpenAt)}</td>
                    <td className="px-5 py-4 text-rose-700 font-medium">{formatDate(e.registrationCloseAt)}</td>
                    <td className="px-5 py-4 font-bold text-imperial-950">{formatDate(e.examDate)}</td>
                    <td className="px-5 py-4 text-imperial-600">{e.examTimeSlot}</td>
                    <td className="px-5 py-4 font-semibold text-imperial-950">{formatCurrency(e.fee)}</td>
                    <td className="px-5 py-4 text-right">
                      <Link href={`/register/student?exam=${e.id}`} className="btn-primary py-1.5 px-3.5 text-xs">Register</Link>
                    </td>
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
