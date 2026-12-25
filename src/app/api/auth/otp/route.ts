import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { sendEmailNotification, sendSmsNotification } from '@/lib/notifications';
import { signSessionToken, attachSessionCookie, type UserRole } from '@/lib/auth';
import crypto from 'crypto';

const requestSchema = z.object({
  action: z.enum(['send', 'verify']),
  identifier: z.string().min(3),
  code: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid OTP request.' }, { status: 400 });
    }

    const rawId = parsed.data.identifier.trim();
    const id = rawId.toLowerCase();
    const digits = id.replace(/\D/g, '');
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: id },
          ...(digits.length >= 10 ? [{ mobile: { endsWith: digits.slice(-10) } }] : []),
          { studentProfile: { studentUid: rawId.toUpperCase() } },
        ],
      },
      include: {
        studentProfile: { select: { id: true } },
        school: { select: { id: true, status: true } },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'No registered account found for this email, mobile, or Student ID.' }, { status: 404 });
    }
    if (!user.isActive) {
      return NextResponse.json({ error: 'Your account has been blocked by the Super Admin. Contact info@theimperialexpress.com.' }, { status: 403 });
    }

    if (parsed.data.action === 'send') {
      const otp = String(crypto.randomInt(100000, 999999));
      if (user.role === 'SCHOOL_COORDINATOR' && user.school?.status !== 'APPROVED') {
      return NextResponse.json(
        { error: 'Your school account is pending Super Admin approval. Portal access is locked until approved.' },
        { status: 403 }
      );
    }

    await prisma.user.update({
        where: { id: user.id },
        data: { otpCode: otp, otpExpiresAt: new Date(Date.now() + 10 * 60_000) },
      });

      const emailRes = await sendEmailNotification({
        to: user.email,
        subject: 'Your One-Time Login Code | THE IMPERIAL EXPRESS',
        message: `Your one-time verification code is ${otp}. It expires in 10 minutes. Do not share this code with anyone.`,
      });
      if (user.mobile) {
        await sendSmsNotification({
          mobile: user.mobile,
          message: `THE IMPERIAL EXPRESS OTP: ${otp}. Valid for 10 mins.`,
        });
      }

      const isConfigured = emailRes.delivered;
      return NextResponse.json({
        success: true,
        delivered: isConfigured,
        message: isConfigured
          ? 'OTP has been sent to your registered email.'
          : 'SMTP/SMS gateway is not configured in this environment. OTP request was logged securely; use password login or configure SMTP in .env.',
      });
    }

    if (!parsed.data.code || !user.otpCode || !user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      return NextResponse.json({ error: 'Invalid or expired OTP code.' }, { status: 401 });
    }
    if (user.otpCode !== parsed.data.code.trim()) {
      return NextResponse.json({ error: 'Incorrect OTP code.' }, { status: 401 });
    }

    if (user.role === 'SCHOOL_COORDINATOR' && user.school?.status !== 'APPROVED') {
      return NextResponse.json(
        { error: 'Your school account is pending Super Admin approval. Portal access is locked until approved.' },
        { status: 403 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { otpCode: null, otpExpiresAt: null, lastLoginAt: new Date() },
    });

    const token = await signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      schoolId: user.school?.id || null,
      studentId: user.studentProfile?.id || null,
      sessionVersion: user.sessionVersion,
    });

    const res = NextResponse.json({
      success: true,
      redirectTo: user.role === 'SCHOOL_COORDINATOR' ? '/school' : ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(user.role) ? '/admin' : '/student',
    });
    return attachSessionCookie(res, token);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'OTP service error' }, { status: 500 });
  }
}
