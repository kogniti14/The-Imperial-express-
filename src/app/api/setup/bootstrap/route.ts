import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashPassword, writeAuditLog, getClientIp, getUserAgent, signSessionToken, attachSessionCookie, SESSION_TTL_JWT, SESSION_TTL_SECONDS, checkRateLimit } from '@/lib/auth';
import { ensureDatabaseHydratedFromVault } from '@/lib/firebase-vault';

export const dynamic = 'force-dynamic';

const setupSchema = z.object({
  name: z.string().min(2, 'Enter your full name').default('Super Administrator'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  confirmPassword: z.string().optional(),
});

export async function GET() {
  try {
    await ensureDatabaseHydratedFromVault();
    const userCount = await prisma.user.count();
    return NextResponse.json({ needsSetup: userCount === 0, userCount });
  } catch (err) {
    return NextResponse.json(
      { needsSetup: false, error: err instanceof Error ? err.message : 'Database check failed' },
      { status: 500 }
    );
  }
}

/**
 * Industry-standard one-time initial setup endpoint.
 * Strictly ONLY works when the database has ZERO users (userCount === 0).
 * Permanently locked (HTTP 403) once any user exists.
 */
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    if (!checkRateLimit(`setup:${ip}`, 10, 60_000)) {
      return NextResponse.json({ error: 'Too many setup attempts. Please wait a minute.' }, { status: 429 });
    }

    await ensureDatabaseHydratedFromVault();
    const preCount = await prisma.user.count();
    if (preCount > 0) {
      return NextResponse.json(
        { error: 'Initial setup is already completed and permanently locked. Please sign in at /login.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input.' }, { status: 400 });
    }
    if (parsed.data.confirmPassword !== undefined && parsed.data.password !== parsed.data.confirmPassword) {
      return NextResponse.json({ error: 'Passwords do not match.' }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const passwordHash = await hashPassword(parsed.data.password);

    // Atomic check-and-create inside a transaction to prevent concurrent race conditions
    const user = await prisma.$transaction(async (tx) => {
      const count = await tx.user.count();
      if (count > 0) return null;
      return tx.user.create({
        data: {
          name: parsed.data.name.trim(),
          email,
          passwordHash,
          role: 'SUPER_ADMIN',
          isActive: true,
          emailVerified: true,
          sessionVersion: 1,
        },
        select: { id: true, email: true, name: true, role: true, sessionVersion: true },
      });
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Initial setup is already completed and permanently locked. Please sign in at /login.' },
        { status: 403 }
      );
    }

    await writeAuditLog({
      userId: user.id,
      targetUserId: user.id,
      targetEmail: user.email,
      action: 'INITIAL_SUPER_ADMIN_CREATED',
      entity: 'User',
      entityId: user.id,
      details: { via: 'first-time-setup-wizard' },
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    const token = await signSessionToken(
      {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: 'SUPER_ADMIN',
        schoolId: null,
        studentId: null,
        sessionVersion: user.sessionVersion,
      },
      SESSION_TTL_JWT
    );

    const res = NextResponse.json({
      success: true,
      message: 'Super Admin account created! Redirecting to your dashboard…',
      redirectTo: '/admin',
    });
    return attachSessionCookie(res, token, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Setup bootstrap error:', err);
    return NextResponse.json({ error: 'Unable to complete initial setup.' }, { status: 500 });
  }
}
