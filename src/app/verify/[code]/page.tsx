import React from 'react';
import VerifyClient from '@/components/VerifyClient';
export default function VerifyCodePage({ params }: { params: { code: string } }) {
  return <VerifyClient initialCode={decodeURIComponent(params.code)} />;
}
