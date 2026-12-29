import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  attachSessionCookie,
  SESSION_TTL_SECONDS,
  getClientIp,
  getUserAgent,
} from '@/lib/auth';
import { getGoogleClientId } from '@/lib/auth-helpers';
import { completeGoogleSignIn, verifyGoogleIdToken } from '@/lib/google-auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams, origin: reqOrigin } = new URL(req.url);
  const origin = process.env.APP_URL?.replace(/\/+$/, '') || reqOrigin;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  const cookieStore = await cookies();
  const portalHint = cookieStore.get('ie_google_oauth_portal')?.value === 'SCHOOL' ? 'SCHOOL' : 'STUDENT';
  const loginBase = portalHint === 'SCHOOL' ? '/login/school' : '/login/student';

  const clearOAuthCookies = (res: NextResponse) => {
    res.cookies.set('ie_google_oauth_state', '', { maxAge: 0, path: '/' });
    res.cookies.set('ie_google_oauth_portal', '', { maxAge: 0, path: '/' });
    return res;
  };

  const failRedirect = (msg: string) =>
    clearOAuthCookies(NextResponse.redirect(`${origin}${loginBase}?error=${encodeURIComponent(msg)}`));

  try {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const savedState = cookieStore.get('ie_google_oauth_state')?.value;

    if (!code || !state || !savedState || state !== savedState) {
      return failRedirect('Google Sign-In state validation failed. Please try again.');
    }

    const clientId = getGoogleClientId();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return failRedirect('Google OAuth secret is not configured on the server.');
    }

    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.id_token) {
      return failRedirect('Could not verify your Google sign-in token.');
    }

    const verified = await verifyGoogleIdToken(tokenJson.id_token);
    if (!verified.ok) {
      return failRedirect(verified.error);
    }

    const result = await completeGoogleSignIn({
      profile: verified.profile,
      portalHint,
      method: 'GOOGLE_OAUTH',
      ip,
      ua,
    });

    if (!result.ok) {
      return failRedirect(result.error);
    }

    const res = NextResponse.redirect(`${origin}${result.redirectTo}`);
    clearOAuthCookies(res);
    return attachSessionCookie(res, result.token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Google callback error:', err);
    return failRedirect('Unable to complete Google Sign-In. Please try again.');
  }
}
