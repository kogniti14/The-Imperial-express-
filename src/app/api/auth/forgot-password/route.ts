import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashPassword, writeAuditLog, checkRateLimit, getClientIp, getUserAgent } from '@/lib/auth';
import { getEmailProviderStatus, sendEmailNotification, sendSmsNotification } from '@/lib/notifications';
import {
  getOrCreateAuthSettings,
  generateSixDigitOtp,
  hashOtpValue,
  hashResetToken,
  safeHashEqual,
  maskEmail,
  maskMobile,
} from '@/lib/auth-helpers';

const schema = z.object({
  action: z.enum(['request', 'request_email_otp', 'verify_email_otp', 'request_email_link', 'request_mobile_otp', 'reset']),
  identifier: z.string().min(3, 'Enter your registered email address'),
  code: z.string().optional(),
  newPassword: z.string().optional(),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    if (!checkRateLimit(`forgot:${ip}`, 15, 60_000)) {
      return NextResponse.json({ error: 'Too many requests. Please wait a minute and try again.' }, { status: 429 });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request.' }, { status: 400 });
    }

    const settings = await getOrCreateAuthSettings();
    if (!settings.forgotPasswordEnabled) {
      return NextResponse.json({ error: 'Self-service password reset is currently disabled by the Super Admin.' }, { status: 403 });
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

    // 0A. EMAIL OTP FORGOT PASSWORD (Primary flow — 5 min expiry, hashed OTP, strict anti-enumeration!)
    if (parsed.data.action === 'request_email_otp') {
      if (!getEmailProviderStatus().configured) {
        return NextResponse.json(
          {
            error: 'Password reset email service is temporarily unavailable because the mail server is not configured yet. Please contact info@theimperialexpress.com.',
            emailConfigured: false,
          },
          { status: 503 }
        );
      }
      const emailLower = idLower;
      if (!emailLower.includes('@')) {
        return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
      }
      if (!checkRateLimit(`forgot-email:${ip}:${emailLower}`, 6, 10 * 60_000)) {
        return NextResponse.json({ error: 'Too many OTP requests. Please wait a few minutes and try again.' }, { status: 429 });
      }

      const otpExpiryMinutes = Math.max(1, Math.min(15, Math.min(settings.otpExpiryMinutes || 5, 5)));
      if (user && user.isActive && user.email.toLowerCase() === emailLower) {
        // Resend cooldown (45s) & max resend cap in last 15 minutes
        const recentChallenges = await prisma.otpChallenge.findMany({
          where: {
            userId: user.id,
            purpose: 'FORGOT_PASSWORD_EMAIL',
            createdAt: { gte: new Date(Date.now() - 15 * 60_000) },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        });
        const latest = recentChallenges[0];
        if (latest && Date.now() - latest.createdAt.getTime() < 45_000) {
          return NextResponse.json(
            { error: 'Please wait 45 seconds before requesting another OTP.' },
            { status: 429 }
          );
        }
        if (recentChallenges.length >= (settings.otpMaxResends || 3) + 1) {
          return NextResponse.json(
            { error: 'Maximum OTP resend limit reached. Please try again after 15 minutes.' },
            { status: 429 }
          );
        }

        // Invalidate any previous unconsumed email OTP challenges for this user
        await prisma.otpChallenge.updateMany({
          where: { userId: user.id, purpose: 'FORGOT_PASSWORD_EMAIL', consumedAt: null },
          data: { consumedAt: new Date() },
        });

        const emailOtp = generateSixDigitOtp();
        const expiresAt = new Date(Date.now() + otpExpiryMinutes * 60_000);
        const challenge = await prisma.otpChallenge.create({
          data: {
            userId: user.id,
            purpose: 'FORGOT_PASSWORD_EMAIL',
            smsCodeHash: 'UNUSED',
            emailCodeHash: 'pending',
            expiresAt,
            ipAddress: ip,
          },
        });

        const emailRes = await sendEmailNotification({
          to: user.email,
          templateCode: 'PASSWORD_RESET',
          eventType: 'PASSWORD_RESET',
          relatedEntity: 'OtpChallenge',
          relatedId: challenge.id,
          redactMessageForLog: true,
          subject: 'Your Password Reset OTP – THE IMPERIAL EXPRESS',
          message: `Dear ${user.name},\n\nYour One-Time Password (OTP) to reset your THE IMPERIAL EXPRESS password is:\n\n${emailOtp}\n\nThis OTP is valid for ${otpExpiryMinutes} minutes and can be used only once.\nFor your security, never share this code with anyone.\nIf you did not request a password reset, please ignore this email.`,
        });

        // Store ONLY salted SHA-256 hash — NEVER plaintext OTP!
        await prisma.otpChallenge.update({
          where: { id: challenge.id },
          data: {
            emailCodeHash: hashOtpValue(challenge.id, emailOtp),
            smsStatus: 'NOT_APPLICABLE',
            emailStatus: emailRes.status,
          },
        });

        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'PASSWORD_RESET_EMAIL_OTP_SENT',
          entity: 'OtpChallenge',
          entityId: challenge.id,
          details: { expiryMinutes: otpExpiryMinutes, emailStatus: emailRes.status },
          status: 'INFO',
          ipAddress: ip,
          userAgent: ua,
        });
      }

      // Strict anti-enumeration: identical response whether email exists or not!
      return NextResponse.json({
        success: true,
        expiryMinutes: otpExpiryMinutes,
        message: 'If this email address is registered with THE IMPERIAL EXPRESS, a 6-digit verification OTP has been sent. Please check your inbox and spam folder.',
      });
    }

    // 0B. VERIFY EMAIL OTP -> immediately invalidate OTP and return single-use reset token
    if (parsed.data.action === 'verify_email_otp') {
      const emailLower = idLower;
      const code = (parsed.data.code || '').replace(/\D/g, '').trim();
      if (!emailLower.includes('@') || code.length !== 6) {
        return NextResponse.json({ error: 'Enter your email address and the 6-digit OTP.' }, { status: 400 });
      }
      if (!checkRateLimit(`verify-email-otp:${ip}:${emailLower}`, 15, 10 * 60_000)) {
        return NextResponse.json({ error: 'Too many verification attempts. Please request a new OTP later.' }, { status: 429 });
      }

      if (!user || !user.isActive || user.email.toLowerCase() !== emailLower) {
        return NextResponse.json({ error: 'Invalid or expired OTP. Please check the code or request a new one.' }, { status: 400 });
      }

      const challenge = await prisma.otpChallenge.findFirst({
        where: { userId: user.id, purpose: 'FORGOT_PASSWORD_EMAIL', consumedAt: null },
        orderBy: { createdAt: 'desc' },
      });

      if (!challenge || challenge.expiresAt < new Date()) {
        return NextResponse.json({ error: 'Invalid or expired OTP. Please request a new OTP.' }, { status: 400 });
      }
      if (challenge.attempts >= 5) {
        await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
        return NextResponse.json({ error: 'Maximum verification attempts exceeded. Please request a new OTP.' }, { status: 429 });
      }

      const expectedHash = hashOtpValue(challenge.id, code);
      if (!safeHashEqual(expectedHash, challenge.emailCodeHash)) {
        const nextAttempts = challenge.attempts + 1;
        await prisma.otpChallenge.update({
          where: { id: challenge.id },
          data: {
            attempts: nextAttempts,
            ...(nextAttempts >= 5 ? { consumedAt: new Date() } : {}),
          },
        });
        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'PASSWORD_RESET_OTP_INVALID',
          entity: 'OtpChallenge',
          entityId: challenge.id,
          details: { attempts: nextAttempts },
          status: 'FAILED',
          ipAddress: ip,
          userAgent: ua,
        });
        return NextResponse.json(
          { error: nextAttempts >= 5 ? 'Maximum attempts reached. Please request a new OTP.' : `Incorrect OTP. ${5 - nextAttempts} attempt(s) remaining.` },
          { status: 401 }
        );
      }

      // Immediately invalidate OTP after successful verification!
      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });

      const rawResetToken = crypto.randomBytes(32).toString('hex');
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashResetToken(rawResetToken),
          expiresAt: new Date(Date.now() + 10 * 60_000), // 10 minutes to set new password
          ipAddress: ip,
        },
      });

      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'PASSWORD_RESET_EMAIL_OTP_VERIFIED',
        entity: 'OtpChallenge',
        entityId: challenge.id,
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        resetToken: rawResetToken,
        message: 'Email OTP verified successfully. Please create your new password.',
      });
    }

    // 1. EMAIL PASSWORD RESET LINK (Anti-enumeration: identical generic message whether account exists or not!)
    if (parsed.data.action === 'request_email_link') {
      if (user && user.isActive) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashResetToken(rawToken);
        const expiresAt = new Date(Date.now() + settings.resetTokenExpiryMinutes * 60_000);

        await prisma.passwordResetToken.create({
          data: { userId: user.id, tokenHash, expiresAt, ipAddress: ip },
        });

        const origin = process.env.APP_URL?.replace(/\/+$/, '') || new URL(req.url).origin;
        const resetLink = `${origin}/reset-password?token=${rawToken}`;

        await sendEmailNotification({
          to: user.email,
          subject: 'Password Reset Link | THE IMPERIAL EXPRESS',
          message: `Dear ${user.name},\n\nWe received a request to reset your password. Click the secure single-use link below within ${settings.resetTokenExpiryMinutes} minutes:\n\n${resetLink}\n\nIf you did not request this reset, please ignore this email.`,
        });

        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'PASSWORD_RESET_LINK_REQUESTED',
          entity: 'PasswordResetToken',
          status: 'INFO',
          ipAddress: ip,
          userAgent: ua,
        });
      }

      return NextResponse.json({
        success: true,
        message: 'If an eligible account matches that email, a single-use password reset link has been sent.',
      });
    }

    // 2. MOBILE + EMAIL DUAL-OTP FORGOT PASSWORD
    if (parsed.data.action === 'request_mobile_otp') {
      if (!user || !user.mobile) {
        return NextResponse.json(
          { error: 'This mobile number is not registered with us. Please check your number or create an account.' },
          { status: 404 }
        );
      }
      if (!user.isActive) {
        return NextResponse.json({ error: 'This account is currently blocked by the Super Admin.' }, { status: 403 });
      }

      const smsOtp = generateSixDigitOtp();
      const emailOtp = generateSixDigitOtp();
      const expiresAt = new Date(Date.now() + settings.otpExpiryMinutes * 60_000);

      const challenge = await prisma.otpChallenge.create({
        data: {
          userId: user.id,
          purpose: 'FORGOT_PASSWORD',
          smsCodeHash: 'pending',
          emailCodeHash: 'pending',
          expiresAt,
          ipAddress: ip,
        },
      });

      const smsRes = await sendSmsNotification({
        mobile: user.mobile,
        otp: smsOtp,
        message: `THE IMPERIAL EXPRESS Password Reset SMS OTP: ${smsOtp}. Valid for ${settings.otpExpiryMinutes} minutes.`,
      });
      const emailRes = await sendEmailNotification({
        to: user.email,
        subject: 'Password Reset Verification Code | THE IMPERIAL EXPRESS',
        message: `Dear ${user.name},\n\nYour separate Email Verification Code for password reset is: ${emailOtp}\n\nValid for ${settings.otpExpiryMinutes} minutes.`,
      });

      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          smsCodeHash: hashOtpValue(challenge.id, smsOtp),
          emailCodeHash: hashOtpValue(challenge.id, emailOtp),
          smsStatus: smsRes.status,
          emailStatus: emailRes.status,
        },
      });

      return NextResponse.json({
        success: true,
        challengeId: challenge.id,
        maskedMobile: maskMobile(user.mobile),
        maskedEmail: maskEmail(user.email),
        smsDelivered: smsRes.delivered,
        emailDelivered: emailRes.delivered,
        message: 'Separate reset verification codes issued to your registered mobile and linked email.',
      });
    }

    // Backwards-compatible legacy OTP flow
    if (!user) {
      return NextResponse.json({ error: 'No account found matching those details.' }, { status: 404 });
    }
    if (!user.isActive) {
      return NextResponse.json({ error: 'This account is currently blocked by the Super Admin. Contact info@theimperialexpress.com.' }, { status: 403 });
    }

    if (parsed.data.action === 'request') {
      const otp = generateSixDigitOtp();
      await prisma.user.update({
        where: { id: user.id },
        data: { otpCode: otp, otpExpiresAt: new Date(Date.now() + settings.otpExpiryMinutes * 60_000) },
      });
      const emailRes = await sendEmailNotification({
        to: user.email,
        subject: 'Password Reset Code | THE IMPERIAL EXPRESS',
        message: `Dear ${user.name},\n\nYour 6-digit password reset verification code is: ${otp}\n\nValid for ${settings.otpExpiryMinutes} minutes.`,
      });
      if (user.mobile) {
        await sendSmsNotification({ mobile: user.mobile, otp, message: `THE IMPERIAL EXPRESS password reset code: ${otp}.` });
      }
      return NextResponse.json({
        success: true,
        delivered: emailRes.delivered,
        message: emailRes.delivered
          ? 'A 6-digit verification code has been sent to your registered email.'
          : 'SMTP is not configured yet in .env; the verification code request has been logged securely.',
      });
    }

    const code = (parsed.data.code || '').trim();
    const newPassword = parsed.data.newPassword || '';
    if (!code || !user.otpCode || !user.otpExpiresAt || user.otpExpiresAt < new Date() || user.otpCode !== code) {
      return NextResponse.json({ error: 'Invalid or expired verification code.' }, { status: 400 });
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
        mustChangePassword: false,
        failedLoginCount: 0,
        lockedUntil: null,
        sessionVersion: { increment: 1 },
      },
    });

    await writeAuditLog({
      userId: user.id,
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'PASSWORD_RESET_VIA_OTP',
      entity: 'User',
      entityId: user.id,
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully and previous sessions invalidated!',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json({ error: 'Unable to process password reset right now.' }, { status: 500 });
  }
}
