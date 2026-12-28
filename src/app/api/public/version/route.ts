import { NextResponse } from 'next/server';
import { getAppBuildTime, getAppVersion, getContentRevisionState } from '@/lib/release';

export const dynamic = 'force-dynamic';

const NO_STORE = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
};

/**
 * GET /api/public/version
 * Lightweight, zero-PII endpoint used by LiveUpdateManager and CI/CD post-deploy checks
 * to confirm the exact deployed commit SHA and live content revision instantly.
 */
export async function GET() {
  const rev = getContentRevisionState();
  return NextResponse.json(
    {
      version: getAppVersion(),
      buildTime: getAppBuildTime(),
      contentRevision: rev.revision,
      lastEntity: rev.lastEntity,
      lastUpdatedAt: rev.lastUpdatedAt,
      timestamp: new Date().toISOString(),
    },
    { headers: NO_STORE }
  );
}
