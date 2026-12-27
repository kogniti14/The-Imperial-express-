import { NextResponse } from 'next/server';
import { clearSessionCookie, getSession, getClientIp, getUserAgent, writeAuditLog } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  const session = await getSession();
  if (session) {
    await writeAuditLog({
      userId: session.impersonated ? session.impersonatorId : session.userId,
      targetUserId: session.userId,
      targetEmail: session.email,
      action: session.impersonated ? 'IMPERSONATION_END' : 'LOGOUT',
      entity: 'User',
      entityId: session.userId,
      details: session.impersonated ? { reason: 'SIGN_OUT_DURING_IMPERSONATION' } : { role: session.role },
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
  }

  // Sign out Supabase Auth session as well when configured
  try {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
  } catch {
    // Non-blocking
  }

  const res = NextResponse.json({ success: true });
  return clearSessionCookie(res);
}
