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
  type UserRole,
} from '@/lib/auth';
import { getOrCreateAuthSettings, getRoleRedirect } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { searchParams, origin: reqOrigin } = new URL(req.url);
  const origin = process.env.APP_URL?.replace(/\/+$/, '') || reqOrigin;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  const failRedirect = (msg: string) => {
    const r = NextResponse.redirect(`${origin}/login/student?error=${encodeURIComponent(msg)}`);
    r.cookies.set('ie_google_oauth_state', '', { maxAge: 0, path: '/' });
    return r;
  };

  try {
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const savedState = (await cookies()).get('ie_google_oauth_state')?.value;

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

    // Verify ID token directly with Google tokeninfo endpoint
    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenJson.id_token)}`);
    const profile = await infoRes.json();
    if (!infoRes.ok || profile.aud !== clientId || String(profile.email_verified) !== 'true' || !profile.email) {
      return failRedirect('Google account email could not be verified.');
    }

    const googleId = String(profile.sub);
    const verifiedEmail = String(profile.email).toLowerCase().trim();
    const displayName = String(profile.name || verifiedEmail.split('@')[0]);
    const picture = profile.picture ? String(profile.picture) : null;

    // 1. Check existing account by googleId OR verified email (NEVER create duplicates!)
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

    if (user) {
      if (!user.isActive) {
        await writeAuditLog({
          userId: user.id, targetUserId: user.id, targetEmail: user.email,
          action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id,
          details: { method: 'GOOGLE', reason: 'ACCOUNT_BLOCKED' },
          status: 'BLOCKED', ipAddress: ip, userAgent: ua,
        });
        return failRedirect('Your account has been blocked by the Super Admin.');
      }
      if (user.role === 'SCHOOL_COORDINATOR' && user.school?.status !== 'APPROVED') {
        return failRedirect('Your school account is pending Super Admin verification & approval.');
      }
      // Securely link Google ID to existing account while preserving role & permissions!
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
      if (!settings.allowGoogleRegistration) {
        return failRedirect('No existing account matches this Google email. Please register first.');
      }
      // Create new STUDENT account only (NEVER auto-grant Admin/Super Admin privileges!)
      const randomPass = crypto.randomBytes(24).toString('hex');
      const year = new Date().getFullYear().toString().slice(-2);
      const randUid = `IE-STU-${year}-${crypto.randomInt(100000, 999999)}`;

      user = await prisma.user.create({
        data: {
          email: verifiedEmail,
          name: displayName,
          passwordHash: await hashPassword(randomPass),
          role: 'STUDENT',
          isActive: true,
          emailVerified: true,
          googleId,
          authProvider: 'GOOGLE',
          avatarUrl: picture,
          lastLoginAt: new Date(),
          lastActivityAt: new Date(),
          studentProfile: {
            create: {
              studentUid: randUid,
              fullName: displayName,
              parentName: 'Update in Profile',
              parentMobile: '0000000000',
              currentClass: '6',
              schoolName: 'Update in Profile',
              city: 'Update City',
              state: 'Update State',
              pinCode: '000000',
            },
          },
        },
        include: {
          school: { select: { id: true, status: true } },
          studentProfile: { select: { id: true, studentUid: true } },
        },
      });
    }

    const token = await signSessionToken(
      {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role as UserRole,
        schoolId: user.school?.id || null,
        studentId: user.studentProfile?.id || null,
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
      details: { method: 'GOOGLE_OAUTH', role: user.role },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const redirectTo = getRoleRedirect(user.role);
    const res = NextResponse.redirect(`${origin}${redirectTo}`);
    res.cookies.set('ie_google_oauth_state', '', { maxAge: 0, path: '/' });
    return attachSessionCookie(res, token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Google callback error:', err);
    return failRedirect('Unable to complete Google Sign-In. Please try again.');
  }
}
