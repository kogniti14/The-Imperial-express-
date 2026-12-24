import React from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { GraduationCap, Building2, ArrowRight, CheckCircle2 } from 'lucide-react';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export default async function RegisterHubPage() {
  const settings = await prisma.systemSetting.findMany({
    where: { key: { in: ['allow_individual_registration', 'allow_school_bulk_registration'] } },
  });
  const allowIndividual = settings.find((s) => s.key === 'allow_individual_registration')?.value !== 'false';
  const allowSchool = settings.find((s) => s.key === 'allow_school_bulk_registration')?.value !== 'false';

  return (
    <PublicLayout>
      <PageHero badge="Session 2026–27 Enrolment" title="Registration Portal" subtitle="Choose individual student registration or institutional school bulk onboarding to begin your Olympiad journey." />
      <section className="py-14">
        <div className="container-page grid md:grid-cols-2 gap-8 max-w-5xl">
          <div className="card-hover flex flex-col justify-between p-8 border-gold-300">
            <div>
              <div className="flex items-center justify-between mb-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gold-500 text-imperial-950">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <span className={allowIndividual ? 'badge-emerald' : 'badge-rose'}>{allowIndividual ? 'OPEN' : 'CLOSED'}</span>
              </div>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">Register as a Student</h2>
              <p className="text-sm text-imperial-600 mt-2">Direct 5-step online registration for students in Classes 4 to 9 with parental consent, coupon support, and instant receipt generation.</p>
              <ul className="mt-5 space-y-2 text-xs text-imperial-700">
                {['Unique Registration ID & Student UID', 'Verified Online Payment & QR PDF Receipt', 'Personal Student Dashboard & Practice Tests', 'National Ranking & QR-Verified Certificate'].map((x) => (
                  <li key={x} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {x}</li>
                ))}
              </ul>
            </div>
            <Link href="/register/student" className="btn-gold mt-7 w-full">
              Start Student Registration <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="card-hover flex flex-col justify-between p-8">
            <div>
              <div className="flex items-center justify-between mb-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-imperial-950 text-gold-300">
                  <Building2 className="h-6 w-6" />
                </div>
                <span className={allowSchool ? 'badge-emerald' : 'badge-rose'}>{allowSchool ? 'OPEN' : 'CLOSED'}</span>
              </div>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">Register Your School</h2>
              <p className="text-sm text-imperial-600 mt-2">Partner institutions can onboard once, verify their school code, and enrol entire cohorts via downloadable Excel/CSV templates.</p>
              <ul className="mt-5 space-y-2 text-xs text-imperial-700">
                {['Dedicated School Coordinator Portal', 'Excel/CSV Bulk Student Registration', 'Consolidated Payments & Admit Cards', 'School Rankings & Recognition Trophies'].map((x) => (
                  <li key={x} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {x}</li>
                ))}
              </ul>
            </div>
            <Link href="/register/school" className="btn-primary mt-7 w-full">
              Start School Registration <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
