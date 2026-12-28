import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashPassword, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { hashResetToken, hashOtpValue, safeHashEqual, validateStrongPassword } from '@/lib/auth-helpers';
import { sendEmailNotification } from '@/lib/notifications';

const schema = z.object({
  mode: z.enum(['token', 'dual_otp']),
  token: z.string().optional(),
  challengeId: z.string().optional(),
  smsCode: z.string().optional(),
  emailCode: z.string().optional(),
  newPassword: z.string().min(8, 'New password must be at least 8 characters long.'),
  confirmPassword: z.string().optional(),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input.' }, { status: 400 });
    }
    const strength = validateStrongPassword(parsed.data.newPassword);
    if (!strength.ok) {
      return NextResponse.json({ error: strength.error }, { status: 400 });
    }
    if (parsed.data.confirmPassword !== undefined && parsed.data.newPassword !== parsed.data.confirmPassword) {
      return NextResponse.json({ error: 'New password and confirm password do not match.' }, { status: 400 });
    }

    let userId: string | null = null;
    let userEmail: string | null = null;
    let userName: string | null = null;

    if (parsed.data.mode === 'token') {
      const rawToken = (parsed.data.token || '').trim();
      if (!rawToken) return NextResponse.json({ error: 'Missing password reset token.' }, { status: 400 });
      const tokenHash = hashResetToken(rawToken);
      const record = await prisma.passwordResetToken.findUnique({
        where: { tokenHash },
        include: { user: { select: { id: true, email: true, name: true, isActive: true } } },
      });
      if (!record || record.consumedAt || record.expiresAt < new Date()) {
        return NextResponse.json({ error: 'This password reset link is invalid or has expired.' }, { status: 400 });
      }
      await prisma.passwordResetToken.update({ where: { id: record.id }, data: { consumedAt: new Date() } });
      userId = record.user.id;
      userEmail = record.user.email;
      userName = record.user.name;
    } else {
      const challengeId = (parsed.data.challengeId || '').trim();
      const smsCode = (parsed.data.smsCode || '').trim();
      const emailCode = (parsed.data.emailCode || '').trim();
      if (!challengeId || !smsCode || !emailCode) {
        return NextResponse.json({ error: 'Enter both SMS OTP and Email verification code.' }, { status: 400 });
      }
      const ch = await prisma.otpChallenge.findUnique({
        where: { id: challengeId },
        include: { user: { select: { id: true, email: true, name: true } } },
      });
      if (!ch || ch.purpose !== 'FORGOT_PASSWORD' || ch.consumedAt || ch.expiresAt < new Date()) {
        return NextResponse.json({ error: 'Verification codes are invalid or expired.' }, { status: 400 });
      }
      if (ch.attempts >= 5) {
        return NextResponse.json({ error: 'Too many invalid attempts. Request a new code.' }, { status: 429 });
      }
      const smsOk = safeHashEqual(hashOtpValue(ch.id, smsCode), ch.smsCodeHash);
      const emailOk = safeHashEqual(hashOtpValue(ch.id, emailCode), ch.emailCodeHash);
      if (!smsOk || !emailOk) {
        await prisma.otpChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } });
        return NextResponse.json({ error: 'One or both verification codes are incorrect.' }, { status: 401 });
      }
      await prisma.otpChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
      userId = ch.user.id;
      userEmail = ch.user.email;
      userName = ch.user.name;
    }

    if (!userId || !userEmail) {
      return NextResponse.json({ error: 'Unable to reset password.' }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(parsed.data.newPassword),
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 }, // Invalidate ALL previously issued sessions immediately
      },
    });

    await writeAuditLog({
      userId,
      targetUserId: userId,
      targetEmail: userEmail,
      action: 'PASSWORD_RESET_COMPLETED',
      entity: 'User',
      entityId: userId,
      details: { mode: parsed.data.mode, oldSessionsInvalidated: true },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    await sendEmailNotification({
      to: userEmail,
      subject: 'Your Password Has Been Successfully Updated',
      message: `Dear ${userName || 'User'},\n\nYour password on THE IMPERIAL EXPRESS has been successfully updated and all prior sessions have been signed out for security.\n\nIf you did not make this change, please contact info@theimperialexpress.com immediately.`,
    });

    return NextResponse.json({
      success: true,
      message: 'Password reset successfully! All old sessions have been signed out. You can now sign in with your new password.',
    });
  } catch (err) {
    console.error('Reset password error:', err);
    return NextResponse.json({ error: 'Unable to complete password reset.' }, { status: 500 });
  }
}
