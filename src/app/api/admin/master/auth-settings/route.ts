import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { getOrCreateAuthSettings, getAuthProviderEnvStatus } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const [settings, authLogs, failedLogins, otpChallenges] = await Promise.all([
    getOrCreateAuthSettings(),
    prisma.auditLog.findMany({
      where: {
        action: {
          in: [
            'LOGIN', 'LOGIN_FAILED', 'LOGIN_BLOCKED', 'LOGOUT', 'MFA_FAILED',
            'MOBILE_OTP_SENT', 'MOBILE_OTP_UNREGISTERED',
            'PASSWORD_RESET_LINK_REQUESTED', 'PASSWORD_RESET_COMPLETED', 'PASSWORD_RESET_VIA_OTP',
          ],
        },
      },
      include: { user: { select: { name: true, email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.auditLog.count({ where: { action: 'LOGIN_FAILED' } }),
    prisma.otpChallenge.findMany({
      include: { user: { select: { name: true, email: true, mobile: true } } },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
  ]);

  return NextResponse.json({
    settings,
    providers: getAuthProviderEnvStatus(),
    stats: {
      failedLogins,
      otpChallenges: otpChallenges.length,
    },
    authLogs,
    otpChallenges: otpChallenges.map((c) => ({
      id: c.id,
      purpose: c.purpose,
      userName: c.user.name,
      userEmail: c.user.email,
      smsStatus: c.smsStatus,
      emailStatus: c.emailStatus,
      resendCount: c.resendCount,
      attempts: c.attempts,
      consumed: Boolean(c.consumedAt),
      expiresAt: c.expiresAt,
      createdAt: c.createdAt,
    })),
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const current = await getOrCreateAuthSettings();

    const updated = await prisma.authSettings.update({
      where: { id: 'default' },
      data: {
        emailLoginEnabled: body.emailLoginEnabled !== undefined ? Boolean(body.emailLoginEnabled) : current.emailLoginEnabled,
        googleLoginEnabled: body.googleLoginEnabled !== undefined ? Boolean(body.googleLoginEnabled) : current.googleLoginEnabled,
        mobileOtpEnabled: body.mobileOtpEnabled !== undefined ? Boolean(body.mobileOtpEnabled) : current.mobileOtpEnabled,
        forgotPasswordEnabled: body.forgotPasswordEnabled !== undefined ? Boolean(body.forgotPasswordEnabled) : current.forgotPasswordEnabled,
        allowGoogleRegistration: body.allowGoogleRegistration !== undefined ? Boolean(body.allowGoogleRegistration) : current.allowGoogleRegistration,
        otpExpiryMinutes: Math.min(30, Math.max(2, Number(body.otpExpiryMinutes || current.otpExpiryMinutes))),
        otpMaxResends: Math.min(10, Math.max(1, Number(body.otpMaxResends || current.otpMaxResends))),
        resetTokenExpiryMinutes: Math.min(120, Math.max(5, Number(body.resetTokenExpiryMinutes || current.resetTokenExpiryMinutes))),
        smsProvider: ['NONE', 'MSG91', 'TWILIO'].includes(body.smsProvider) ? body.smsProvider : current.smsProvider,
        emailProvider: ['SMTP', 'RESEND'].includes(body.emailProvider) ? body.emailProvider : current.emailProvider,
        updatedById: session.userId,
      },
    });

    await writeAuditLog({
      userId: session.userId,
      action: 'AUTH_SETTINGS_UPDATED',
      entity: 'AuthSettings',
      entityId: 'default',
      previousValues: {
        emailLoginEnabled: current.emailLoginEnabled,
        googleLoginEnabled: current.googleLoginEnabled,
        mobileOtpEnabled: current.mobileOtpEnabled,
        forgotPasswordEnabled: current.forgotPasswordEnabled,
        smsProvider: current.smsProvider,
        emailProvider: current.emailProvider,
      },
      newValues: {
        emailLoginEnabled: updated.emailLoginEnabled,
        googleLoginEnabled: updated.googleLoginEnabled,
        mobileOtpEnabled: updated.mobileOtpEnabled,
        forgotPasswordEnabled: updated.forgotPasswordEnabled,
        smsProvider: updated.smsProvider,
        emailProvider: updated.emailProvider,
      },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({ success: true, settings: updated, message: 'Authentication & Security settings saved.' });
  } catch (err) {
    console.error('Auth settings POST error:', err);
    return NextResponse.json({ error: 'Unable to update authentication settings.' }, { status: 500 });
  }
}
