import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  verifyPassword,
  signSessionToken,
  attachSessionCookie,
  checkRateLimit,
  getClientIp,
  writeAuditLog,
  type UserRole,
} from '@/lib/auth';

const loginSchema = z.object({
  identifier: z.string().min(3, 'Enter your registered email or mobile number'),
  password: z.string().min(4, 'Enter your password'),
  portal: z.enum(['student', 'school', 'admin', 'any']).optional().default('any'),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    if (!checkRateLimit(`login:${ip}`, 25, 60_000)) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' }, { status: 400 });
    }

    const identifier = parsed.data.identifier.trim();
    const idLower = identifier.toLowerCase();
    const idUpper = identifier.toUpperCase();
    const digitsOnly = identifier.replace(/\D/g, '');

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: idLower },
          ...(digitsOnly.length >= 10 ? [{ mobile: { endsWith: digitsOnly.slice(-10) } }] : []),
          { studentProfile: { studentUid: idUpper } },
        ],
      },
      include: {
        school: { select: { id: true, status: true, schoolName: true, schoolCode: true } },
        studentProfile: { select: { id: true, studentUid: true, fullName: true } },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'Invalid email, mobile, Student ID, or password.' }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Your account has been blocked by the Super Admin. Please contact info@theimperialexpress.com.' },
        { status: 403 }
      );
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return NextResponse.json(
        { error: 'Account temporarily locked due to repeated failed attempts. Try again shortly.' },
        { status: 423 }
      );
    }

    const ok = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!ok) {
      const fails = user.failedLoginCount + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: fails,
          lockedUntil: fails >= 8 ? new Date(Date.now() + 10 * 60_000) : null,
        },
      });
      return NextResponse.json({ error: 'Invalid email/mobile or password.' }, { status: 401 });
    }

    // Strictly block unapproved school accounts on ALL portals
    if (user.role === 'SCHOOL_COORDINATOR' && user.school?.status !== 'APPROVED') {
      return NextResponse.json(
        {
          error:
            user.school?.status === 'REJECTED'
              ? 'Your school registration was rejected by the Super Admin. Please contact info@theimperialexpress.com.'
              : user.school?.status === 'SUSPENDED'
              ? 'Your school account has been suspended by the Super Admin. Please contact info@theimperialexpress.com.'
              : 'Your school account is pending Super Admin verification & approval. Access will be unlocked after approval and confirmation email.',
        },
        { status: 403 }
      );
    }
    if (parsed.data.portal === 'school' && !['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN'].includes(user.role)) {
      return NextResponse.json({ error: 'Please use the Student or Admin login portal for this account.' }, { status: 403 });
    }
    if (parsed.data.portal === 'admin' && !['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role)) {
      return NextResponse.json({ error: 'Administrator credentials are required for this portal.' }, { status: 403 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      schoolId: user.school?.id || null,
      studentId: user.studentProfile?.id || null,
    });

    await writeAuditLog({
      userId: user.id,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      details: { portal: parsed.data.portal },
      ipAddress: ip,
    });

    const redirectTo =
      ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role)
        ? '/admin'
        : user.role === 'SCHOOL_COORDINATOR'
        ? '/school'
        : '/student';

    const res = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        schoolId: user.school?.id || null,
        studentId: user.studentProfile?.id || null,
      },
      redirectTo,
    });

    return attachSessionCookie(res, token);
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Unable to process login right now.' }, { status: 500 });
  }
}
