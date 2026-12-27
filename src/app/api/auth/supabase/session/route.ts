import { NextResponse } from 'next/server';
import { getVerifiedSupabaseUser } from '@/lib/supabase/server';
import { isSupabasePublicConfigured } from '@/lib/supabase/config';
import {
  getDashboardPathForRole,
  resolveOrLinkPrismaUserFromSupabase,
} from '@/lib/supabase/auth-bridge';
import { attachSessionCookie, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/supabase/session
 * Returns whether Supabase Auth is configured and whether a verified Supabase user is signed in.
 */
export async function GET() {
  if (!isSupabasePublicConfigured()) {
    return NextResponse.json({
      configured: false,
      authenticated: false,
      user: null,
    });
  }

  const user = await getVerifiedSupabaseUser();
  if (!user) {
    return NextResponse.json({
      configured: true,
      authenticated: false,
      user: null,
    });
  }

  return NextResponse.json({
    configured: true,
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      emailVerified: Boolean(user.email_confirmed_at),
      // Expose app_metadata role only (never user_metadata for auth decisions!)
      appRole: typeof user.app_metadata?.role === 'string' ? user.app_metadata.role : null,
    },
  });
}

/**
 * POST /api/auth/supabase/session
 * Synchronizes an already-authenticated Supabase Auth browser session into the platform's
 * unified 6-hour HttpOnly `ie_session` RBAC cookie so all existing Prisma APIs & portals work.
 */
export async function POST(req: Request) {
  if (!isSupabasePublicConfigured()) {
    return NextResponse.json(
      { error: 'Supabase Auth environment variables are not configured yet.' },
      { status: 503 }
    );
  }

  const sbUser = await getVerifiedSupabaseUser();
  if (!sbUser) {
    return NextResponse.json({ error: 'No verified Supabase Auth session found.' }, { status: 401 });
  }

  const linked = await resolveOrLinkPrismaUserFromSupabase(sbUser, {
    allowCreateStudent: true,
  });
  if (!linked.ok) {
    return NextResponse.json({ error: linked.error }, { status: linked.status });
  }

  await writeAuditLog({
    userId: linked.user.id,
    targetUserId: linked.user.id,
    targetEmail: linked.user.email,
    action: 'LOGIN',
    entity: 'User',
    entityId: linked.user.id,
    details: { method: 'SUPABASE_SESSION_SYNC', role: linked.user.role },
    status: 'SUCCESS',
    ipAddress: getClientIp(req),
    userAgent: getUserAgent(req),
  });

  const res = NextResponse.json({
    success: true,
    user: linked.user,
    redirectTo: getDashboardPathForRole(linked.user.role),
  });
  return attachSessionCookie(res, linked.token);
}
