import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  getSession,
  signSessionToken,
  attachSessionCookie,
  clearSessionCookie,
  writeAuditLog,
  getClientIp,
  getUserAgent,
  type UserRole,
} from '@/lib/auth';

export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !session.impersonated || !session.impersonatorId) {
    return NextResponse.json({ error: 'Not currently in an impersonation session.' }, { status: 400 });
  }

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  const admin = await prisma.user.findUnique({
    where: { id: session.impersonatorId },
    select: { id: true, email: true, name: true, role: true, isActive: true, sessionVersion: true },
  });

  await writeAuditLog({
    userId: session.impersonatorId,
    targetUserId: session.userId,
    targetEmail: session.email,
    action: 'IMPERSONATION_END',
    entity: 'User',
    entityId: session.userId,
    details: { returnedTo: admin?.email || session.impersonatorEmail },
    status: 'SUCCESS',
    ipAddress: ip,
    userAgent: ua,
  });

  if (!admin || !admin.isActive || admin.role !== 'SUPER_ADMIN') {
    const res = NextResponse.json({ success: true, redirectTo: '/login' });
    return clearSessionCookie(res);
  }

  const restoredToken = await signSessionToken({
    userId: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role as UserRole,
    schoolId: null,
    studentId: null,
    sessionVersion: admin.sessionVersion,
  });

  const res = NextResponse.json({ success: true, redirectTo: '/admin' });
  return attachSessionCookie(res, restoredToken);
}
