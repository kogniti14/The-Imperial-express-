import React from 'react';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { FaqAccordion } from '@/components/FaqAccordion';

export const dynamic = 'force-dynamic';

export default async function FaqPage() {
  const faqs = await prisma.faq.findMany({ where: { published: true }, orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] });
  return (
    <PublicLayout>
      <PageHero badge="Help & Guidance" title="Frequently Asked Questions" subtitle="Clear answers about eligibility, student & school registration, payments, admit cards, results, and certificates." />
      <section className="py-14">
        <div className="container-page max-w-4xl">
          <FaqAccordion items={faqs} />
        </div>
      </section>
    </PublicLayout>
  );
}
