import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  attachSessionCookie,
  checkRateLimit,
  getClientIp,
  getUserAgent,
  SESSION_TTL_SECONDS,
} from '@/lib/auth';
import { completeGoogleSignIn, verifyGoogleIdToken } from '@/lib/google-auth';
import { ensureDatabaseHydratedFromVault } from '@/lib/firebase-vault';

export const dynamic = 'force-dynamic';

const schema = z.object({
  credential: z.string().min(40, 'Missing Google identity token.'),
  portal: z.enum(['student', 'school', 'admin']).optional().default('student'),
});

/**
 * POST /api/auth/google/id-token
 * Verifies official Google Identity Services RS256 ID token directly with Google
 * (NO GOOGLE_CLIENT_SECRET required!). Safely links existing accounts or creates
 * first-time accounts with profileStatus = NOT_STARTED -> /complete-profile.
 */
export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    if (!checkRateLimit(`google-id-token:${ip}`, 25, 60_000)) {
      return NextResponse.json(
        { error: 'Too many sign-in attempts. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid Google token.' }, { status: 400 });
    }

    await ensureDatabaseHydratedFromVault();

    const verified = await verifyGoogleIdToken(parsed.data.credential);
    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: 401 });
    }

    const portalHint = parsed.data.portal === 'school' ? 'SCHOOL' : 'STUDENT';
    const result = await completeGoogleSignIn({
      profile: verified.profile,
      portalHint,
      method: 'GOOGLE_GIS',
      ip,
      ua,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const res = NextResponse.json({
      success: true,
      isNewAccount: result.isNewAccount,
      user: result.user,
      redirectTo: result.redirectTo,
    });
    return attachSessionCookie(res, result.token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Google ID token sign-in error:', err);
    return NextResponse.json({ error: 'Unable to complete Google Sign-In. Please try again.' }, { status: 500 });
  }
}
