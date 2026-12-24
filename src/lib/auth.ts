import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import prisma from './prisma';

export const SESSION_COOKIE_NAME = 'ie_session';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'EXAM_MANAGER'
  | 'SCHOOL_COORDINATOR'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT';

export const ADMIN_ROLES: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'];
export const STAFF_ROLES: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'];

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  schoolId?: string | null;
  studentId?: string | null;
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || 'imperial-express-dev-fallback-secret-change-in-production';
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.userId || !payload.email || !payload.role) return null;
    return {
      userId: String(payload.userId),
      email: String(payload.email),
      name: String(payload.name || ''),
      role: String(payload.role) as UserRole,
      schoolId: payload.schoolId ? String(payload.schoolId) : null,
      studentId: payload.studentId ? String(payload.studentId) : null,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export function attachSessionCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}

export async function requireAuth(allowedRoles?: UserRole[]): Promise<
  | { session: SessionPayload; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const session = await getSession();
  if (!session) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'Authentication required. Please sign in.' }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'You do not have permission to perform this action.' }, { status: 403 }),
    };
  }
  // Enforce immediate Super Admin discipline block / account deactivation
  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { isActive: true, role: true },
  });
  if (!dbUser || !dbUser.isActive) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Your account has been blocked or deactivated by the Super Admin. Contact info@theimperialexpress.com.' },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export async function writeAuditLog(params: {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: string | Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId || null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId || null,
        details:
          typeof params.details === 'string'
            ? params.details
            : params.details
            ? JSON.stringify(params.details)
            : null,
        ipAddress: params.ipAddress || null,
      },
    });
  } catch {
    // Non-blocking audit logging
  }
}

// Lightweight in-memory sliding window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, limit = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) {
    return false;
  }
  bucket.count += 1;
  return true;
}

export function getClientIp(req: Request): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  );
}
