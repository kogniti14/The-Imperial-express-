import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  hashPassword,
  signSessionToken,
  attachSessionCookie,
  SESSION_TTL_JWT,
  SESSION_TTL_SECONDS,
  writeAuditLog,
  getClientIp,
  getUserAgent,
  type ProfileStatus,
  type UserRole,
} from '@/lib/auth';
import { getOrCreateAuthSettings, getRoleRedirect } from '@/lib/auth-helpers';
import { evaluateMaintenanceState } from '@/lib/maintenance';
import { sendEmailNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams, origin: reqOrigin } = new URL(req.url);
  const origin = process.env.APP_URL?.replace(/\/+$/, '') || reqOrigin;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  const cookieStore = await cookies();
  const portalHint = cookieStore.get('ie_google_oauth_portal')?.value === 'SCHOOL' ? 'SCHOOL' : 'STUDENT';
  const loginBase = portalHint === 'SCHOOL' ? '/login/school' : '/login/student';

  const clearOAuthCookies = (res: NextResponse) => {
    res.cookies.set('ie_google_oauth_state', '', { maxAge: 0, path: '/' });
    res.cookies.set('ie_google_oauth_portal', '', { maxAge: 0, path: '/' });
    return res;
  };

  const failRedirect = (msg: string) =>
    clearOAuthCookies(NextResponse.redirect(`${origin}${loginBase}?error=${encodeURIComponent(msg)}`));

  try {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const savedState = cookieStore.get('ie_google_oauth_state')?.value;

    if (!code || !state || !savedState || state !== savedState) {
      return failRedirect('Google Sign-In state validation failed. Please try again.');
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      return failRedirect('Google OAuth credentials are not configured on the server.');
    }

    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.id_token) {
      return failRedirect('Could not verify your Google sign-in token.');
    }

    // Verify ID token strictly with Google tokeninfo endpoint on the backend
    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenJson.id_token)}`);
    const profile = await infoRes.json();
    if (!infoRes.ok || profile.aud !== clientId || String(profile.email_verified) !== 'true' || !profile.email) {
      return failRedirect('Google account email could not be verified.');
    }

    const googleId = String(profile.sub);
    const verifiedEmail = String(profile.email).toLowerCase().trim();
    const displayName = String(profile.name || verifiedEmail.split('@')[0]).trim();
    const picture = profile.picture ? String(profile.picture) : null;

    // 1. Lookup strictly by googleId OR verified email — NEVER by name or mobile! NEVER create duplicates!
    let user = await prisma.user.findFirst({
      where: {
        OR: [{ googleId }, { email: verifiedEmail }],
      },
      include: {
        school: { select: { id: true, status: true } },
        studentProfile: { select: { id: true, studentUid: true } },
      },
    });

    const settings = await getOrCreateAuthSettings();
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
          details: { method: 'GOOGLE', reason: 'ACCOUNT_BLOCKED' },
          status: 'BLOCKED',
          ipAddress: ip,
          userAgent: ua,
        });
        return failRedirect('Your account has been blocked by the Super Admin.');
      }

      // Enforce Global Maintenance Mode for non-SUPER_ADMIN accounts
      if (user.role !== 'SUPER_ADMIN') {
        const maint = await evaluateMaintenanceState();
        if (maint.isLocked) {
          return failRedirect('Website is currently under scheduled maintenance. Only Super Admin access is permitted.');
        }
      }

      // Link Google ID securely while preserving existing role, IDs, records, and profileStatus!
      await prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: user.googleId || googleId,
          emailVerified: true,
          authProvider: user.authProvider === 'EMAIL' ? 'LINKED' : user.authProvider,
          avatarUrl: user.avatarUrl || picture,
          lastLoginAt: new Date(),
          lastActivityAt: new Date(),
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
    } else {
      const maint = await evaluateMaintenanceState();
      if (maint.isLocked) {
        return failRedirect('Website is currently under scheduled maintenance. New sign-ups are temporarily paused.');
      }
      if (!settings.allowGoogleRegistration) {
        return failRedirect('No existing account matches this Google email. Please register first.');
      }

      // First-time Google Sign-Up: create authenticated User ONLY — NO fake placeholder StudentProfile!
      // NEVER auto-grant Admin/Super Admin privileges!
      const randomPass = crypto.randomBytes(32).toString('hex');
      const initialRole: UserRole = portalHint === 'SCHOOL' ? 'SCHOOL_COORDINATOR' : 'STUDENT';
      user = await prisma.user.create({
        data: {
          email: verifiedEmail,
          name: displayName,
          passwordHash: await hashPassword(randomPass),
          role: initialRole,
          isActive: true,
          emailVerified: true,
          googleId,
          authProvider: 'GOOGLE',
          avatarUrl: picture,
          profileStatus: 'NOT_STARTED',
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
        to: verifiedEmail,
        subject: 'Welcome to THE IMPERIAL EXPRESS – Account Created Successfully',
        message: `Dear ${displayName},\n\nYour account on THE IMPERIAL EXPRESS has been created successfully using Google Sign-In.\n\nPlease complete your mandatory account profile to unlock full access to THE IMPERIAL EXPRESS portal.\n\nWebsite: https://theimperialexpress.com\nSupport: info@theimperialexpress.com`,
      }).catch(() => {});

      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'GOOGLE_ACCOUNT_CREATED',
        entity: 'User',
        entityId: user.id,
        details: { method: 'GOOGLE_OAUTH', role: initialRole, profileStatus: 'NOT_STARTED' },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
    }

    const effectiveProfileStatus = (user.profileStatus || 'COMPLETED') as ProfileStatus;
    const isStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(user.role);

    const token = await signSessionToken(
      {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role as UserRole,
        schoolId: user.school?.id || null,
        studentId: user.studentProfile?.id || null,
        profileStatus: isStaff ? 'COMPLETED' : effectiveProfileStatus,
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
      details: { method: 'GOOGLE_OAUTH', role: user.role, isNewAccount, profileStatus: effectiveProfileStatus },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const redirectTo = isStaff
      ? getRoleRedirect(user.role, 'COMPLETED')
      : effectiveProfileStatus !== 'COMPLETED'
      ? '/complete-profile'
      : user.role === 'SCHOOL_COORDINATOR' && user.school?.status !== 'APPROVED'
      ? '/complete-profile'
      : getRoleRedirect(user.role, effectiveProfileStatus);

    const res = NextResponse.redirect(`${origin}${redirectTo}`);
    clearOAuthCookies(res);
    return attachSessionCookie(res, token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Google callback error:', err);
    return failRedirect('Unable to complete Google Sign-In. Please try again.');
  }
}
