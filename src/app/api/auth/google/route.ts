import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getOrCreateAuthSettings, getAuthProviderEnvStatus } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const settings = await getOrCreateAuthSettings();
  const env = getAuthProviderEnvStatus();

  if (!settings.googleLoginEnabled) {
    return NextResponse.json({ error: 'Google Sign-In is currently disabled by the Super Admin.' }, { status: 403 });
  }
  if (!env.googleOAuth) {
    return NextResponse.json(
      {
        error: `Google OAuth 2.0 is not yet configured in .env (missing: ${env.missingGoogleKeys.join(', ')}).`,
        configured: false,
      },
      { status: 503 }
    );
  }

  const reqUrl = new URL(req.url);
  const portalHint = reqUrl.searchParams.get('portal') === 'school' ? 'SCHOOL' : 'STUDENT';
  const origin = process.env.APP_URL?.replace(/\/+$/, '') || reqUrl.origin;
  const redirectUri = `${origin}/api/auth/google/callback`;
  const state = crypto.randomBytes(24).toString('hex');

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  url.searchParams.set('prompt', 'select_account');

  const isHttpsProd = process.env.NODE_ENV === 'production' && origin.startsWith('https://');
  const res = NextResponse.redirect(url.toString());
  res.cookies.set('ie_google_oauth_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsProd,
    path: '/',
    maxAge: 600,
  });
  res.cookies.set('ie_google_oauth_portal', portalHint, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsProd,
    path: '/',
    maxAge: 600,
  });
  return res;
}
