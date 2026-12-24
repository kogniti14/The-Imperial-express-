import React from 'react';
import { CmsPageView } from '@/components/CmsPageView';
export const dynamic = 'force-dynamic';
export default function AboutPage() {
  return <CmsPageView slug="about" fallbackTitle="About Us" />;
}
