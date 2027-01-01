import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { getOpenAiSupportStatus } from '@/lib/openai-support';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Returns live server-side OpenAI Ask Support configuration & usage status.
 * NEVER exposes OPENAI_API_KEY or any secret!
 */
export async function GET() {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  return NextResponse.json({ status: getOpenAiSupportStatus() });
}
