import { NextResponse } from 'next/server';
import { getSiteConfig } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

export async function GET() {
  const values = await getSiteConfig();
  return NextResponse.json({ values });
}
