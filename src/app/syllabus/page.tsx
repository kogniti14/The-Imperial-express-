import React from 'react';
import { ResourceListSection } from '@/components/ResourceListSection';

export const dynamic = 'force-dynamic';

export default function SyllabusPage() {
  return (
    <ResourceListSection
      categories={['SYLLABUS']}
      title="Syllabus"
      subtitle="Official class-wise and subject-wise curriculum blueprints approved by the Academic Council."
    />
  );
}
