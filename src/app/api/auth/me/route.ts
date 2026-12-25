import { NextResponse } from 'next/server';
import { getSession, parseCustomPermissions, ROLE_DEFAULT_PERMISSIONS, type UserRole } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { ensureDatabaseHydratedFromVault } from '@/lib/firebase-vault';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
};

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { headers: NO_STORE_HEADERS });
  }
  let user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      name: true,
      email: true,
      mobile: true,
      role: true,
      isActive: true,
      mustChangePassword: true,
      mfaEnabled: true,
      customPermissions: true,
      lastLoginAt: true,
      lastActivityAt: true,
      studentProfile: { select: { id: true, studentUid: true, currentClass: true, schoolName: true } },
      school: { select: { id: true, schoolCode: true, schoolName: true, status: true } },
    },
  });
  if (!user) {
    const hydrated = await ensureDatabaseHydratedFromVault();
    if (hydrated) {
      user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          name: true,
          email: true,
          mobile: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          mfaEnabled: true,
          customPermissions: true,
          lastLoginAt: true,
          lastActivityAt: true,
          studentProfile: { select: { id: true, studentUid: true, currentClass: true, schoolName: true } },
          school: { select: { id: true, schoolCode: true, schoolName: true, status: true } },
        },
      });
    }
  }
  if (!user || (!user.isActive && !session.impersonated)) {
    return NextResponse.json({ authenticated: false, user: null }, { headers: NO_STORE_HEADERS });
  }
  const customPerms = parseCustomPermissions(user.customPermissions);
  const roleKey = user.role as UserRole;
  return NextResponse.json(
    {
      authenticated: true,
      impersonated: Boolean(session.impersonated),
      impersonatorEmail: session.impersonatorEmail || null,
      impersonatorName: session.impersonatorName || null,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
        mfaEnabled: Boolean(user.mfaEnabled),
        permissions: customPerms ?? ROLE_DEFAULT_PERMISSIONS[roleKey] ?? [],
        lastLoginAt: user.lastLoginAt,
        lastActivityAt: user.lastActivityAt,
        studentProfile: user.studentProfile,
        school: user.school,
      },
    },
    { headers: NO_STORE_HEADERS }
  );
}
