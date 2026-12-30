import crypto from 'crypto';
import prisma from './prisma';
import {
  hashPassword,
  signSessionToken,
  SESSION_TTL_JWT,
  writeAuditLog,
  type ProfileStatus,
  type UserRole,
} from './auth';
import { getGoogleClientId, getOrCreateAuthSettings, getRoleRedirect } from './auth-helpers';
import { evaluateMaintenanceState } from './maintenance';
import { sendEmailNotification } from './notifications';

export interface VerifiedGoogleProfile {
  googleId: string;
  email: string;
  name: string;
  picture: string | null;
}

/**
 * Verifies a Google ID Token (from either OAuth 2.0 code exchange OR Google Identity Services)
 * directly with Google's official tokeninfo endpoint on the backend.
 */
export async function verifyGoogleIdToken(idToken: string): Promise<{ ok: true; profile: VerifiedGoogleProfile } | { ok: false; error: string }> {
  const clientId = getGoogleClientId();
  if (!idToken || idToken.length < 40) {
    return { ok: false, error: 'Missing or invalid Google identity token.' };
  }

  try {
    const infoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { cache: 'no-store' }
    );
    const profile = await infoRes.json();
    if (!infoRes.ok) {
      return { ok: false, error: 'Google token verification failed. Please try signing in again.' };
    }
    const iss = String(profile.iss || '');
    const validIss = iss === 'https://accounts.google.com' || iss === 'accounts.google.com';
    const validExp = Number(profile.exp || 0) > Math.floor(Date.now() / 1000);
    const validAud = String(profile.aud || '') === clientId;
    const emailVerified = String(profile.email_verified) === 'true';

    if (!validIss || !validExp || !validAud || !emailVerified || !profile.email || !profile.sub) {
      return { ok: false, error: 'Google account could not be verified for THE IMPERIAL EXPRESS.' };
    }

    const verifiedEmail = String(profile.email).toLowerCase().trim();
    return {
      ok: true,
      profile: {
        googleId: String(profile.sub),
        email: verifiedEmail,
        name: String(profile.name || verifiedEmail.split('@')[0]).trim(),
        picture: profile.picture ? String(profile.picture) : null,
      },
    };
  } catch {
    return { ok: false, error: 'Unable to contact Google verification service. Please retry.' };
  }
}

/**
 * Shared safe sign-in / first-time account creation logic for Google Sign-In.
 * - Matches strictly by googleId OR verified email (never by name/mobile).
 * - Never creates duplicate accounts.
 * - First-time Google users get profileStatus = NOT_STARTED (NO fake placeholder StudentProfile!)
 *   and are redirected directly to /complete-profile while staying authenticated.
 */
export async function completeGoogleSignIn(params: {
  profile: VerifiedGoogleProfile;
  portalHint: 'STUDENT' | 'SCHOOL';
  method: 'GOOGLE_GIS' | 'GOOGLE_OAUTH';
  ip: string;
  ua: string;
}): Promise<
  | { ok: true; token: string; redirectTo: string; isNewAccount: boolean; user: { id: string; name: string; email: string; role: string; profileStatus: ProfileStatus } }
  | { ok: false; status: number; error: string }
> {
  const { profile, portalHint, method, ip, ua } = params;
  const settings = await getOrCreateAuthSettings();

  if (!settings.googleLoginEnabled) {
    return { ok: false, status: 403, error: 'Google Sign-In is currently disabled by the Super Admin.' };
  }

  let user = await prisma.user.findFirst({
    where: {
      OR: [{ googleId: profile.googleId }, { email: profile.email }],
    },
    include: {
      school: { select: { id: true, status: true } },
      studentProfile: { select: { id: true, studentUid: true } },
    },
  });

  let isNewAccount = false;

  if (user) {
    if (!user.isActive) {
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'LOGIN_BLOCKED',
        entity: 'User',
        entityId: user.id,
        details: { method, reason: 'ACCOUNT_BLOCKED' },
        status: 'BLOCKED',
        ipAddress: ip,
        userAgent: ua,
      });
      return { ok: false, status: 403, error: 'Your account has been blocked by the Super Admin.' };
    }

    if (user.role !== 'SUPER_ADMIN') {
      const maint = await evaluateMaintenanceState();
      if (maint.isLocked) {
        return {
          ok: false,
          status: 503,
          error: 'Website is currently under scheduled maintenance. Only Super Admin access is permitted.',
        };
      }
    }

    // Strict portal-to-role isolation: NEVER allow cross-role login or role switching via Google OAuth!
    const isExistingStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role);
    if (!isExistingStaff) {
      if (portalHint === 'SCHOOL' && user.role !== 'SCHOOL_COORDINATOR') {
        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'LOGIN_BLOCKED',
          entity: 'User',
          entityId: user.id,
          details: { method, reason: 'WRONG_PORTAL_STUDENT_ON_SCHOOL', storedRole: user.role },
          status: 'BLOCKED',
          ipAddress: ip,
          userAgent: ua,
        });
        return {
          ok: false,
          status: 403,
          error: 'This Google account is registered as a Student Account. Please sign in through Student Login.',
        };
      }
      if (portalHint === 'STUDENT' && user.role === 'SCHOOL_COORDINATOR') {
        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'LOGIN_BLOCKED',
          entity: 'User',
          entityId: user.id,
          details: { method, reason: 'WRONG_PORTAL_SCHOOL_ON_STUDENT', storedRole: user.role },
          status: 'BLOCKED',
          ipAddress: ip,
          userAgent: ua,
        });
        return {
          ok: false,
          status: 403,
          error: 'This Google account is registered as a School Account. Please sign in through School Login.',
        };
      }
    }

    // Securely link Google ID while preserving existing role, IDs, records, and profileStatus!
    await prisma.user.update({
      where: { id: user.id },
      data: {
        googleId: user.googleId || profile.googleId,
        emailVerified: true,
        authProvider: user.authProvider === 'EMAIL' ? 'LINKED' : user.authProvider,
        avatarUrl: user.avatarUrl || profile.picture,
        lastLoginAt: new Date(),
        lastActivityAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
  } else {
    const maint = await evaluateMaintenanceState();
    if (maint.isLocked) {
      return {
        ok: false,
        status: 503,
        error: 'Website is currently under scheduled maintenance. New sign-ups are temporarily paused.',
      };
    }
    if (!settings.allowGoogleRegistration) {
      return { ok: false, status: 403, error: 'No existing account matches this Google email. Please register first.' };
    }

    const randomPass = crypto.randomBytes(32).toString('hex');
    const initialRole: UserRole = portalHint === 'SCHOOL' ? 'SCHOOL_COORDINATOR' : 'STUDENT';

    user = await prisma.user.create({
      data: {
        email: profile.email,
        name: profile.name,
        passwordHash: await hashPassword(randomPass),
        role: initialRole,
        isActive: true,
        emailVerified: true,
        googleId: profile.googleId,
        authProvider: 'GOOGLE',
        avatarUrl: profile.picture,
        profileStatus: 'NOT_STARTED',
        dashboardAccessStatus: 'PENDING',
        verificationStatus: portalHint === 'SCHOOL' ? 'PENDING' : 'NOT_REQUIRED',
        selectedAccountType: portalHint,
        lastLoginAt: new Date(),
        lastActivityAt: new Date(),
      },
      include: {
        school: { select: { id: true, status: true } },
        studentProfile: { select: { id: true, studentUid: true } },
      },
    });
    isNewAccount = true;

    await sendEmailNotification({
      to: profile.email,
      subject: 'Welcome to THE IMPERIAL EXPRESS – Account Created Successfully',
      message: `Dear ${profile.name},\n\nYour account on THE IMPERIAL EXPRESS has been created successfully using Google Sign-In.\n\nPlease complete your mandatory account profile to unlock full access to THE IMPERIAL EXPRESS portal.\n\nWebsite: https://theimperialexpress.com\nSupport: info@theimperialexpress.com`,
    }).catch(() => {});

    await writeAuditLog({
      userId: user.id,
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'GOOGLE_ACCOUNT_CREATED',
      entity: 'User',
      entityId: user.id,
      details: { method, role: initialRole, profileStatus: 'NOT_STARTED' },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });
  }

  const isStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role);
  const effectiveProfileStatus = isStaff ? 'COMPLETED' : ((user.profileStatus || 'COMPLETED') as ProfileStatus);
  const effectiveAccessStatus = isStaff
    ? 'ACTIVE'
    : effectiveProfileStatus !== 'COMPLETED'
    ? 'PENDING'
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
    details: { method, role: user.role, isNewAccount, profileStatus: effectiveProfileStatus, dashboardAccessStatus: effectiveAccessStatus },
    status: 'SUCCESS',
    ipAddress: ip,
    userAgent: ua,
  });

  const redirectTo = getRoleRedirect(user.role, effectiveProfileStatus, effectiveAccessStatus);

  return {
    ok: true,
    token,
    redirectTo,
    isNewAccount,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      profileStatus: effectiveProfileStatus,
    },
  };
}
