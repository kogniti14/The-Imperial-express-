import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  checkRateLimit,
  getClientIp,
  getUserAgent,
  signSessionToken,
  attachSessionCookie,
  SESSION_TTL_JWT,
  SESSION_TTL_SECONDS,
  writeAuditLog,
  type ProfileStatus,
  type DashboardAccessStatus,
  type VerificationStatus,
  type UserRole,
} from '@/lib/auth';
import {
  getOrCreateAuthSettings,
  generateSixDigitOtp,
  hashOtpValue,
  safeHashEqual,
  maskEmail,
  maskMobile,
  getRoleRedirect,
} from '@/lib/auth-helpers';
import { sendEmailNotification, sendSmsNotification } from '@/lib/notifications';

const schema = z.object({
  action: z.enum(['send', 'resend', 'verify']),
  mobile: z.string().optional(),
  challengeId: z.string().optional(),
  smsCode: z.string().optional(),
  emailCode: z.string().optional(),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  if (!checkRateLimit(`mobotp:${ip}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Too many OTP requests. Please wait a minute and try again.' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid OTP request.' }, { status: 400 });
    }

    const settings = await getOrCreateAuthSettings();
    if (!settings.mobileOtpEnabled) {
      return NextResponse.json({ error: 'Mobile OTP login is currently disabled by the Super Admin.' }, { status: 403 });
    }

    if (parsed.data.action === 'send') {
      const digits = (parsed.data.mobile || '').replace(/\D/g, '');
      if (digits.length < 10) {
        return NextResponse.json({ error: 'Enter a valid 10-digit registered mobile number.' }, { status: 400 });
      }
      const last10 = digits.slice(-10);

      const user = await prisma.user.findFirst({
        where: { mobile: { endsWith: last10 } },
        include: { school: { select: { id: true, status: true } } },
      });

      // STRICT REQUIREMENT: Never send OTP to unregistered numbers!
      if (!user || !user.mobile) {
        await writeAuditLog({
          action: 'MOBILE_OTP_UNREGISTERED',
          entity: 'User',
          details: { maskedAttempt: maskMobile(last10) },
          status: 'FAILED',
          ipAddress: ip,
          userAgent: ua,
        });
        return NextResponse.json(
          { error: 'This mobile number is not registered with us. Please check your number or create an account.' },
          { status: 404 }
        );
      }

      if (!user.isActive) {
        return NextResponse.json({ error: 'Your account has been blocked by the Super Admin. Contact info@theimperialexpress.com.' }, { status: 403 });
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

      // Generate SEPARATE single-use OTPs for SMS & Email
      const smsOtp = generateSixDigitOtp();
      const emailOtp = generateSixDigitOtp();
      const expiresAt = new Date(Date.now() + settings.otpExpiryMinutes * 60_000);

      const challenge = await prisma.otpChallenge.create({
        data: {
          userId: user.id,
          purpose: 'MOBILE_LOGIN',
          smsCodeHash: 'pending',
          emailCodeHash: 'pending',
          expiresAt,
          ipAddress: ip,
        },
      });

      const smsRes = await sendSmsNotification({
        mobile: user.mobile,
        otp: smsOtp,
        message: `THE IMPERIAL EXPRESS Login SMS OTP: ${smsOtp}. Valid for ${settings.otpExpiryMinutes} minutes.`,
      });
      const emailRes = await sendEmailNotification({
        to: user.email,
        templateCode: 'EMAIL_OTP',
        eventType: 'EMAIL_OTP',
        redactMessageForLog: true,
        subject: 'Your Dual-Channel Login Verification Code | THE IMPERIAL EXPRESS',
        message: `Dear ${user.name},\n\nA mobile OTP login was requested for your account.\nYour separate Email Verification Code is: ${emailOtp}\n\nThis code expires in ${settings.otpExpiryMinutes} minutes. Do not share this code with anyone.`,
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

      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'MOBILE_OTP_SENT',
        entity: 'OtpChallenge',
        entityId: challenge.id,
        details: { smsStatus: smsRes.status, emailStatus: emailRes.status },
        status: 'INFO',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        challengeId: challenge.id,
        maskedMobile: maskMobile(user.mobile),
        maskedEmail: maskEmail(user.email),
        expiresInMinutes: settings.otpExpiryMinutes,
        maxResends: settings.otpMaxResends,
        smsDelivered: smsRes.delivered,
        emailDelivered: emailRes.delivered,
        message:
          smsRes.delivered && emailRes.delivered
            ? 'Separate verification codes have been sent to your registered mobile (SMS) and linked email.'
            : 'Verification codes generated & logged securely. Configure SMTP/Resend and MSG91/Twilio in .env for live SMS & email delivery.',
      });
    }

    if (parsed.data.action === 'resend') {
      const challengeId = parsed.data.challengeId || '';
      const challenge = await prisma.otpChallenge.findUnique({
        where: { id: challengeId },
        include: { user: true },
      });
      if (!challenge || challenge.consumedAt) {
        return NextResponse.json({ error: 'Verification session expired. Please request a new OTP.' }, { status: 400 });
      }
      if (challenge.resendCount >= settings.otpMaxResends) {
        return NextResponse.json({ error: `Maximum resend limit (${settings.otpMaxResends}) reached. Please try again later.` }, { status: 429 });
      }
      const smsOtp = generateSixDigitOtp();
      const emailOtp = generateSixDigitOtp();
      const expiresAt = new Date(Date.now() + settings.otpExpiryMinutes * 60_000);

      const smsRes = await sendSmsNotification({
        mobile: challenge.user.mobile || '',
        otp: smsOtp,
        message: `THE IMPERIAL EXPRESS Login SMS OTP: ${smsOtp}. Valid for ${settings.otpExpiryMinutes} minutes.`,
      });
      const emailRes = await sendEmailNotification({
        to: challenge.user.email,
        templateCode: 'EMAIL_OTP',
        eventType: 'EMAIL_OTP',
        redactMessageForLog: true,
        subject: 'Resent Login Verification Code | THE IMPERIAL EXPRESS',
        message: `Dear ${challenge.user.name},\n\nYour new Email Verification Code is: ${emailOtp}\n\nValid for ${settings.otpExpiryMinutes} minutes.`,
      });

      await prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          smsCodeHash: hashOtpValue(challenge.id, smsOtp),
          emailCodeHash: hashOtpValue(challenge.id, emailOtp),
          expiresAt,
          resendCount: { increment: 1 },
          attempts: 0,
          smsStatus: smsRes.status,
          emailStatus: emailRes.status,
        },
      });

      return NextResponse.json({
        success: true,
        resendsRemaining: Math.max(0, settings.otpMaxResends - (challenge.resendCount + 1)),
        smsDelivered: smsRes.delivered,
        emailDelivered: emailRes.delivered,
        message: 'Fresh verification codes issued.',
      });
    }

    // VERIFY BOTH SMS & EMAIL CODES
    const challengeId = parsed.data.challengeId || '';
    const smsCode = (parsed.data.smsCode || '').trim();
    const emailCode = (parsed.data.emailCode || '').trim();
    if (!challengeId || !smsCode || !emailCode) {
      return NextResponse.json({ error: 'Enter both the SMS OTP and Email verification code.' }, { status: 400 });
    }

    const challenge = await prisma.otpChallenge.findUnique({
      where: { id: challengeId },
      include: {
        user: {
          include: {
            school: { select: { id: true, status: true } },
            studentProfile: { select: { id: true } },
          },
        },
      },
    });

    if (!challenge || challenge.purpose !== 'MOBILE_LOGIN') {
      return NextResponse.json({ error: 'Invalid verification session.' }, { status: 400 });
    }
    if (challenge.consumedAt) {
      return NextResponse.json({ error: 'This OTP challenge has already been used.' }, { status: 400 });
    }
    if (challenge.expiresAt < new Date()) {
      return NextResponse.json({ error: 'Verification codes have expired. Please request new codes.' }, { status: 400 });
    }
    if (challenge.attempts >= 5) {
      return NextResponse.json({ error: 'Too many incorrect attempts. Please start a new login request.' }, { status: 429 });
    }

    const smsOk = safeHashEqual(hashOtpValue(challenge.id, smsCode), challenge.smsCodeHash);
    const emailOk = safeHashEqual(hashOtpValue(challenge.id, emailCode), challenge.emailCodeHash);

    if (!smsOk || !emailOk) {
      await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      await writeAuditLog({
        userId: challenge.userId,
        targetUserId: challenge.userId,
        targetEmail: challenge.user.email,
        action: 'LOGIN_FAILED',
        entity: 'OtpChallenge',
        entityId: challenge.id,
        details: { method: 'MOBILE_OTP', smsOk, emailOk },
        status: 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { error: !smsOk && !emailOk ? 'Both SMS and Email codes are incorrect.' : !smsOk ? 'Incorrect SMS OTP.' : 'Incorrect Email verification code.' },
        { status: 401 }
      );
    }

    if (!challenge.user.isActive) {
      return NextResponse.json({ error: 'Account is currently blocked by the Super Admin.' }, { status: 403 });
    }

    // Single-use consume
    await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
    await prisma.user.update({
      where: { id: challenge.user.id },
      data: { mobileVerified: true, lastLoginAt: new Date(), lastActivityAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });

    const isStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(challenge.user.role);
    const effectiveProfileStatus = isStaff ? 'COMPLETED' : ((challenge.user.profileStatus || 'COMPLETED') as ProfileStatus);
    const effectiveAccessStatus = isStaff
      ? 'ACTIVE'
      : challenge.user.role === 'SCHOOL_COORDINATOR' && challenge.user.school && challenge.user.school.status !== 'APPROVED'
      ? 'PENDING'
      : ((challenge.user.dashboardAccessStatus || 'ACTIVE') as DashboardAccessStatus);
    const effectiveVerificationStatus = (challenge.user.verificationStatus || 'NOT_REQUIRED') as VerificationStatus;

    const token = await signSessionToken(
      {
        userId: challenge.user.id,
        email: challenge.user.email,
        name: challenge.user.name,
        role: challenge.user.role as UserRole,
        schoolId: challenge.user.school?.id || null,
        studentId: challenge.user.studentProfile?.id || null,
        profileStatus: effectiveProfileStatus,
        dashboardAccessStatus: effectiveAccessStatus,
        verificationStatus: effectiveVerificationStatus,
        sessionVersion: challenge.user.sessionVersion,
      },
      SESSION_TTL_JWT
    );

    await writeAuditLog({
      userId: challenge.user.id,
      targetUserId: challenge.user.id,
      targetEmail: challenge.user.email,
      action: 'LOGIN',
      entity: 'User',
      entityId: challenge.user.id,
      details: { method: 'MOBILE_DUAL_OTP', role: challenge.user.role },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const res = NextResponse.json({
      success: true,
      redirectTo: getRoleRedirect(challenge.user.role, effectiveProfileStatus, effectiveAccessStatus),
    });
    return attachSessionCookie(res, token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Mobile OTP error:', err);
    return NextResponse.json({ error: 'Unable to process mobile OTP login.' }, { status: 500 });
  }
}
