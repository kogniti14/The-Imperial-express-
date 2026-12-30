import React from 'react';
import VerifyClient from '@/components/VerifyClient';

export const dynamic = 'force-dynamic';

/**
 * Unified catch-all public verification page:
 * - /verify/<CODE>          (legacy QR codes)
 * - /verify/<TYPE>/<CODE>   (canonical QR codes: student, certificate, admit-card, report-card, school, registration)
 */
export default async function UniversalVerifyPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const parts = Array.isArray(slug) ? slug.map((s) => decodeURIComponent(s)) : [];
  const docType = parts.length >= 2 ? parts[0] : '';
  const code = parts.length >= 2 ? parts.slice(1).join('/') : parts[0] || '';

  return <VerifyClient initialCode={code} docType={docType} />;
}
