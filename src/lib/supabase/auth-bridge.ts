import crypto from 'crypto';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import prisma from '@/lib/prisma';
import { hashPassword, signSessionToken, type UserRole } from '@/lib/auth';

export function getDashboardPathForRole(role: string): string {
  switch (role) {
    case 'SUPER_ADMIN':
    case 'ADMIN':
    case 'EXAM_MANAGER':
    case 'TEACHER':
      return '/admin';
    case 'SCHOOL_COORDINATOR':
      return '/school';
    default:
      return '/student';
  }
}

/**
 * Links a server-verified Supabase Auth user to our existing Prisma User record by verified email.
 *
 * Non-negotiable security rules:
 *  - NEVER reads `user_metadata` for roles or permissions!
 *  - NEVER auto-grants SUPER_ADMIN / ADMIN / EXAM_MANAGER / TEACHER roles via Supabase signup.
 *  - Preserves existing roles, permissions, and account block status (`isActive`).
 *  - Does NOT create duplicate user accounts when email matches.
 */
export async function resolveOrLinkPrismaUserFromSupabase(
  sbUser: SupabaseUser,
  options?: { allowCreateStudent?: boolean }
): Promise<
  | { ok: true; user: { id: string; email: string; name: string; role: UserRole; schoolId: string | null; studentId: string | null; sessionVersion: number }; token: string }
  | { ok: false; status: number; error: string }
> {
  const email = sbUser.email?.trim().toLowerCase();
  if (!email) {
    return { ok: false, status: 400, error: 'Verified email address is required from Supabase Auth.' };
  }
  if (!sbUser.email_confirmed_at) {
    return { ok: false, status: 403, error: 'Please verify your email address before signing in.' };
  }

  let dbUser = await prisma.user.findUnique({
    where: { email },
    include: {
      school: { select: { id: true, status: true } },
      studentProfile: { select: { id: true } },
    },
  });

  if (!dbUser) {
    if (!options?.allowCreateStudent) {
      return {
        ok: false,
        status: 404,
        error: 'No matching account found. Please register first or contact info@theimperialexpress.com.',
      };
    }
    const displayName =
      (typeof sbUser.user_metadata?.full_name === 'string' && sbUser.user_metadata.full_name.trim()) ||
      email.split('@')[0];
    // New accounts created via self-service Auth ALWAYS receive lowest-privilege STUDENT role.
    dbUser = await prisma.user.create({
      data: {
        email,
        name: displayName.slice(0, 100),
        passwordHash: await hashPassword(crypto.randomBytes(24).toString('base64url')),
        role: 'STUDENT',
        isActive: true,
        emailVerified: true,
        authProvider: 'LINKED',
      },
      include: {
        school: { select: { id: true, status: true } },
        studentProfile: { select: { id: true } },
      },
    });
  }

  if (!dbUser.isActive) {
    return {
      ok: false,
      status: 403,
      error: 'Your account has been blocked or deactivated by the Super Admin. Contact info@theimperialexpress.com.',
    };
  }

  await prisma.user.update({
    where: { id: dbUser.id },
    data: { lastLoginAt: new Date(), lastActivityAt: new Date(), emailVerified: true },
  }).catch(() => {});

  const role = dbUser.role as UserRole;
  const schoolId = dbUser.school?.id || null;
  const studentId = dbUser.studentProfile?.id || null;

  const token = await signSessionToken({
    userId: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    role,
    schoolId,
    studentId,
    sessionVersion: dbUser.sessionVersion,
  });

  return {
    ok: true,
    user: {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role,
      schoolId,
      studentId,
      sessionVersion: dbUser.sessionVersion,
    },
    token,
  };
}
