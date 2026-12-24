import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Award, Trophy, Medal, Building2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AwardsPage() {
  const awards = await prisma.award.findMany({ where: { approved: true }, orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }] });
  return (
    <PublicLayout>
      <PageHero badge="Celebrating Brilliance" title="Awards & Recognition" subtitle="Scholarships, national medals, trophies, and institutional excellence awards honouring achievement across India.">
        <Link href="/hall-of-fame" className="btn-gold">Visit Hall of Fame</Link>
        <Link href="/rankings" className="btn-outline-light">View Merit Rankings</Link>
      </PageHero>
      <section className="py-14 space-y-12">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            { icon: Trophy, title: 'Top 5 National Scholars', desc: 'Trophies, scholarship awards, and national felicitation invitation.' },
            { icon: Medal, title: 'State & District Toppers', desc: 'Gold, Silver, and Bronze medals across every eligible class.' },
            { icon: Award, title: 'Class & School Toppers', desc: 'Distinction medals and verified Certificates of Excellence.' },
            { icon: Building2, title: 'School Excellence Awards', desc: 'Institutional shields and Teacher Appreciation citations.' },
          ].map((item) => (
            <div key={item.title} className="card border-gold-200 bg-gradient-to-b from-white to-gold-50/40">
              <item.icon className="h-7 w-7 text-gold-600 mb-3" />
              <h3 className="font-serif text-xl font-bold text-imperial-950">{item.title}</h3>
              <p className="text-sm text-imperial-600 mt-1">{item.desc}</p>
            </div>
          ))}
        </div>

        <div className="container-page">
          <h2 className="font-serif text-3xl font-bold text-imperial-950 mb-6">Approved Awardees</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {awards.map((a) => (
              <div key={a.id} className="card-hover">
                <div className="flex justify-between mb-3">
                  <span className="badge-gold">{a.medal || a.category.replace('_', ' ')}</span>
                  <span className="text-xs text-imperial-500">{a.academicSession}</span>
                </div>
                <h3 className="font-serif text-2xl font-bold text-imperial-950">{a.studentName}</h3>
                <div className="text-sm font-semibold text-gold-700 mt-0.5">{a.title} • {a.rank}</div>
                <div className="text-xs text-imperial-600 mt-2">{a.schoolName} {a.classLevel !== 'All' ? `• Class ${a.classLevel}` : ''}</div>
                <div className="text-xs text-imperial-500 mt-1">{a.examinationName}</div>
                {a.achievementText && <p className="mt-3 text-xs text-imperial-700 border-t border-ivory-200 pt-2.5">{a.achievementText}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
