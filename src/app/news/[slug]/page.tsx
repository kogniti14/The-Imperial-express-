import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function NewsDetailPage({ params }: { params: { slug: string } }) {
  const item = await prisma.announcement.findUnique({ where: { slug: params.slug } });
  if (!item) return notFound();
  return (
    <PublicLayout>
      <PageHero badge={`${item.category} • ${formatDate(item.publishedAt)}`} title={item.title} subtitle={item.summary} />
      <section className="py-14">
        <div className="container-page max-w-3xl">
          <div className="card p-8 sm:p-10 space-y-5">
            <p className="text-base leading-relaxed text-imperial-800 whitespace-pre-line">{item.content}</p>
            <div className="pt-4 border-t border-ivory-200">
              <Link href="/news" className="btn-outline text-xs">← Back to All Announcements</Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
