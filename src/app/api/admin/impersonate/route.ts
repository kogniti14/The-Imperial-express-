import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  requireSuperAdmin,
  signImpersonationToken,
  attachSessionCookie,
  writeAuditLog,
  getClientIp,
  getUserAgent,
  type UserRole,
} from '@/lib/auth';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const { userId } = await req.json();
    if (!userId || userId === session.userId) {
      return NextResponse.json({ error: 'Choose another user account to impersonate.' }, { status: 400 });
    }

    const target = await prisma.user.findUnique({
      where: { id: String(userId) },
      include: {
        school: { select: { id: true, status: true, schoolName: true } },
        studentProfile: { select: { id: true, studentUid: true } },
      },
    });
    if (!target) {
      return NextResponse.json({ error: 'Target account not found.' }, { status: 404 });
    }
    if (target.role === 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Cannot impersonate another Super Admin account.' }, { status: 403 });
    }
    if (!target.isActive) {
      return NextResponse.json({ error: 'Activate this account before impersonating its dashboard.' }, { status: 400 });
    }

    const token = await signImpersonationToken({
      userId: target.id,
      email: target.email,
      name: target.name,
      role: target.role as UserRole,
      schoolId: target.school?.id || null,
      studentId: target.studentProfile?.id || null,
      impersonated: true,
      impersonatorId: session.userId,
      impersonatorEmail: session.email,
      impersonatorName: session.name,
    });

    await writeAuditLog({
      userId: session.userId,
      targetUserId: target.id,
      targetEmail: target.email,
      action: 'IMPERSONATION_START',
      entity: 'User',
      entityId: target.id,
      details: { targetRole: target.role, durationMinutes: 30 },
      previousValues: { sessionUser: session.email, sessionRole: session.role },
      newValues: { sessionUser: target.email, sessionRole: target.role, impersonated: true },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const redirectTo =
      ['ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(target.role)
        ? '/admin'
        : target.role === 'SCHOOL_COORDINATOR'
        ? '/school'
        : '/student';

    const res = NextResponse.json({ success: true, redirectTo, targetName: target.name, targetEmail: target.email });
    return attachSessionCookie(res, token, 60 * 30);
  } catch (err) {
    console.error('Impersonate error:', err);
    return NextResponse.json({ error: 'Unable to start impersonation session.' }, { status: 500 });
  }
}
