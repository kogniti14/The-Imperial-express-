import { NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import {
  requireSuperAdmin,
  hashPassword,
  writeAuditLog,
  getClientIp,
  getUserAgent,
  parseCustomPermissions,
  ROLE_DEFAULT_PERMISSIONS,
  ALL_ROLES,
  PLATFORM_MODULES,
  type UserRole,
} from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';

const VALID_MODULES = new Set<string>(PLATFORM_MODULES.map((m) => m.key));

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { id: userId } = await params;
    const user = await prisma.user.findUnique({
      where: { id: userId },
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
          include: {
            school: { select: { id: true, schoolCode: true, schoolName: true, status: true, city: true, state: true } },
            registrations: {
              include: {
                examination: { select: { id: true, code: true, shortTitle: true, title: true, examDate: true, fee: true } },
                payments: {
                  select: {
                    id: true, orderRef: true, transactionRef: true, amount: true, currency: true,
                    gateway: true, method: true, status: true, verifiedAt: true, refundedAt: true,
                    refundAmount: true, refundReason: true, createdAt: true,
                  },
                },
                admitCard: { select: { id: true, rollNumber: true, published: true, downloadedCount: true, generatedAt: true } },
                result: { select: { id: true, marksObtained: true, totalMarks: true, percentage: true, nationalRank: true, stateRank: true, schoolRank: true, status: true, published: true } },
              },
              orderBy: { createdAt: 'desc' },
            },
            certificates: {
              select: {
                id: true, certificateNumber: true, verificationCode: true, category: true,
                examinationTitle: true, achievementText: true, issueDate: true, revoked: true, downloadCount: true,
              },
              orderBy: { issueDate: 'desc' },
            },
            awards: {
              select: { id: true, title: true, category: true, rank: true, medal: true, examinationName: true, approved: true },
              orderBy: { createdAt: 'desc' },
            },
            attempts: {
              select: { id: true, isPractice: true, status: true, startedAt: true, submittedAt: true, score: true, maxScore: true, examination: { select: { shortTitle: true } } },
              orderBy: { startedAt: 'desc' },
              take: 30,
            },
          },
        },
        school: {
          include: {
            _count: { select: { students: true, registrations: true, payments: true, teachers: true, certificates: true } },
            payments: {
              select: {
                id: true, orderRef: true, transactionRef: true, amount: true, currency: true,
                gateway: true, method: true, status: true, verifiedAt: true, createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 30,
            },
            certificates: {
              select: {
                id: true, certificateNumber: true, category: true, recipientName: true,
                issueDate: true, revoked: true, downloadCount: true,
              },
              orderBy: { issueDate: 'desc' },
              take: 30,
            },
            teachers: {
              select: { id: true, teacherCode: true, fullName: true, email: true, designation: true, subject: true, isActive: true },
              take: 30,
            },
          },
        },
        tickets: {
          include: { replies: { orderBy: { createdAt: 'asc' } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
    }

    // Pull complete activity timeline (actor OR target OR entityId)
    const [activityLogs, notifications, enquiries, recentUploads] = await Promise.all([
      prisma.auditLog.findMany({
        where: {
          OR: [
            { userId: user.id },
            { targetUserId: user.id },
            { entityId: user.id },
            ...(user.email ? [{ targetEmail: user.email }] : []),
          ],
        },
        include: { user: { select: { name: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      prisma.notificationLog.findMany({
        where: {
          OR: [
            { recipient: user.email },
            ...(user.mobile ? [{ recipient: user.mobile }] : []),
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.contactEnquiry.findMany({
        where: { email: user.email },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      user.studentProfile?.currentClass
        ? prisma.resource.findMany({
            where: { classLevel: user.studentProfile.currentClass, published: true },
            select: { id: true, title: true, category: true, fileName: true, fileUrl: true },
            take: 10,
          })
        : Promise.resolve([]),
    ]);

    const customPerms = parseCustomPermissions(user.customPermissions);
    const roleKey = user.role as UserRole;

    // Collect documents list uniformly
    const documents: Array<{ kind: string; title: string; ref: string; url?: string | null; meta?: string; date?: Date | string }> = [];
    if (user.studentProfile?.photoUrl) {
      documents.push({ kind: 'PHOTO', title: 'Student Photograph', ref: user.studentProfile.studentUid, url: user.studentProfile.photoUrl });
    }
    if (user.school?.logoUrl) {
      documents.push({ kind: 'LOGO', title: 'School Emblem / Logo', ref: user.school.schoolCode, url: user.school.logoUrl });
    }
    if (user.studentProfile) {
      for (const reg of user.studentProfile.registrations) {
        documents.push({
          kind: 'RECEIPT',
          title: `Registration Receipt — ${reg.examination.shortTitle}`,
          ref: reg.regNumber,
          url: `/api/receipts/${encodeURIComponent(reg.regNumber)}/pdf`,
          meta: reg.paymentStatus,
          date: reg.createdAt,
        });
        if (reg.admitCard) {
          documents.push({
            kind: 'ADMIT_CARD',
            title: `Admit Card — ${reg.examination.shortTitle}`,
            ref: reg.admitCard.rollNumber,
            url: `/api/admit-cards/${reg.admitCard.id}/pdf`,
            meta: `${reg.admitCard.downloadedCount} downloads`,
            date: reg.admitCard.generatedAt,
          });
        }
      }
      for (const cert of user.studentProfile.certificates) {
        documents.push({
          kind: 'CERTIFICATE',
          title: `${cert.category} — ${cert.examinationTitle || 'Imperial Express'}`,
          ref: cert.certificateNumber,
          url: `/api/certificates/${cert.id}/pdf`,
          meta: cert.revoked ? 'REVOKED' : `${cert.downloadCount} downloads`,
          date: cert.issueDate,
        });
      }
    }
    if (user.school) {
      for (const cert of user.school.certificates) {
        documents.push({
          kind: 'CERTIFICATE',
          title: `${cert.category} — ${cert.recipientName}`,
          ref: cert.certificateNumber,
          url: `/api/certificates/${cert.id}/pdf`,
          meta: cert.revoked ? 'REVOKED' : `${cert.downloadCount} downloads`,
          date: cert.issueDate,
        });
      }
    }

    const locked = Boolean(user.lockedUntil && new Date(user.lockedUntil) > new Date());
    const accountStatus = !user.isActive
      ? user.suspendedReason?.toLowerCase().includes('suspend')
        ? 'SUSPENDED'
        : 'BLOCKED'
      : locked
      ? 'LOCKED'
      : user.role === 'SCHOOL_COORDINATOR' && user.school?.status === 'PENDING'
      ? 'PENDING_APPROVAL'
      : 'ACTIVE';

    return NextResponse.json({
      user: {
        id: user.id,
        fullName: user.name,
        username: user.email.split('@')[0],
        loginId: user.studentProfile?.studentUid || user.school?.schoolCode || user.email,
        email: user.email,
        mobile: user.mobile,
        role: user.role,
        accountType: user.studentProfile
          ? 'Student Scholar'
          : user.school
          ? 'Partner School'
          : ['SUPER_ADMIN', 'ADMIN'].includes(user.role)
          ? 'Council Administrator'
          : user.role === 'EXAM_MANAGER'
          ? 'Examination Manager'
          : user.role === 'TEACHER'
          ? 'Faculty / Evaluator'
          : 'Parent / Guardian',
        permissions: customPerms ?? ROLE_DEFAULT_PERMISSIONS[roleKey] ?? [],
        hasCustomPermissions: customPerms !== null,
        isActive: user.isActive,
        accountStatus,
        emailVerified: user.emailVerified,
        mustChangePassword: user.mustChangePassword,
        mfaEnabled: user.mfaEnabled,
        suspendedReason: user.suspendedReason,
        failedLoginCount: user.failedLoginCount,
        lockedUntil: user.lockedUntil,
        lastLoginAt: user.lastLoginAt,
        lastActivityAt: user.lastActivityAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        credentialStatus: 'BCRYPT_HASHED (Protected)',
      },
      studentProfile: user.studentProfile,
      school: user.school,
      documents,
      classResources: recentUploads,
      tickets: user.tickets,
      enquiries,
      notifications,
      activityLogs,
      subscriptionDetails: 'N/A — Per-Examination Registration Platform (₹600 uniform fee)',
    });
  } catch (err) {
    console.error('Master user dossier GET error:', err);
    return NextResponse.json({ error: 'Unable to load user dossier.' }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const { id: targetId } = await params;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');

    const target = await prisma.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        mfaEnabled: true,
        customPermissions: true,
        suspendedReason: true,
        failedLoginCount: true,
      },
    });
    if (!target) {
      return NextResponse.json({ error: 'Target user not found.' }, { status: 404 });
    }

    if (action === 'change_role') {
      const nextRole = String(body.role || '').trim() as UserRole;
      if (!ALL_ROLES.includes(nextRole)) {
        return NextResponse.json({ error: 'Invalid role selected.' }, { status: 400 });
      }
      if (target.id === session.userId && nextRole !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'You cannot demote your own active Super Admin account.' }, { status: 400 });
      }
      if (target.role === 'SUPER_ADMIN' && nextRole !== 'SUPER_ADMIN') {
        const superCount = await prisma.user.count({ where: { role: 'SUPER_ADMIN', isActive: true } });
        if (superCount <= 1) {
          return NextResponse.json({ error: 'Cannot demote the last active Super Admin account.' }, { status: 400 });
        }
      }
      await prisma.user.update({ where: { id: target.id }, data: { role: nextRole } });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'ROLE_CHANGED',
        entity: 'User',
        entityId: target.id,
        previousValues: { role: target.role },
        newValues: { role: nextRole },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: `Role updated to ${nextRole}.` });
    }

    if (action === 'update_permissions') {
      const rawPerms = body.permissions;
      if (rawPerms === null) {
        await prisma.user.update({ where: { id: target.id }, data: { customPermissions: null } });
        await writeAuditLog({
          userId: session.userId,
          targetUserId: target.id,
          targetEmail: target.email,
          action: 'PERMISSIONS_RESET_DEFAULT',
          entity: 'User',
          entityId: target.id,
          previousValues: { customPermissions: parseCustomPermissions(target.customPermissions) },
          newValues: { customPermissions: null },
          status: 'SUCCESS',
          ipAddress: ip,
          userAgent: ua,
        });
        return NextResponse.json({ success: true, message: 'Permissions reset to role defaults.' });
      }
      const cleanPerms = Array.isArray(rawPerms)
        ? [...new Set(rawPerms.map(String).filter((k) => VALID_MODULES.has(k)))]
        : [];
      await prisma.user.update({
        where: { id: target.id },
        data: { customPermissions: JSON.stringify(cleanPerms) },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'PERMISSIONS_CHANGED',
        entity: 'User',
        entityId: target.id,
        previousValues: { customPermissions: parseCustomPermissions(target.customPermissions) },
        newValues: { customPermissions: cleanPerms },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Module permissions updated.', permissions: cleanPerms });
    }

    if (action === 'set_status') {
      const mode = String(body.status || '').toUpperCase(); // ACTIVE | SUSPENDED | BLOCKED
      const reason = String(body.reason || '').trim();
      if (!['ACTIVE', 'SUSPENDED', 'BLOCKED'].includes(mode)) {
        return NextResponse.json({ error: 'Invalid account status.' }, { status: 400 });
      }
      if (target.id === session.userId && mode !== 'ACTIVE') {
        return NextResponse.json({ error: 'You cannot suspend or block your own active Super Admin account.' }, { status: 400 });
      }
      if (target.role === 'SUPER_ADMIN' && mode !== 'ACTIVE') {
        const superCount = await prisma.user.count({ where: { role: 'SUPER_ADMIN', isActive: true } });
        if (superCount <= 1) {
          return NextResponse.json({ error: 'Cannot suspend or block the last active Super Admin.' }, { status: 400 });
        }
      }
      const isActive = mode === 'ACTIVE';
      const suspendedReason = isActive ? null : reason || (mode === 'SUSPENDED' ? 'Suspended by Super Admin' : 'Blocked by Super Admin');
      await prisma.user.update({
        where: { id: target.id },
        data: { isActive, suspendedReason },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: isActive ? 'USER_ACTIVATED' : mode === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_BLOCKED',
        entity: 'User',
        entityId: target.id,
        previousValues: { isActive: target.isActive, suspendedReason: target.suspendedReason },
        newValues: { isActive, suspendedReason },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: `Account marked ${mode}.` });
    }

    if (action === 'force_password_change') {
      const flag = Boolean(body.mustChangePassword);
      await prisma.user.update({ where: { id: target.id }, data: { mustChangePassword: flag } });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'FORCE_PASSWORD_CHANGE_UPDATED',
        entity: 'User',
        entityId: target.id,
        previousValues: { mustChangePassword: target.mustChangePassword },
        newValues: { mustChangePassword: flag },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({
        success: true,
        message: flag ? 'User will be required to change their password on next login.' : 'Forced password change cleared.',
      });
    }

    if (action === 'unlock') {
      await prisma.user.update({
        where: { id: target.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'USER_UNLOCKED',
        entity: 'User',
        entityId: target.id,
        previousValues: { failedLoginCount: target.failedLoginCount },
        newValues: { failedLoginCount: 0, lockedUntil: null },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Account unlocked.' });
    }

    if (action === 'generate_temp_password') {
      const forceChange = body.forceChange !== false;
      const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      const lower = 'abcdefghijkmnopqrstuvwxyz';
      const digits = '23456789';
      const syms = '@#$!&*';
      const all = upper + lower + digits + syms;
      const pick = (s: string) => s[crypto.randomInt(s.length)];
      const chars = [pick(upper), pick(lower), pick(digits), pick(syms)];
      for (let i = 0; i < 8; i++) chars.push(pick(all));
      for (let i = chars.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
      }
      const tempPassword = chars.join('');
      await prisma.user.update({
        where: { id: target.id },
        data: {
          passwordHash: await hashPassword(tempPassword),
          mustChangePassword: forceChange,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'ADMIN_TEMP_PASSWORD_GENERATED',
        entity: 'User',
        entityId: target.id,
        newValues: { mustChangePassword: forceChange, lockoutCleared: true },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      await sendEmailNotification({
        to: target.email,
        subject: 'Temporary Password Issued | THE IMPERIAL EXPRESS',
        message: `Dear ${target.name},\n\nA temporary password has been issued by the Super Admin. Please sign in and set your own password immediately.\n\nSupport: info@theimperialexpress.com`,
      });
      return NextResponse.json({ success: true, email: target.email, name: target.name, tempPassword });
    }

    if (action === 'reset_password') {
      const newPw = String(body.newPassword || '').trim();
      const forceChange = Boolean(body.forceChange);
      if (newPw.length < 8) {
        return NextResponse.json({ error: 'New password must be at least 8 characters long.' }, { status: 400 });
      }
      await prisma.user.update({
        where: { id: target.id },
        data: {
          passwordHash: await hashPassword(newPw),
          mustChangePassword: forceChange,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'ADMIN_PASSWORD_RESET',
        entity: 'User',
        entityId: target.id,
        newValues: { mustChangePassword: forceChange, lockoutCleared: true },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Password updated securely.' });
    }

    if (action === 'disable_user_mfa') {
      await prisma.user.update({
        where: { id: target.id },
        data: { mfaEnabled: false, mfaSecret: null },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: target.id,
        targetEmail: target.email,
        action: 'MFA_DISABLED_BY_SUPER_ADMIN',
        entity: 'User',
        entityId: target.id,
        previousValues: { mfaEnabled: target.mfaEnabled },
        newValues: { mfaEnabled: false },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'MFA disabled for recovery.' });
    }

    return NextResponse.json({ error: 'Unsupported Master Control action.' }, { status: 400 });
  } catch (err) {
    console.error('Master user POST error:', err);
    return NextResponse.json({ error: 'Unable to apply control action.' }, { status: 500 });
  }
}
