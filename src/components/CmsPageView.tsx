import React from 'react';
import prisma from '@/lib/prisma';
import { PublicLayout } from './PublicLayout';
import { PageHero } from './PageHero';

export async function CmsPageView({ slug, fallbackTitle }: { slug: string; fallbackTitle: string }) {
  const page = await prisma.cmsPage.findUnique({ where: { slug } });
  const title = page?.title || fallbackTitle;
  const paragraphs = (page?.content || 'Content is managed through the Administration Panel.').split('\n\n');

  return (
    <PublicLayout>
      <PageHero
        badge={page?.heroBadge || 'Official Publication'}
        title={title}
        subtitle={page?.subtitle || undefined}
      />
      <section className="py-14">
        <div className="container-page max-w-4xl">
          <div className="card p-8 sm:p-10 space-y-5">
            {paragraphs.map((p, idx) => (
              <p key={idx} className="text-imperial-700 leading-relaxed whitespace-pre-line text-sm sm:text-base">
                {p}
              </p>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
