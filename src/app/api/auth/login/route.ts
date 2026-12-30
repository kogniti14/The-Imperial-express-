import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  verifyPassword,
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
import { verifyTotpCode } from '@/lib/totp';
import { getOrCreateAuthSettings, getRoleRedirect } from '@/lib/auth-helpers';
import { evaluateMaintenanceState } from '@/lib/maintenance';
import { ensureDatabaseHydratedFromVault } from '@/lib/firebase-vault';

const loginSchema = z.object({
  identifier: z.string().min(3, 'Enter your registered email or mobile number'),
  password: z.string().min(4, 'Enter your password'),
  totpCode: z.string().optional(),
  rememberMe: z.boolean().optional().default(true),
  portal: z.enum(['student', 'school', 'admin', 'any']).optional().default('any'),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const ua = getUserAgent(req);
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

    const authSettings = await getOrCreateAuthSettings();
    if (!authSettings.emailLoginEnabled && parsed.data.portal !== 'admin') {
      return NextResponse.json({ error: 'Email & password login is currently disabled by the administrator.' }, { status: 403 });
    }

    const identifier = parsed.data.identifier.trim();
    const idLower = identifier.toLowerCase();
    const idUpper = identifier.toUpperCase();
    const digitsOnly = identifier.replace(/\D/g, '');

    if (!checkRateLimit(`login-id:${ip}:${idLower}`, 12, 60_000)) {
      return NextResponse.json(
        { error: 'Too many attempts for this account. Please wait a minute and try again.' },
        { status: 429 }
      );
    }

    // Ensure wiped containers self-heal from encrypted Firebase Vault before looking up accounts
    await ensureDatabaseHydratedFromVault();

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
      await writeAuditLog({
        targetEmail: idLower,
        action: 'LOGIN_FAILED',
        entity: 'User',
        details: { reason: 'ACCOUNT_NOT_FOUND', portal: parsed.data.portal },
        status: 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ error: 'Invalid email, mobile, Student ID, or password.' }, { status: 401 });
    }

    if (!user.isActive) {
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'LOGIN_BLOCKED',
        entity: 'User',
        entityId: user.id,
        details: { reason: user.suspendedReason || 'ACCOUNT_DEACTIVATED', portal: parsed.data.portal },
        status: 'BLOCKED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { error: 'Your account has been blocked by the Super Admin. Please contact info@theimperialexpress.com.' },
        { status: 403 }
      );
    }

    // Enforce Global Maintenance Mode / Emergency Lockdown: ONLY SUPER_ADMIN may sign in!
    if (user.role !== 'SUPER_ADMIN') {
      const maint = await evaluateMaintenanceState();
      if (maint.isLocked) {
        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'LOGIN_BLOCKED',
          entity: 'MaintenanceConfig',
          details: { reason: maint.emergencyLockdown ? 'EMERGENCY_LOCKDOWN' : 'MAINTENANCE_MODE' },
          status: 'BLOCKED',
          ipAddress: ip,
          userAgent: ua,
        });
        return NextResponse.json(
          { error: maint.emergencyLockdown ? 'Website is in Emergency Lockdown. Only Super Admin access is permitted.' : 'Website is currently under scheduled maintenance. Please try again after maintenance completes.' },
          { status: 503 }
        );
      }
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'LOGIN_BLOCKED',
        entity: 'User',
        entityId: user.id,
        details: { reason: 'TEMPORARY_LOCKOUT', lockedUntil: user.lockedUntil.toISOString() },
        status: 'BLOCKED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { error: 'Account temporarily locked due to repeated failed attempts. Try again shortly.' },
        { status: 423 }
      );
    }

    const ok = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!ok) {
      const fails = user.failedLoginCount + 1;
      const lockedUntil = fails >= 8 ? new Date(Date.now() + 10 * 60_000) : null;
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: fails, lockedUntil },
      });
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'LOGIN_FAILED',
        entity: 'User',
        entityId: user.id,
        details: { reason: 'INVALID_PASSWORD', failedLoginCount: fails, locked: Boolean(lockedUntil), portal: parsed.data.portal },
        status: 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ error: 'Invalid email/mobile or password.' }, { status: 401 });
    }

    // Strictly block rejected/suspended school accounts on ALL portals.
    // Pending/incomplete schools may sign in ONLY to their read-only /school/complete-profile verification screen (never /school dashboard).
    if (user.role === 'SCHOOL_COORDINATOR' && user.school && ['REJECTED', 'SUSPENDED'].includes(user.school.status)) {
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'LOGIN_BLOCKED',
        entity: 'School',
        entityId: user.school.id,
        details: { reason: `SCHOOL_STATUS_${user.school.status}` },
        status: 'BLOCKED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        {
          error:
            user.school.status === 'REJECTED'
              ? 'Your school registration was rejected by the Super Admin. Please contact info@theimperialexpress.com.'
              : 'Your school account has been suspended by the Super Admin. Please contact info@theimperialexpress.com.',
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

    // Real RFC 6238 TOTP MFA enforcement (when enabled on the account)
    if (user.mfaEnabled && user.mfaSecret) {
      const code = (parsed.data.totpCode || '').trim();
      if (!code) {
        return NextResponse.json({
          mfaRequired: true,
          message: 'Two-factor authentication is enabled. Enter the 6-digit code from your authenticator app.',
        });
      }
      if (!verifyTotpCode(user.mfaSecret, code, 1)) {
        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'MFA_FAILED',
          entity: 'User',
          entityId: user.id,
          details: { portal: parsed.data.portal },
          status: 'FAILED',
          ipAddress: ip,
          userAgent: ua,
        });
        return NextResponse.json({ error: 'Invalid 6-digit authenticator code.', mfaRequired: true }, { status: 401 });
      }
    }

    const now = new Date();
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: now, lastActivityAt: now },
    });

    const remember = Boolean(parsed.data.rememberMe);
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
      details: { portal: parsed.data.portal, method: 'EMAIL_PASSWORD', rememberMe: remember, role: user.role, mfaVerified: Boolean(user.mfaEnabled) },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const baseRedirect = getRoleRedirect(user.role, effectiveProfileStatus, effectiveAccessStatus);
    const redirectTo = user.mustChangePassword ? '/change-password' : baseRedirect;

    const res = NextResponse.json({
      success: true,
      mustChangePassword: Boolean(user.mustChangePassword),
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
        verificationStatus: effectiveVerificationStatus,
        schoolId: user.school?.id || null,
        studentId: user.studentProfile?.id || null,
      },
      redirectTo,
    });

    return attachSessionCookie(res, token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Unable to process login right now.' }, { status: 500 });
  }
}
