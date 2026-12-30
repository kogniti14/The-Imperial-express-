import React from 'react';
import VerifyClient from '@/components/VerifyClient';

export const dynamic = 'force-dynamic';

export default async function TypedVerifyPage({
  params,
}: {
  params: Promise<{ type: string; code: string }>;
}) {
  const { type, code } = await params;
  return <VerifyClient initialCode={decodeURIComponent(code)} docType={decodeURIComponent(type)} />;
}
