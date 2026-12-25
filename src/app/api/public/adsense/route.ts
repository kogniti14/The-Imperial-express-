import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getPublicAdSenseState } from '@/lib/adsense';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getSession();
  const isSuperAdmin = Boolean(session && session.role === 'SUPER_ADMIN' && !session.impersonated);
  const state = await getPublicAdSenseState(isSuperAdmin);
  return NextResponse.json(state);
}
