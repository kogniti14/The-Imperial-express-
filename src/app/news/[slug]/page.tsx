import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatDate } from '@/lib/utils';
import { AdSenseSlot } from '@/components/AdSenseSlot';

export const dynamic = 'force-dynamic';

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = await prisma.announcement.findUnique({ where: { slug } });
  if (!item || !item.published) return notFound();
  return (
    <PublicLayout>
      <PageHero badge={`${item.category} • ${formatDate(item.publishedAt)}`} title={item.title} subtitle={item.summary} />
      <section className="py-14">
        <div className="container-page max-w-5xl grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-8 sm:p-10 space-y-5">
            <p className="text-base leading-relaxed text-imperial-800 whitespace-pre-line">{item.content}</p>
            <AdSenseSlot placement="ARTICLE" className="my-2" />
            <div className="pt-4 border-t border-ivory-200">
              <Link href="/news" className="btn-outline text-xs">← Back to All Announcements</Link>
            </div>
          </div>
          <aside className="space-y-4">
            <AdSenseSlot placement="SIDEBAR" className="my-0" />
            <div className="card p-5 space-y-2 text-xs">
              <div className="font-bold text-imperial-950 uppercase tracking-wider text-[10px]">Quick Actions</div>
              <Link href="/register/student" className="btn-gold w-full py-2 text-xs">Student Registration</Link>
              <Link href="/schedule" className="btn-outline w-full py-2 text-xs">Exam Schedule</Link>
            </div>
          </aside>
        </div>
      </section>
    </PublicLayout>
  );
}
