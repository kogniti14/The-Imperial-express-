import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import prisma from './prisma';
import { broadcastEvent } from './realtime';
import { flushFirebaseSyncNow } from './firebase-rtdb';
import { ensureDatabaseHydratedFromVault } from './firebase-vault';
import { backupEncryptedDbToSupabase } from './supabase-vault';
import { invalidatePublicWebsiteCache } from './cache-invalidate';
import { evaluateMaintenanceState } from './maintenance';

export const SESSION_COOKIE_NAME = 'ie_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 6; // 6 hours auto-logout for all accounts
export const SESSION_TTL_JWT = '6h';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'EXAM_MANAGER'
  | 'SCHOOL_COORDINATOR'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT';

export const ALL_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'EXAM_MANAGER',
  'SCHOOL_COORDINATOR',
  'TEACHER',
  'STUDENT',
  'PARENT',
];

export const ADMIN_ROLES: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'];
export const STAFF_ROLES: UserRole[] = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'];

export const PLATFORM_MODULES = [
  { key: 'overview', label: 'Analytics Overview' },
  { key: 'students', label: 'Students Directory' },
  { key: 'schools', label: 'Schools & Approval' },
  { key: 'users', label: 'User & Credential Control' },
  { key: 'examinations', label: 'Examinations' },
  { key: 'registrations', label: 'Registrations' },
  { key: 'payments', label: 'Payments & Refunds' },
  { key: 'admit-cards', label: 'Admit Cards' },
  { key: 'attendance', label: 'Attendance Management' },
  { key: 'questions', label: 'Question Bank' },
  { key: 'results', label: 'Results & Rankings' },
  { key: 'certificates', label: 'Certificates (Super Admin Issuance)' },
  { key: 'awards', label: 'Awards & Hall of Fame' },
  { key: 'resources', label: 'Syllabus & Papers' },
  { key: 'announcements', label: 'News & Announcements' },
  { key: 'gallery', label: 'Gallery' },
  { key: 'cms', label: 'Website CMS' },
  { key: 'faqs', label: 'FAQs' },
  { key: 'enquiries', label: 'Contact Enquiries' },
  { key: 'tickets', label: 'Support Tickets' },
  { key: 'notifications', label: 'Email & SMS Logs' },
  { key: 'reports', label: 'Reports & Exports' },
  { key: 'settings', label: 'System Settings' },
  { key: 'database', label: 'Database Explorer' },
  { key: 'audit', label: 'Master Audit Log' },
] as const;

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, string[]> = {
  SUPER_ADMIN: PLATFORM_MODULES.map((m) => m.key),
  ADMIN: [
    'overview', 'students', 'schools', 'examinations', 'registrations',
    'payments', 'admit-cards', 'attendance', 'questions', 'results', 'awards',
    'resources', 'announcements', 'gallery', 'faqs', 'enquiries', 'tickets',
    'notifications', 'reports', 'audit',
  ],
  EXAM_MANAGER: [
    'overview', 'students', 'examinations', 'registrations',
    'admit-cards', 'attendance', 'questions', 'results', 'resources', 'reports',
  ],
  TEACHER: ['overview', 'attendance', 'questions', 'results', 'resources'],
  SCHOOL_COORDINATOR: ['students', 'registrations', 'payments', 'admit-cards', 'attendance', 'results', 'certificates', 'tickets'],
  STUDENT: ['registrations', 'payments', 'admit-cards', 'results', 'certificates', 'resources', 'tickets'],
  PARENT: ['registrations', 'payments', 'admit-cards', 'results', 'certificates'],
};

export type ProfileStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'INCOMPLETE'
  | 'REQUIRES_CORRECTION'
  | 'PENDING_VERIFICATION'
  | 'COMPLETED';

export type DashboardAccessStatus =
  | 'PENDING'
  | 'ACTIVE'
  | 'RESTRICTED'
  | 'SUSPENDED'
  | 'DISABLED';

export type VerificationStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REJECTED';

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  schoolId?: string | null;
  studentId?: string | null;
  profileStatus?: ProfileStatus;
  dashboardAccessStatus?: DashboardAccessStatus;
  verificationStatus?: VerificationStatus;
  sessionVersion?: number;
  impersonated?: boolean;
  impersonatorId?: string | null;
  impersonatorEmail?: string | null;
  impersonatorName?: string | null;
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

export async function signSessionToken(payload: SessionPayload, expiresIn = SESSION_TTL_JWT): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtSecret());
}

export async function signImpersonationToken(payload: SessionPayload): Promise<string> {
  return signSessionToken({ ...payload, impersonated: true }, '30m');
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
      profileStatus: payload.profileStatus ? (String(payload.profileStatus) as ProfileStatus) : 'COMPLETED',
      dashboardAccessStatus: payload.dashboardAccessStatus ? (String(payload.dashboardAccessStatus) as DashboardAccessStatus) : 'ACTIVE',
      verificationStatus: payload.verificationStatus ? (String(payload.verificationStatus) as VerificationStatus) : 'NOT_REQUIRED',
      sessionVersion: payload.sessionVersion !== undefined ? Number(payload.sessionVersion) : 1,
      impersonated: Boolean(payload.impersonated),
      impersonatorId: payload.impersonatorId ? String(payload.impersonatorId) : null,
      impersonatorEmail: payload.impersonatorEmail ? String(payload.impersonatorEmail) : null,
      impersonatorName: payload.impersonatorName ? String(payload.impersonatorName) : null,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export function attachSessionCookie(res: NextResponse, token: string, maxAgeSeconds = SESSION_TTL_SECONDS): NextResponse {
  const isHttpsProd =
    process.env.NODE_ENV === 'production' && (process.env.APP_URL || '').startsWith('https://');
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsProd,
    path: '/',
    maxAge: maxAgeSeconds,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  const isHttpsProd =
    process.env.NODE_ENV === 'production' && (process.env.APP_URL || '').startsWith('https://');
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsProd,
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
  // Enforce immediate Super Admin discipline block / account deactivation & sessionVersion revocation
  // Retry once & self-heal from encrypted Firebase Vault before ever rejecting/clearing a valid cookie!
  let dbUser: {
    isActive: boolean;
    role: string;
    lastActivityAt: Date | null;
    sessionVersion: number;
    profileStatus: string;
    dashboardAccessStatus: string;
    verificationStatus: string;
    accessStatusReason: string | null;
  } | null = null;
  try {
    dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        isActive: true,
        role: true,
        lastActivityAt: true,
        sessionVersion: true,
        profileStatus: true,
        dashboardAccessStatus: true,
        verificationStatus: true,
        accessStatusReason: true,
      },
    });
    if (!dbUser) {
      const hydrated = await ensureDatabaseHydratedFromVault();
      if (hydrated) {
        dbUser = await prisma.user.findUnique({
          where: { id: session.userId },
          select: {
            isActive: true,
            role: true,
            lastActivityAt: true,
            sessionVersion: true,
            profileStatus: true,
            dashboardAccessStatus: true,
            verificationStatus: true,
            accessStatusReason: true,
          },
        });
      }
    }
  } catch {
    // Transient DB lock/restart — NEVER clear cookie or force logout!
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Temporary server restart in progress. Please retry in a moment.' },
        { status: 503 }
      ),
    };
  }
  if (!dbUser) {
    const res = NextResponse.json(
      { error: 'Your session expired because your account record was not found (e.g. fresh deployment database). Please sign in again.' },
      { status: 401 }
    );
    clearSessionCookie(res);
    return { session: null, errorResponse: res };
  }
  if (!dbUser.isActive) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Your account has been blocked or deactivated by the Super Admin. Contact info@theimperialexpress.com.' },
        { status: 403 }
      ),
    };
  }
  if (!session.impersonated && session.sessionVersion !== undefined && dbUser.sessionVersion !== session.sessionVersion) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: 'Your session has expired after a security or password change. Please sign in again.' },
        { status: 401 }
      ),
    };
  }
  // If role changed in DB while token was issued, enforce live DB role on protected endpoints
  if (allowedRoles && !allowedRoles.includes(dbUser.role as UserRole)) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'Your role permissions have changed. Please sign in again.' }, { status: 403 }),
    };
  }
  // Defense-in-depth: block non-SUPER_ADMIN API access during Maintenance Mode / Emergency Lockdown (5s cached)
  if (dbUser.role !== 'SUPER_ADMIN') {
    const maint = await evaluateMaintenanceState();
    if (maint.isLocked) {
      return {
        session: null,
        errorResponse: NextResponse.json(
          { error: 'Website is currently under maintenance. Only authorized Super Admin access is permitted.' },
          { status: 503 }
        ),
      };
    }
  }
  // Throttled live activity tracking (update at most once per minute per user, never during impersonation)
  if (!session.impersonated) {
    const now = Date.now();
    if (!dbUser.lastActivityAt || now - dbUser.lastActivityAt.getTime() > 60_000) {
      prisma.user.update({ where: { id: session.userId }, data: { lastActivityAt: new Date() } }).catch(() => {});
    }
  }
  return {
    session: {
      ...session,
      role: dbUser.role as UserRole,
      profileStatus: (dbUser.profileStatus || 'COMPLETED') as ProfileStatus,
      dashboardAccessStatus: (dbUser.dashboardAccessStatus || 'ACTIVE') as DashboardAccessStatus,
      verificationStatus: (dbUser.verificationStatus || 'NOT_REQUIRED') as VerificationStatus,
    },
    errorResponse: null,
  };
}

/**
 * Blocks access to dashboard/platform APIs when a non-staff user has not completed
 * their mandatory profile OR their dashboard access is Pending/Restricted/Suspended/Disabled.
 * Always verifies live DB status.
 */
export async function requireCompletedProfile(allowedRoles?: UserRole[]) {
  const auth = await requireAuth(allowedRoles);
  if (auth.errorResponse) return auth;
  const s = auth.session;
  const isStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(s.role);
  const roleCompletePath = s.role === 'SCHOOL_COORDINATOR' ? '/school/complete-profile' : '/student/complete-profile';
  if (!isStaff) {
    if (s.dashboardAccessStatus && ['RESTRICTED', 'SUSPENDED', 'DISABLED'].includes(s.dashboardAccessStatus)) {
      return {
        session: null,
        errorResponse: NextResponse.json(
          {
            error: `Your dashboard access is currently ${s.dashboardAccessStatus}. Contact info@theimperialexpress.com.`,
            code: 'ACCESS_RESTRICTED',
            dashboardAccessStatus: s.dashboardAccessStatus,
            redirectTo: roleCompletePath,
          },
          { status: 403 }
        ),
      };
    }
    if ((s.profileStatus && s.profileStatus !== 'COMPLETED') || s.dashboardAccessStatus === 'PENDING') {
      return {
        session: null,
        errorResponse: NextResponse.json(
          {
            error:
              s.dashboardAccessStatus === 'PENDING'
                ? 'Your account is pending verification. Dashboard access will unlock automatically once approved.'
                : 'Please complete your profile before accessing the dashboard.',
            code: s.dashboardAccessStatus === 'PENDING' ? 'PENDING_VERIFICATION' : 'PROFILE_INCOMPLETE',
            profileStatus: s.profileStatus,
            dashboardAccessStatus: s.dashboardAccessStatus,
            redirectTo: roleCompletePath,
          },
          { status: 403 }
        ),
      };
    }
  }
  return auth;
}

export async function requireSuperAdmin() {
  const auth = await requireAuth(['SUPER_ADMIN']);
  if (auth.errorResponse) return auth;
  // Block impersonated sessions from performing Master Super Admin mutations
  if (auth.session.impersonated) {
    return {
      session: null,
      errorResponse: NextResponse.json({ error: 'Exit impersonation mode before accessing Master Super Admin controls.' }, { status: 403 }),
    };
  }
  return auth;
}

export function parseCustomPermissions(raw?: string | null): string[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}

export async function writeAuditLog(params: {
  userId?: string | null;
  targetUserId?: string | null;
  targetEmail?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: string | Record<string, unknown>;
  previousValues?: Record<string, unknown> | string | null;
  newValues?: Record<string, unknown> | string | null;
  status?: 'SUCCESS' | 'FAILED' | 'BLOCKED' | 'INFO';
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  try {
    const serialize = (val: Record<string, unknown> | string | null | undefined) => {
      if (val === null || val === undefined) return null;
      return typeof val === 'string' ? val : JSON.stringify(val);
    };
    await prisma.auditLog.create({
      data: {
        userId: params.userId || null,
        targetUserId: params.targetUserId || null,
        targetEmail: params.targetEmail || null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId || null,
        details: serialize(params.details),
        previousValues: serialize(params.previousValues),
        newValues: serialize(params.newValues),
        status: params.status || 'SUCCESS',
        ipAddress: params.ipAddress || null,
        userAgent: params.userAgent ? params.userAgent.slice(0, 300) : null,
      },
    });
    broadcastEvent({
      type: params.action,
      entity: params.entity,
      summary: `${params.action} on ${params.entity}${params.targetEmail ? ` (${params.targetEmail})` : ''}`,
      status: params.status || 'SUCCESS',
    });
    invalidatePublicWebsiteCache(params.entity);
    // Immediate 0ms real-time cloud flush for all mutations (skip high-frequency login read-only events)
    const isAuthReadEvent =
      params.action === 'LOGIN' ||
      params.action === 'LOGIN_FAILED' ||
      params.action === 'LOGIN_BLOCKED' ||
      params.action === 'LOGOUT';
    if (!isAuthReadEvent) {
      await Promise.allSettled([
        flushFirebaseSyncNow(params.entity, 4500),
        backupEncryptedDbToSupabase('AUTO_SYNC'),
      ]);
    }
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

export function getUserAgent(req: Request): string {
  return req.headers.get('user-agent') || 'unknown';
}
