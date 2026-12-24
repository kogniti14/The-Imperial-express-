import React from 'react';
import Link from 'next/link';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatDate } from '@/lib/utils';
import { ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function NewsPage() {
  const items = await prisma.announcement.findMany({
    where: { published: true },
    orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
  });
  return (
    <PublicLayout>
      <PageHero badge="Official Circulars" title="News & Announcements" subtitle="Latest examination notifications, schedule updates, result declarations, and institutional awards." />
      <section className="py-14">
        <div className="container-page max-w-4xl space-y-5">
          {items.map((a) => (
            <Link key={a.id} href={`/news/${a.slug}`} className="card-hover block">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className={a.important ? 'badge-gold' : 'badge-navy'}>{a.category}</span>
                {a.pinned && <span className="badge-emerald">PINNED</span>}
                <span className="text-xs text-imperial-500 ml-auto">{formatDate(a.publishedAt)}</span>
              </div>
              <h2 className="font-serif text-2xl font-bold text-imperial-950">{a.title}</h2>
              <p className="text-sm text-imperial-600 mt-1.5">{a.summary}</p>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-gold-700 mt-3">Read Official Notice <ArrowRight className="h-3.5 w-3.5" /></span>
            </Link>
          ))}
        </div>
      </section>
    </PublicLayout>
  );
}
