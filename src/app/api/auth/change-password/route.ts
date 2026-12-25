import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, verifyPassword, hashPassword, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';

const schema = z.object({
  currentPassword: z.string().min(4, 'Enter your current password'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long'),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  if (session.impersonated) {
    return NextResponse.json({ error: 'Cannot change password while impersonating a user.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input.' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });

    const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
    if (!valid) {
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'USER_PASSWORD_CHANGE_FAILED',
        entity: 'User',
        entityId: user.id,
        details: { reason: 'INCORRECT_CURRENT_PASSWORD' },
        status: 'FAILED',
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      });
      return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(parsed.data.newPassword), mustChangePassword: false },
    });

    await writeAuditLog({
      userId: user.id,
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'USER_PASSWORD_CHANGED',
      entity: 'User',
      entityId: user.id,
      previousValues: { mustChangePassword: user.mustChangePassword },
      newValues: { mustChangePassword: false },
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    const redirectTo =
      ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role)
        ? '/admin'
        : user.role === 'SCHOOL_COORDINATOR'
        ? '/school'
        : '/student';

    return NextResponse.json({ success: true, message: 'Password updated securely.', redirectTo });
  } catch {
    return NextResponse.json({ error: 'Unable to update password right now.' }, { status: 500 });
  }
}
