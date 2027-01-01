import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  signSessionToken,
  attachSessionCookie,
  SESSION_TTL_JWT,
  SESSION_TTL_SECONDS,
  checkRateLimit,
  getClientIp,
  getUserAgent,
  writeAuditLog,
  type ProfileStatus,
  type UserRole,
} from '@/lib/auth';
import {
  generateSixDigitOtp,
  getOrCreateAuthSettings,
  getRoleRedirect,
  hashOtpValue,
  safeHashEqual,
} from '@/lib/auth-helpers';
import { verifyTotpCode } from '@/lib/totp';
import { evaluateMaintenanceState } from '@/lib/maintenance';
import { getEmailProviderStatus, sendEmailNotification } from '@/lib/notifications';
import { ensureDatabaseHydratedFromVault } from '@/lib/firebase-vault';

export const dynamic = 'force-dynamic';

const schema = z.object({
  action: z.enum(['send', 'resend', 'verify']),
  email: z.string().email('Enter a valid registered email address.'),
  code: z.string().optional(),
  totpCode: z.string().optional(),
  portal: z.enum(['student', 'school', 'admin', 'any']).optional().default('any'),
});

const GENERIC_SEND_MSG =
  'If this email address is registered with THE IMPERIAL EXPRESS, a 6-digit login OTP has been sent. Please check your inbox and spam folder.';

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid request.' }, { status: 400 });
    }

    const emailLower = parsed.data.email.trim().toLowerCase();
    const settings = await getOrCreateAuthSettings();
    const otpExpiryMinutes = Math.max(1, Math.min(15, Math.min(settings.otpExpiryMinutes || 5, 5)));

    // Self-heal wiped containers before querying accounts
    await ensureDatabaseHydratedFromVault();

    // 1. SEND or RESEND Email Login OTP (strict anti-enumeration!)
    if (parsed.data.action === 'send' || parsed.data.action === 'resend') {
      // Check server mail configuration FIRST so we never falsely claim an OTP email was sent!
      const mailStatus = getEmailProviderStatus();
      if (!mailStatus.configured) {
        return NextResponse.json(
          {
            error: 'Email OTP login is temporarily unavailable because the mail server is not configured yet. Please sign in with Password or Continue with Google.',
            emailConfigured: false,
          },
          { status: 503 }
        );
      }

      if (!checkRateLimit(`email-otp-send:${ip}:${emailLower}`, 6, 10 * 60_000)) {
        return NextResponse.json(
          { error: 'Too many OTP requests. Please wait a few minutes and try again.' },
          { status: 429 }
        );
      }

      const user = await prisma.user.findUnique({
        where: { email: emailLower },
        select: { id: true, name: true, email: true, role: true, isActive: true },
      });

      if (user && user.isActive) {
        const recent = await prisma.otpChallenge.findMany({
          where: {
            userId: user.id,
            purpose: 'EMAIL_LOGIN',
            createdAt: { gte: new Date(Date.now() - 15 * 60_000) },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        });

        const latest = recent[0];
        if (latest && Date.now() - latest.createdAt.getTime() < 45_000) {
          return NextResponse.json(
            { error: 'Please wait 45 seconds before requesting another OTP.' },
            { status: 429 }
          );
        }
        if (recent.length >= (settings.otpMaxResends || 3) + 1) {
          return NextResponse.json(
            { error: 'Maximum OTP resend limit reached. Please try again after 15 minutes.' },
            { status: 429 }
          );
        }

        // Invalidate previous unconsumed EMAIL_LOGIN challenges
        await prisma.otpChallenge.updateMany({
          where: { userId: user.id, purpose: 'EMAIL_LOGIN', consumedAt: null },
          data: { consumedAt: new Date() },
        });

        const otp = generateSixDigitOtp();
        const expiresAt = new Date(Date.now() + otpExpiryMinutes * 60_000);
        const challenge = await prisma.otpChallenge.create({
          data: {
            userId: user.id,
            purpose: 'EMAIL_LOGIN',
            smsCodeHash: 'UNUSED',
            emailCodeHash: 'pending',
            expiresAt,
            ipAddress: ip,
          },
        });

        const mailRes = await sendEmailNotification({
          to: user.email,
          templateCode: 'EMAIL_OTP',
          eventType: 'EMAIL_OTP',
          userType: user.role === 'SCHOOL_COORDINATOR' ? 'SCHOOL' : user.role === 'STUDENT' ? 'STUDENT' : 'ADMIN',
          relatedEntity: 'OtpChallenge',
          relatedId: challenge.id,
          redactMessageForLog: true,
          subject: 'Your Login Verification Code – THE IMPERIAL EXPRESS',
          message: `Dear ${user.name},\n\nYour One-Time Password (OTP) to sign in to THE IMPERIAL EXPRESS is:\n\n${otp}\n\nThis OTP is valid for ${otpExpiryMinutes} minutes and can be used only once.\nFor your security, never share this code with anyone.\nIf you did not request to sign in, please ignore this email.`,
        });

        // Store ONLY salted SHA-256 hash — NEVER plaintext OTP!
        await prisma.otpChallenge.update({
          where: { id: challenge.id },
          data: {
            emailCodeHash: hashOtpValue(challenge.id, otp),
            smsStatus: 'NOT_APPLICABLE',
            emailStatus: mailRes.status,
          },
        });

        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'EMAIL_OTP_LOGIN_SENT',
          entity: 'OtpChallenge',
          entityId: challenge.id,
          details: { portal: parsed.data.portal, emailStatus: mailRes.status, expiryMinutes: otpExpiryMinutes },
          status: 'INFO',
          ipAddress: ip,
          userAgent: ua,
        });
      }

      return NextResponse.json({
        success: true,
        expiryMinutes: otpExpiryMinutes,
        message: GENERIC_SEND_MSG,
      });
    }

    // 2. VERIFY Email Login OTP
    const code = (parsed.data.code || '').replace(/\D/g, '').trim();
    if (code.length !== 6) {
      return NextResponse.json({ error: 'Enter the 6-digit OTP sent to your email.' }, { status: 400 });
    }
    if (!checkRateLimit(`email-otp-verify:${ip}:${emailLower}`, 15, 10 * 60_000)) {
      return NextResponse.json(
        { error: 'Too many verification attempts. Please request a new OTP later.' },
        { status: 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: emailLower },
      include: {
        school: { select: { id: true, status: true } },
        studentProfile: { select: { id: true, studentUid: true } },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'Invalid or expired OTP.' }, { status: 401 });
    }

    const challenge = await prisma.otpChallenge.findFirst({
      where: { userId: user.id, purpose: 'EMAIL_LOGIN', consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge || challenge.expiresAt < new Date()) {
      return NextResponse.json({ error: 'Invalid or expired OTP. Please request a new OTP.' }, { status: 401 });
    }
    if (challenge.attempts >= 5) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      return NextResponse.json({ error: 'Maximum verification attempts exceeded. Please request a new OTP.' }, { status: 429 });
    }

    const ok = safeHashEqual(hashOtpValue(challenge.id, code), challenge.emailCodeHash);
    if (!ok) {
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
        action: 'EMAIL_OTP_LOGIN_FAILED',
        entity: 'OtpChallenge',
        entityId: challenge.id,
        details: { attempts: nextAttempts, portal: parsed.data.portal },
        status: 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { error: nextAttempts >= 5 ? 'Maximum attempts reached. Please request a new OTP.' : `Incorrect OTP. ${5 - nextAttempts} attempt(s) remaining.` },
        { status: 401 }
      );
    }

    // Account security & portal checks
    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Your account has been blocked by the Super Admin. Contact info@theimperialexpress.com.' },
        { status: 403 }
      );
    }

    if (user.role !== 'SUPER_ADMIN') {
      const maint = await evaluateMaintenanceState();
      if (maint.isLocked) {
        return NextResponse.json(
          { error: 'Website is currently under scheduled maintenance. Only Super Admin access is permitted.' },
          { status: 503 }
        );
      }
    }

    if (user.role === 'SCHOOL_COORDINATOR' && user.school && ['REJECTED', 'SUSPENDED'].includes(user.school.status)) {
      return NextResponse.json(
        {
          error:
            user.school.status === 'REJECTED'
              ? 'Your school registration was rejected by the Super Admin. Contact info@theimperialexpress.com.'
              : 'Your school account has been suspended by the Super Admin. Contact info@theimperialexpress.com.',
        },
        { status: 403 }
      );
    }
    if (parsed.data.portal === 'student' && user.role === 'SCHOOL_COORDINATOR') {
      return NextResponse.json({ error: 'This is a School Account. Please use the School Login portal.' }, { status: 403 });
    }
    if (parsed.data.portal === 'school' && !['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN'].includes(user.role)) {
      return NextResponse.json({ error: 'This is a Student or Staff Account. Please use the Student or Admin login portal.' }, { status: 403 });
    }
    if (parsed.data.portal === 'admin' && !['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role)) {
      return NextResponse.json({ error: 'Administrator credentials are required for this portal.' }, { status: 403 });
    }

    // Enforce TOTP MFA even when signing in via Email OTP!
    if (user.mfaEnabled && user.mfaSecret) {
      const totp = (parsed.data.totpCode || '').trim();
      if (!totp) {
        return NextResponse.json({
          mfaRequired: true,
          message: 'Email OTP verified! Enter the 6-digit code from your authenticator app to finish signing in.',
        });
      }
      if (!verifyTotpCode(user.mfaSecret, totp, 1)) {
        return NextResponse.json({ error: 'Invalid 6-digit authenticator code.', mfaRequired: true }, { status: 401 });
      }
    }

    // Immediately invalidate OTP after successful verification!
    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    const now = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        failedLoginCount: 0,
        lockedUntil: null,
        lastLoginAt: now,
        lastActivityAt: now,
      },
    });

    const isStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role);
    const effectiveProfileStatus = isStaff ? 'COMPLETED' : ((user.profileStatus || 'COMPLETED') as ProfileStatus);
    const effectiveAccessStatus = isStaff
      ? 'ACTIVE'
      : user.role === 'SCHOOL_COORDINATOR' && user.school && user.school.status !== 'APPROVED'
      ? 'PENDING'
      : ((user.dashboardAccessStatus || 'ACTIVE') as import('@/lib/auth').DashboardAccessStatus);
    const effectiveVerificationStatus = (user.verificationStatus || 'NOT_REQUIRED') as import('@/lib/auth').VerificationStatus;

    const token = await signSessionToken(
      {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role as UserRole,
        schoolId: user.school?.id || null,
        studentId: user.studentProfile?.id || null,
        profileStatus: effectiveProfileStatus,
        dashboardAccessStatus: effectiveAccessStatus,
        verificationStatus: effectiveVerificationStatus,
        sessionVersion: user.sessionVersion,
      },
      SESSION_TTL_JWT
    );

    await writeAuditLog({
      userId: user.id,
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      details: { portal: parsed.data.portal, method: 'EMAIL_OTP', role: user.role, mfaVerified: Boolean(user.mfaEnabled) },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const redirectTo = user.mustChangePassword
      ? '/change-password'
      : getRoleRedirect(user.role, effectiveProfileStatus, effectiveAccessStatus);

    const res = NextResponse.json({
      success: true,
      profileStatus: effectiveProfileStatus,
      dashboardAccessStatus: effectiveAccessStatus,
      verificationStatus: effectiveVerificationStatus,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileStatus: effectiveProfileStatus,
        dashboardAccessStatus: effectiveAccessStatus,
      },
      redirectTo,
    });
    return attachSessionCookie(res, token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Email OTP login error:', err);
    return NextResponse.json({ error: 'Unable to process Email OTP login right now.' }, { status: 500 });
  }
}
