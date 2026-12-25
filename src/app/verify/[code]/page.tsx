import React from 'react';
import VerifyClient from '@/components/VerifyClient';
export default async function VerifyCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <VerifyClient initialCode={decodeURIComponent(code)} />;
}
