import React from 'react';
import { ResourceListSection } from '@/components/ResourceListSection';

export const dynamic = 'force-dynamic';

export default function SamplePapersPage() {
  return (
    <ResourceListSection
      categories={['SAMPLE_PAPER', 'PREVIOUS_PAPER', 'ANSWER_KEY']}
      title="Sample Papers & Answer Keys"
      subtitle="Specimen question papers, previous cycle papers, and verified answer keys for confident Olympiad preparation."
    />
  );
}
