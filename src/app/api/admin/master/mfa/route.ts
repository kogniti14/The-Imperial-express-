import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, verifyPassword, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { generateTotpSecret, buildOtpAuthUri, verifyTotpCode } from '@/lib/totp';

export async function GET() {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, mfaEnabled: true, lastLoginAt: true, lastActivityAt: true },
  });
  return NextResponse.json({
    mfaEnabled: Boolean(user?.mfaEnabled),
    email: user?.email,
    lastLoginAt: user?.lastLoginAt,
    lastActivityAt: user?.lastActivityAt,
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, email: true, passwordHash: true, mfaEnabled: true, mfaSecret: true },
    });
    if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });

    if (action === 'setup') {
      const secret = generateTotpSecret();
      const otpAuthUri = buildOtpAuthUri(user.email, secret, 'THE IMPERIAL EXPRESS');
      const qrDataUrl = await QRCode.toDataURL(otpAuthUri, { width: 220, margin: 1 });
      await prisma.user.update({
        where: { id: user.id },
        data: { mfaSecret: secret, mfaEnabled: false },
      });
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'MFA_SETUP_INITIATED',
        entity: 'User',
        entityId: user.id,
        status: 'INFO',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, secret, qrDataUrl });
    }

    if (action === 'enable') {
      const code = String(body.code || '').trim();
      if (!user.mfaSecret) {
        return NextResponse.json({ error: 'Initiate MFA setup first to generate a secret key.' }, { status: 400 });
      }
      if (!verifyTotpCode(user.mfaSecret, code, 1)) {
        await writeAuditLog({
          userId: user.id,
          targetUserId: user.id,
          targetEmail: user.email,
          action: 'MFA_FAILED',
          entity: 'User',
          entityId: user.id,
          details: { phase: 'ENABLE_VERIFICATION' },
          status: 'FAILED',
          ipAddress: ip,
          userAgent: ua,
        });
        return NextResponse.json({ error: 'Invalid 6-digit code. Check your authenticator app time and try again.' }, { status: 400 });
      }
      await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'MFA_ENABLED',
        entity: 'User',
        entityId: user.id,
        previousValues: { mfaEnabled: false },
        newValues: { mfaEnabled: true },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Two-factor authentication (TOTP) is now enabled!' });
    }

    if (action === 'disable') {
      const password = String(body.password || '');
      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 });
      }
      await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: false, mfaSecret: null } });
      await writeAuditLog({
        userId: user.id,
        targetUserId: user.id,
        targetEmail: user.email,
        action: 'MFA_DISABLED',
        entity: 'User',
        entityId: user.id,
        previousValues: { mfaEnabled: true },
        newValues: { mfaEnabled: false },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Two-factor authentication disabled.' });
    }

    return NextResponse.json({ error: 'Unsupported MFA action.' }, { status: 400 });
  } catch (err) {
    console.error('MFA POST error:', err);
    return NextResponse.json({ error: 'Unable to update MFA settings.' }, { status: 500 });
  }
}
