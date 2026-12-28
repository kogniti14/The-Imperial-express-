import React from 'react';
import type { Metadata } from 'next';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { OfficialFaqDirectory } from '@/components/OfficialFaqDirectory';
import { OFFICIAL_FAQS, getFaqPlainText } from '@/lib/official-faqs';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Frequently Asked Questions (FAQs) | THE IMPERIAL EXPRESS',
  description:
    'Official answers to 57 frequently asked questions about THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment, including school registration, UDISE, student registration, exams, fees, results, certificates, privacy policies, and support.',
};

export default async function FaqPage() {
  let extraFaqs: Array<{ id: string; category: string; question: string; answer: string }> = [];

  try {
    const dbFaqs = await prisma.faq.findMany({
      where: { published: true },
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }],
    });
    const officialQuestions = new Set(
      OFFICIAL_FAQS.map((f) => f.question.trim().toLowerCase())
    );
    extraFaqs = dbFaqs.filter(
      (f) => !officialQuestions.has(f.question.trim().toLowerCase())
    );
  } catch (err) {
    console.error('FaqPage extra DB FAQ fetch skipped:', err instanceof Error ? err.message : err);
  }

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: OFFICIAL_FAQS.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: getFaqPlainText(f),
      },
    })),
  };

  return (
    <PublicLayout>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <PageHero
        badge="Help & Guidance • 9 Sections • 57 Official FAQs"
        title="Frequently Asked Questions"
        subtitle="Official guidance for schools, parents, and students covering registration, UDISE verification, photographs, examinations, fees, results, certificates, policies, and support."
      />
      <section className="py-14">
        <div className="container-page max-w-4xl">
          <OfficialFaqDirectory extraFaqs={extraFaqs} />
        </div>
      </section>
    </PublicLayout>
  );
}
