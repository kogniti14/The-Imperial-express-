import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeInternalPath } from '@/lib/supabase/config';
import {
  getDashboardPathForRole,
  resolveOrLinkPrismaUserFromSupabase,
} from '@/lib/supabase/auth-bridge';
import { attachSessionCookie, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /auth/callback
 * Handles Supabase Auth PKCE redirects (OAuth, magic link, email confirmation, password reset).
 *  1. Exchanges `?code=` for a Supabase session cookie.
 *  2. Verifies user via `auth.getUser()` / exchange result.
 *  3. Links strictly to existing Prisma `User` by verified email (never auto-grants ADMIN/SUPER_ADMIN!).
 *  4. Issues the unified 6-hour `ie_session` HttpOnly cookie so all portal APIs work seamlessly.
 *  5. Validates `next` against open redirects before redirecting.
 */
export async function GET(req: Request) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get('code');
  const nextRaw = searchParams.get('next');
  const baseOrigin = (process.env.APP_URL || origin).replace(/\/+$/, '');

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${baseOrigin}/login?error=supabase_not_configured`);
  }

  if (!code) {
    return NextResponse.redirect(`${baseOrigin}/login?error=missing_auth_code`);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data?.user) {
    return NextResponse.redirect(`${baseOrigin}/login?error=supabase_auth_failed`);
  }

  const linked = await resolveOrLinkPrismaUserFromSupabase(data.user, {
    allowCreateStudent: true,
  });

  if (!linked.ok) {
    await supabase.auth.signOut().catch(() => {});
    const target = `${baseOrigin}/login?error=${encodeURIComponent(linked.error)}`;
    return NextResponse.redirect(target);
  }

  await writeAuditLog({
    userId: linked.user.id,
    targetUserId: linked.user.id,
    targetEmail: linked.user.email,
    action: 'LOGIN',
    entity: 'User',
    entityId: linked.user.id,
    details: { method: 'SUPABASE_AUTH_CALLBACK', role: linked.user.role },
    status: 'SUCCESS',
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  const fallbackDest = getDashboardPathForRole(linked.user.role);
  const dest = safeInternalPath(nextRaw, fallbackDest);
  const res = NextResponse.redirect(`${baseOrigin}${dest}`);
  return attachSessionCookie(res, linked.token);
}
