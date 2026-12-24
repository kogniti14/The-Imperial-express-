import React from 'react';
import { ResourceListSection } from '@/components/ResourceListSection';

export const dynamic = 'force-dynamic';

export default function GuidelinesPage() {
  return (
    <ResourceListSection
      categories={['GUIDELINE']}
      title="Examination Guidelines"
      subtitle="Official instructions for reporting times, Admit Card verification, OMR norms, and online examination integrity."
    />
  );
}
