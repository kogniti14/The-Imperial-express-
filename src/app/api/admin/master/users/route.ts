import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  requireSuperAdmin,
  parseCustomPermissions,
  ROLE_DEFAULT_PERMISSIONS,
  type UserRole,
} from '@/lib/auth';

export async function GET(req: Request) {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const roleFilter = (searchParams.get('role') || 'ALL').trim();
    const statusFilter = (searchParams.get('status') || 'ALL').trim();

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        mobile: true,
        name: true,
        role: true,
        isActive: true,
        emailVerified: true,
        mustChangePassword: true,
        mfaEnabled: true,
        customPermissions: true,
        suspendedReason: true,
        failedLoginCount: true,
        lockedUntil: true,
        lastLoginAt: true,
        lastActivityAt: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true,
        studentProfile: {
          select: {
            id: true,
            studentUid: true,
            currentClass: true,
            section: true,
            schoolName: true,
            city: true,
            state: true,
            photoUrl: true,
            _count: { select: { registrations: true, admitCards: true, results: true, certificates: true } },
          },
        },
        school: {
          select: {
            id: true,
            schoolCode: true,
            schoolName: true,
            status: true,
            city: true,
            state: true,
            principalName: true,
            logoUrl: true,
            _count: { select: { students: true, registrations: true, payments: true, teachers: true } },
          },
        },
        _count: {
          select: { tickets: true, auditLogs: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    const mapped = users.map((u) => {
      const customPerms = parseCustomPermissions(u.customPermissions);
      const roleKey = u.role as UserRole;
      const locked = Boolean(u.lockedUntil && new Date(u.lockedUntil) > new Date());
      const accountStatus = !u.isActive
        ? u.suspendedReason?.toLowerCase().includes('suspend')
          ? 'SUSPENDED'
          : 'BLOCKED'
        : locked
        ? 'LOCKED'
        : u.role === 'SCHOOL_COORDINATOR' && u.school?.status === 'PENDING'
        ? 'PENDING_APPROVAL'
        : u.role === 'SCHOOL_COORDINATOR' && u.school?.status === 'REJECTED'
        ? 'REJECTED'
        : 'ACTIVE';

      const loginId = u.studentProfile?.studentUid || u.school?.schoolCode || u.email;
      const username = u.email.split('@')[0];

      return {
        id: u.id,
        fullName: u.name,
        username,
        loginId,
        email: u.email,
        mobile: u.mobile,
        accountType: u.studentProfile
          ? 'Student Scholar'
          : u.school
          ? 'Partner School'
          : ['SUPER_ADMIN', 'ADMIN'].includes(u.role)
          ? 'Council Administrator'
          : u.role === 'EXAM_MANAGER'
          ? 'Examination Manager'
          : u.role === 'TEACHER'
          ? 'Faculty / Evaluator'
          : 'Parent / Guardian',
        role: u.role,
        permissions: customPerms ?? ROLE_DEFAULT_PERMISSIONS[roleKey] ?? [],
        hasCustomPermissions: customPerms !== null,
        isActive: u.isActive,
        accountStatus,
        emailVerified: u.emailVerified,
        mustChangePassword: u.mustChangePassword,
        mfaEnabled: u.mfaEnabled,
        suspendedReason: u.suspendedReason,
        failedLoginCount: u.failedLoginCount,
        lockedUntil: u.lockedUntil,
        lastLoginAt: u.lastLoginAt,
        lastActivityAt: u.lastActivityAt,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        organization: u.school
          ? { type: 'SCHOOL', id: u.school.id, name: u.school.schoolName, code: u.school.schoolCode, status: u.school.status, city: u.school.city, state: u.school.state }
          : u.studentProfile
          ? { type: 'STUDENT_SCHOOL', name: u.studentProfile.schoolName, classLevel: u.studentProfile.currentClass, city: u.studentProfile.city, state: u.studentProfile.state }
          : { type: 'COUNCIL', name: 'THE IMPERIAL EXPRESS' },
        counts: {
          tickets: u._count.tickets,
          auditLogs: u._count.auditLogs,
          registrations: u.studentProfile?._count.registrations ?? u.school?._count.registrations ?? 0,
          documents:
            (u.studentProfile?._count.admitCards ?? 0) +
            (u.studentProfile?._count.certificates ?? 0) +
            (u.studentProfile?.photoUrl ? 1 : 0) +
            (u.school?.logoUrl ? 1 : 0),
        },
        credentialStatus: 'BCRYPT_HASHED',
      };
    });

    const filtered = mapped.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && u.accountStatus !== statusFilter) return false;
      if (search) {
        const hay = `${u.fullName} ${u.email} ${u.username} ${u.loginId} ${u.mobile || ''} ${u.organization?.name || ''} ${u.id}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const summary = {
      total: mapped.length,
      active: mapped.filter((u) => u.accountStatus === 'ACTIVE').length,
      blockedOrSuspended: mapped.filter((u) => !u.isActive).length,
      locked: mapped.filter((u) => u.accountStatus === 'LOCKED').length,
      mfaEnabled: mapped.filter((u) => u.mfaEnabled).length,
      mustChangePassword: mapped.filter((u) => u.mustChangePassword).length,
      byRole: mapped.reduce<Record<string, number>>((acc, u) => {
        acc[u.role] = (acc[u.role] || 0) + 1;
        return acc;
      }, {}),
    };

    return NextResponse.json({ summary, items: filtered });
  } catch (err) {
    console.error('Master users GET error:', err);
    return NextResponse.json({ error: 'Unable to load Master Users directory.' }, { status: 500 });
  }
}
