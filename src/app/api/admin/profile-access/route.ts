import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const view = sp.get('view');
  const targetUserId = sp.get('userId');

  if (view === 'history' && targetUserId) {
    const logs = await prisma.auditLog.findMany({
      where: {
        OR: [{ targetUserId }, { entity: 'User', entityId: targetUserId }],
      },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
    return NextResponse.json({ history: logs });
  }

  const q = (sp.get('q') || '').trim().toLowerCase();
  const roleFilter = (sp.get('role') || '').trim().toUpperCase();
  const profileFilter = (sp.get('profileStatus') || '').trim().toUpperCase();
  const accessFilter = (sp.get('dashboardAccessStatus') || '').trim().toUpperCase();
  const verifyFilter = (sp.get('verificationStatus') || '').trim().toUpperCase();

  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      mobile: true,
      role: true,
      isActive: true,
      authProvider: true,
      selectedAccountType: true,
      profileStatus: true,
      dashboardAccessStatus: true,
      verificationStatus: true,
      accessStatusReason: true,
      profileCompletedAt: true,
      lastLoginAt: true,
      createdAt: true,
      studentProfile: {
        select: {
          id: true,
          studentUid: true,
          fullName: true,
          currentClass: true,
          schoolName: true,
          parentMobile: true,
          city: true,
          state: true,
        },
      },
      school: {
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          udiseCode: true,
          status: true,
          logoStatus: true,
          city: true,
          state: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });

  const flaggedUsers = users.map((u) => {
    const isStaff = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(u.role);
    const roleMismatch =
      !isStaff &&
      ((u.role === 'SCHOOL_COORDINATOR' && Boolean(u.studentProfile) && !u.school) ||
        (['STUDENT', 'PARENT'].includes(u.role) && Boolean(u.school) && !u.studentProfile) ||
        (u.selectedAccountType === 'SCHOOL' && ['STUDENT', 'PARENT'].includes(u.role)) ||
        (u.selectedAccountType === 'STUDENT' && u.role === 'SCHOOL_COORDINATOR'));
    return { ...u, roleMismatch };
  });

  const summary = {
    total: flaggedUsers.length,
    completed: flaggedUsers.filter((u) => u.profileStatus === 'COMPLETED').length,
    incomplete: flaggedUsers.filter((u) => u.profileStatus !== 'COMPLETED').length,
    pendingVerification: flaggedUsers.filter((u) => u.verificationStatus === 'PENDING' || u.school?.status === 'PENDING').length,
    activeAccess: flaggedUsers.filter((u) => u.isActive && u.dashboardAccessStatus === 'ACTIVE').length,
    restrictedOrSuspended: flaggedUsers.filter((u) => !u.isActive || ['RESTRICTED', 'SUSPENDED', 'DISABLED'].includes(u.dashboardAccessStatus)).length,
    roleMismatch: flaggedUsers.filter((u) => u.roleMismatch).length,
  };

  let filtered = flaggedUsers;
  if (q) {
    filtered = filtered.filter((u) =>
      [
        u.name,
        u.email,
        u.mobile,
        u.studentProfile?.studentUid,
        u.studentProfile?.fullName,
        u.school?.schoolCode,
        u.school?.schoolName,
        u.school?.udiseCode,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }
  if (roleFilter) filtered = filtered.filter((u) => u.role === roleFilter);
  if (profileFilter) filtered = filtered.filter((u) => u.profileStatus === profileFilter);
  if (accessFilter) filtered = filtered.filter((u) => u.dashboardAccessStatus === accessFilter);
  if (verifyFilter) filtered = filtered.filter((u) => u.verificationStatus === verifyFilter);

  return NextResponse.json({ summary, users: filtered });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '').toUpperCase();

    if (action === 'BULK_ACTION') {
      const bulkOp = String(body.bulkOp || '').toUpperCase();
      const userIds: string[] = Array.isArray(body.userIds) ? body.userIds.map(String).filter(Boolean) : [];
      if (userIds.length === 0) return NextResponse.json({ error: 'Select at least one user account.' }, { status: 400 });
      if (!['ACTIVATE_ACCESS', 'RESTRICT_ACCESS'].includes(bulkOp)) {
        return NextResponse.json({ error: 'Unsupported bulk operation.' }, { status: 400 });
      }
      const targets = await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, email: true, role: true, profileStatus: true, school: { select: { status: true } } },
      });
      let succeeded = 0;
      const failed: Array<{ id: string; reason: string }> = [];
      for (const t of targets) {
        if (t.id === session.userId) {
          failed.push({ id: t.email, reason: 'Cannot modify own Super Admin account' });
          continue;
        }
        if (bulkOp === 'ACTIVATE_ACCESS') {
          if (t.role === 'SCHOOL_COORDINATOR' && t.school && t.school.status !== 'APPROVED') {
            failed.push({ id: t.email, reason: 'School pending approval' });
            continue;
          }
          if (t.profileStatus !== 'COMPLETED') {
            failed.push({ id: t.email, reason: 'Profile incomplete' });
            continue;
          }
          await prisma.user.update({ where: { id: t.id }, data: { isActive: true, dashboardAccessStatus: 'ACTIVE', accessStatusReason: null } });
          succeeded++;
        } else {
          await prisma.user.update({ where: { id: t.id }, data: { dashboardAccessStatus: 'RESTRICTED', accessStatusReason: 'Restricted via bulk action by Super Admin.' } });
          succeeded++;
        }
      }
      await writeAuditLog({
        userId: session.userId,
        action: `PROFILE_ACCESS_BULK_${bulkOp}`,
        entity: 'User',
        details: { succeeded, failedCount: failed.length },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, succeeded, failed });
    }

    const userId = String(body.userId || '');
    const reason = String(body.reason || '').trim().slice(0, 400) || null;

    if (!userId) return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });

    const target = await prisma.user.findUnique({
      where: { id: userId },
      include: { school: true, studentProfile: true },
    });
    if (!target) return NextResponse.json({ error: 'User account not found.' }, { status: 404 });

    // Prevent Super Admin from accidentally locking themselves out
    if (target.id === session.userId && ['RESTRICT_ACCESS', 'SUSPEND_ACCESS', 'DISABLE_ACCESS'].includes(action)) {
      return NextResponse.json({ error: 'You cannot restrict or disable your own Super Admin account.' }, { status: 400 });
    }

    const prev = {
      profileStatus: target.profileStatus,
      dashboardAccessStatus: target.dashboardAccessStatus,
      verificationStatus: target.verificationStatus,
      isActive: target.isActive,
    };

    if (action === 'REQUEST_CORRECTION') {
      if (!reason) return NextResponse.json({ error: 'Provide a clear reason describing what needs correction.' }, { status: 400 });
      await prisma.user.update({
        where: { id: userId },
        data: {
          profileStatus: 'REQUIRES_CORRECTION',
          dashboardAccessStatus: 'RESTRICTED',
          accessStatusReason: reason,
        },
      });
    } else if (action === 'ACTIVATE_ACCESS') {
      if (target.role === 'SCHOOL_COORDINATOR' && target.school && target.school.status !== 'APPROVED') {
        return NextResponse.json(
          { error: 'School account must be approved first before activating School Dashboard access. Use Approve School instead.' },
          { status: 400 }
        );
      }
      if (target.profileStatus !== 'COMPLETED') {
        return NextResponse.json(
          { error: 'User must complete their mandatory profile before activating dashboard access.' },
          { status: 400 }
        );
      }
      await prisma.user.update({
        where: { id: userId },
        data: { isActive: true, dashboardAccessStatus: 'ACTIVE', accessStatusReason: null },
      });
    } else if (action === 'RESTRICT_ACCESS') {
      await prisma.user.update({
        where: { id: userId },
        data: { dashboardAccessStatus: 'RESTRICTED', accessStatusReason: reason || 'Restricted by Super Admin.' },
      });
    } else if (action === 'SUSPEND_ACCESS') {
      await prisma.user.update({
        where: { id: userId },
        data: {
          dashboardAccessStatus: 'SUSPENDED',
          accessStatusReason: reason || 'Suspended by Super Admin.',
          sessionVersion: { increment: 1 },
        },
      });
    } else if (action === 'DISABLE_ACCESS') {
      await prisma.user.update({
        where: { id: userId },
        data: {
          isActive: false,
          dashboardAccessStatus: 'DISABLED',
          accessStatusReason: reason || 'Disabled by Super Admin.',
          sessionVersion: { increment: 1 },
        },
      });
    } else if (action === 'APPROVE_SCHOOL') {
      if (!target.school) return NextResponse.json({ error: 'No school record linked to this user.' }, { status: 400 });
      const now = new Date();
      await prisma.school.update({
        where: { id: target.school.id },
        data: { status: 'APPROVED', verifiedAt: now, verifiedById: session.userId, verifiedByName: session.name || session.email, remarks: reason },
      });
      await prisma.schoolVerificationHistory.create({
        data: {
          schoolId: target.school.id,
          previousStatus: target.school.status,
          newStatus: 'APPROVED',
          remarks: reason || 'Approved via Profile & Access Management',
          actorId: session.userId,
          actorName: session.name || session.email,
        },
      });
      await prisma.user.update({
        where: { id: userId },
        data: {
          isActive: true,
          profileStatus: 'COMPLETED',
          dashboardAccessStatus: 'ACTIVE',
          verificationStatus: 'VERIFIED',
          accessStatusReason: null,
          profileCompletedAt: target.profileCompletedAt || now,
        },
      });
    } else if (action === 'REJECT_SCHOOL') {
      if (!target.school) return NextResponse.json({ error: 'No school record linked to this user.' }, { status: 400 });
      await prisma.school.update({
        where: { id: target.school.id },
        data: { status: 'REJECTED', remarks: reason || 'Rejected by Super Admin' },
      });
      await prisma.schoolVerificationHistory.create({
        data: {
          schoolId: target.school.id,
          previousStatus: target.school.status,
          newStatus: 'REJECTED',
          remarks: reason || 'Rejected via Profile & Access Management',
          actorId: session.userId,
          actorName: session.name || session.email,
        },
      });
      await prisma.user.update({
        where: { id: userId },
        data: {
          dashboardAccessStatus: 'RESTRICTED',
          verificationStatus: 'REJECTED',
          accessStatusReason: reason || 'School verification rejected by Super Admin.',
        },
      });
    } else if (action === 'CHANGE_ROLE') {
      const nextRole = String(body.nextRole || '').toUpperCase();
      if (!['STUDENT', 'PARENT', 'SCHOOL_COORDINATOR'].includes(nextRole)) {
        return NextResponse.json({ error: 'Select STUDENT, PARENT, or SCHOOL_COORDINATOR.' }, { status: 400 });
      }
      if (target.id === session.userId || ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(target.role)) {
        return NextResponse.json({ error: 'Staff/Super Admin roles cannot be changed through this panel.' }, { status: 400 });
      }
      if (!reason) {
        return NextResponse.json({ error: 'Provide a clear audit reason for correcting the account role.' }, { status: 400 });
      }
      const nextAccountType = nextRole === 'SCHOOL_COORDINATOR' ? 'SCHOOL' : 'STUDENT';
      const nextAccess =
        nextRole === 'SCHOOL_COORDINATOR' && target.school?.status !== 'APPROVED'
          ? 'PENDING'
          : target.profileStatus === 'COMPLETED'
          ? 'ACTIVE'
          : 'PENDING';
      const nextVerify =
        nextRole === 'SCHOOL_COORDINATOR'
          ? target.school?.status === 'APPROVED'
            ? 'VERIFIED'
            : 'PENDING'
          : 'NOT_REQUIRED';
      await prisma.user.update({
        where: { id: userId },
        data: {
          role: nextRole,
          selectedAccountType: nextAccountType,
          dashboardAccessStatus: nextAccess,
          verificationStatus: nextVerify,
          accessStatusReason: `Role updated from ${target.role} to ${nextRole}: ${reason}`,
          sessionVersion: { increment: 1 },
        },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'PROFILE_ACCESS_CHANGE_ROLE',
        entity: 'User',
        entityId: target.id,
        previousValues: { role: target.role, selectedAccountType: target.selectedAccountType },
        newValues: { role: nextRole, selectedAccountType: nextAccountType, reason },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, role: nextRole });
    } else {
      return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
    }

    await writeAuditLog({
      userId: session.userId,
      targetUserId: target.id,
      targetEmail: target.email,
      action: `PROFILE_ACCESS_${action}`,
      entity: 'User',
      entityId: target.id,
      previousValues: prev,
      details: { reason },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[admin/profile-access] Error:', err);
    return NextResponse.json({ error: 'Could not update user profile/access status.' }, { status: 500 });
  }
}
