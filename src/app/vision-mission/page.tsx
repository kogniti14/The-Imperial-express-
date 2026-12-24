import React from 'react';
import { CmsPageView } from '@/components/CmsPageView';
export const dynamic = 'force-dynamic';
export default function VisionMissionPage() {
  return <CmsPageView slug="vision-mission" fallbackTitle="Our Vision & Mission" />;
}
