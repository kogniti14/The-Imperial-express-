import { NextResponse } from 'next/server';
import { z } from 'zod';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { hashPassword, writeAuditLog, checkRateLimit, getClientIp } from '@/lib/auth';
import { sendEmailNotification, sendSmsNotification } from '@/lib/notifications';

const schema = z.object({
  action: z.enum(['request', 'reset']),
  identifier: z.string().min(3, 'Enter your email, mobile, or Student ID'),
  code: z.string().optional(),
  newPassword: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    if (!checkRateLimit(`forgot:${ip}`, 15, 60_000)) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request.' }, { status: 400 });
    }

    const rawId = parsed.data.identifier.trim();
    const idLower = rawId.toLowerCase();
    const digits = rawId.replace(/\D/g, '');

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: idLower },
          ...(digits.length >= 10 ? [{ mobile: { endsWith: digits.slice(-10) } }] : []),
          { studentProfile: { studentUid: rawId.toUpperCase() } },
        ],
      },
      select: { id: true, name: true, email: true, mobile: true, isActive: true, otpCode: true, otpExpiresAt: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'No account found matching those details.' }, { status: 404 });
    }
    if (!user.isActive) {
      return NextResponse.json({ error: 'This account is currently blocked by the Super Admin. Contact info@theimperialexpress.com.' }, { status: 403 });
    }

    if (parsed.data.action === 'request') {
      const otp = String(crypto.randomInt(100000, 999999));
      await prisma.user.update({
        where: { id: user.id },
        data: { otpCode: otp, otpExpiresAt: new Date(Date.now() + 10 * 60_000) },
      });

      const emailRes = await sendEmailNotification({
        to: user.email,
        subject: 'Password Reset Code | THE IMPERIAL EXPRESS',
        message: `Dear ${user.name},\n\nYour 6-digit password reset verification code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request a password reset, please ignore this message.`,
      });
      if (user.mobile) {
        await sendSmsNotification({
          mobile: user.mobile,
          message: `THE IMPERIAL EXPRESS password reset code: ${otp}. Valid for 10 mins.`,
        });
      }

      return NextResponse.json({
        success: true,
        delivered: emailRes.delivered,
        message: emailRes.delivered
          ? 'A 6-digit verification code has been sent to your registered email.'
          : 'SMTP is not configured yet in .env; the verification code request has been logged securely in Admin → Email & SMS Logs.',
      });
    }

    // Verify OTP & Reset password
    const code = (parsed.data.code || '').trim();
    const newPassword = parsed.data.newPassword || '';
    if (!code || !user.otpCode || !user.otpExpiresAt || user.otpExpiresAt < new Date()) {
      return NextResponse.json({ error: 'Invalid or expired verification code.' }, { status: 400 });
    }
    if (user.otpCode !== code) {
      return NextResponse.json({ error: 'Incorrect verification code.' }, { status: 400 });
    }
    if (newPassword.length < 8) {
      return NextResponse.json({ error: 'New password must be at least 8 characters long.' }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        otpCode: null,
        otpExpiresAt: null,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'PASSWORD_RESET_VIA_OTP',
      entity: 'User',
      entityId: user.id,
      details: { email: user.email },
      ipAddress: ip,
    });

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully! You can now sign in with your new password.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json({ error: 'Unable to process password reset right now.' }, { status: 500 });
  }
}
