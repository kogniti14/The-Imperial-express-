import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatCurrency } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function FeesPage() {
  const [exams, coupons] = await Promise.all([
    prisma.examination.findMany({ where: { status: 'PUBLISHED' }, orderBy: { fee: 'asc' } }),
    prisma.coupon.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' } }),
  ]);

  return (
    <PublicLayout>
      <PageHero badge="Transparent Structure" title="Registration Fees" subtitle="All fees include digital Admit Card, verified scorecard, national ranking evaluation, and downloadable digital certificates." />
      <section className="py-14 space-y-10">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {exams.map((e) => (
            <div key={e.id} className="card-hover flex flex-col justify-between">
              <div>
                <span className="badge-navy mb-3">{e.shortTitle}</span>
                <h2 className="font-serif text-xl font-bold text-imperial-950">{e.title}</h2>
                <div className="mt-4 font-serif text-4xl font-bold text-imperial-950">{formatCurrency(e.fee)}</div>
                <div className="text-xs text-imperial-500 mt-1">Per student • Session {e.academicSession}</div>
              </div>
              <Link href={`/register/student?exam=${e.id}`} className="btn-primary mt-5 w-full text-xs">Proceed to Registration</Link>
            </div>
          ))}
        </div>

        {coupons.length > 0 && (
          <div className="container-page">
            <div className="card border-gold-300 bg-gold-50/50">
              <h3 className="font-serif text-2xl font-bold text-imperial-950 mb-4">Active Scholarship &amp; Waiver Codes</h3>
              <div className="grid sm:grid-cols-3 gap-4">
                {coupons.map((c) => (
                  <div key={c.id} className="rounded-xl border border-gold-300 bg-white p-4">
                    <div className="font-mono text-base font-bold text-imperial-950">{c.code}</div>
                    <div className="text-xs text-gold-700 font-semibold mt-0.5">
                      {c.discountType === 'PERCENT' ? `${c.discountValue}% Off` : `₹${c.discountValue} Off`}
                    </div>
                    <div className="text-xs text-imperial-600 mt-1">{c.description}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
