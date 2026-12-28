import { NextResponse } from 'next/server';
import { getSiteConfig } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

export async function GET() {
  const values = await getSiteConfig();
  return NextResponse.json(
    { values },
    {
      headers: {
        'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=15',
        'CDN-Cache-Control': 'no-store',
      },
    }
  );
}
