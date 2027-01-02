import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  IDENTITY_SLA_SETTING_KEY,
  ensurePendingIdentityVerificationRequest,
  getIdentityVerificationSlaHours,
  performIdentityVerificationDecision,
} from '@/lib/identity-verification';
import { normalizeIdentityStatus } from '@/lib/identity-verification-constants';

export const dynamic = 'force-dynamic';

const actionSchema = z.object({
  studentId: z.string().optional(),
  action: z.enum([
    'VERIFY',
    'REJECT',
    'REQUEST_INFO',
    'MARK_IN_PROGRESS',
    'REOPEN_REVIEW',
    'SEND_REMINDER',
    'UPDATE_SLA',
  ]),
  reason: z.string().optional(),
  remarks: z.string().optional(),
  slaHours: z.number().min(6).max(720).optional(),
});

export async function GET(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const statusFilter = (searchParams.get('status') || 'ALL').toUpperCase();
  const schoolFilter = (searchParams.get('schoolId') || '').trim();
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  const [students, slaHours, schools] = await Promise.all([
    prisma.studentProfile.findMany({
      include: {
        user: { select: { email: true, mobile: true, isActive: true, dashboardAccessStatus: true } },
        school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true, city: true, state: true } },
        registrations: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            regNumber: true,
            status: true,
            paymentStatus: true,
            schoolIdCardFileName: true,
            examination: { select: { title: true, shortTitle: true } },
          },
        },
        identityVerificationEvents: {
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    getIdentityVerificationSlaHours(),
    prisma.school.findMany({
      where: { status: 'APPROVED' },
      select: { id: true, schoolCode: true, schoolName: true },
      orderBy: { schoolName: 'asc' },
    }),
  ]);

  const nowMs = Date.now();
  const normalized = students.map((s) => {
    const st = normalizeIdentityStatus(s.identityVerificationStatus);
    const latestReg = s.registrations[0] || null;
    const isOverdue =
      (st === 'PENDING_VERIFICATION' || st === 'IN_PROGRESS') &&
      s.identityVerificationDueAt != null &&
      new Date(s.identityVerificationDueAt).getTime() < nowMs;
    const examStatusSummary =
      s.registrations.length === 0
        ? 'NOT_REGISTERED'
        : s.registrations.some((r) => r.status === 'APPROVED')
        ? 'REGISTERED'
        : latestReg?.paymentStatus === 'PAID'
        ? 'PAYMENT_SUCCESSFUL'
        : latestReg?.status || 'SUBMITTED';

    return {
      id: s.id,
      studentUid: s.studentUid,
      fullName: s.fullName,
      email: s.user?.email || '',
      mobile: s.parentMobile || s.user?.mobile || '',
      parentName: s.parentName,
      dateOfBirth: s.dateOfBirth,
      gender: s.gender,
      currentClass: s.currentClass,
      section: s.section,
      hasPhoto: Boolean(s.photoUrl),
      photoStatus: s.photoStatus,
      photoUpdatedAt: s.photoUpdatedAt,
      createdAt: s.createdAt,
      schoolId: s.schoolId,
      schoolName: s.school?.schoolName || s.schoolName,
      schoolCode: s.school?.schoolCode || null,
      schoolEmail: s.school?.schoolEmail || null,
      accountStatus: s.user?.isActive === false ? 'INACTIVE' : s.user?.dashboardAccessStatus || 'ACTIVE',
      identityVerificationStatus: st,
      identityRequestCode: s.identityRequestCode,
      identityVerificationRequestedAt: s.identityVerificationRequestedAt,
      identityVerificationDueAt: s.identityVerificationDueAt,
      identityLastReminderAt: s.identityLastReminderAt,
      identityVerifiedByName: s.identityVerifiedByName,
      identityVerifiedByRole: s.identityVerifiedByRole,
      identityVerifiedAt: s.identityVerifiedAt,
      identityVerificationRemarks: s.identityVerificationRemarks,
      identityRejectionReason: s.identityRejectionReason,
      identityAdditionalInfoNote: s.identityAdditionalInfoNote,
      isOverdue,
      examRegistrationsCount: s.registrations.length,
      examStatusSummary,
      latestSchoolIdCardUrl: latestReg?.schoolIdCardFileName
        ? `/api/registrations/${latestReg.id}/school-id-card`
        : null,
      latestSchoolIdCardFileName: latestReg?.schoolIdCardFileName || null,
      events: s.identityVerificationEvents,
    };
  });

  const summary = {
    total: normalized.length,
    pending: normalized.filter((s) => s.identityVerificationStatus === 'PENDING_VERIFICATION').length,
    inProgress: normalized.filter((s) => s.identityVerificationStatus === 'IN_PROGRESS').length,
    infoRequired: normalized.filter((s) => s.identityVerificationStatus === 'ADDITIONAL_INFO_REQUIRED').length,
    verified: normalized.filter((s) => s.identityVerificationStatus === 'VERIFIED').length,
    rejected: normalized.filter((s) => s.identityVerificationStatus === 'REJECTED').length,
    reviewRequired: normalized.filter((s) => s.identityVerificationStatus === 'REVIEW_REQUIRED').length,
    overdue: normalized.filter((s) => s.isOverdue).length,
  };

  const filtered = normalized.filter((s) => {
    if (statusFilter === 'PENDING' && s.identityVerificationStatus !== 'PENDING_VERIFICATION') return false;
    if (statusFilter === 'IN_PROGRESS' && s.identityVerificationStatus !== 'IN_PROGRESS') return false;
    if (statusFilter === 'INFO_REQUIRED' && s.identityVerificationStatus !== 'ADDITIONAL_INFO_REQUIRED') return false;
    if (statusFilter === 'VERIFIED' && s.identityVerificationStatus !== 'VERIFIED') return false;
    if (statusFilter === 'REJECTED' && s.identityVerificationStatus !== 'REJECTED') return false;
    if (statusFilter === 'REVIEW_REQUIRED' && s.identityVerificationStatus !== 'REVIEW_REQUIRED') return false;
    if (statusFilter === 'OVERDUE' && !s.isOverdue) return false;
    if (schoolFilter && s.schoolId !== schoolFilter) return false;
    if (q) {
      const hay = [
        s.fullName,
        s.studentUid,
        s.email,
        s.mobile,
        s.schoolName,
        s.schoolCode || '',
        s.identityRequestCode || '',
        s.parentName,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    role: session.role,
    slaHours,
    summary,
    schools,
    students: filtered,
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid verification action.' },
      { status: 400 }
    );
  }
  const { studentId, action, reason, remarks, slaHours } = parsed.data;

  if (action === 'UPDATE_SLA') {
    const hrs = Math.round(Number(slaHours || 72));
    if (!Number.isFinite(hrs) || hrs < 6 || hrs > 720) {
      return NextResponse.json({ error: 'SLA window must be between 6 and 720 hours.' }, { status: 400 });
    }
    await prisma.systemSetting.upsert({
      where: { key: IDENTITY_SLA_SETTING_KEY },
      update: { value: String(hrs) },
      create: { key: IDENTITY_SLA_SETTING_KEY, value: String(hrs) },
    });
    await writeAuditLog({
      userId: session.userId,
      action: 'IDENTITY_SLA_UPDATED',
      entity: 'SystemSetting',
      entityId: IDENTITY_SLA_SETTING_KEY,
      details: { slaHours: hrs },
    });
    return NextResponse.json({ success: true, slaHours: hrs });
  }

  if (!studentId) {
    return NextResponse.json({ error: 'Student ID is required.' }, { status: 400 });
  }

  if (action === 'SEND_REMINDER') {
    const student = await prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: { school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true } } },
    });
    if (!student) {
      return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
    }
    const now = new Date();
    await prisma.studentProfile.update({
      where: { id: student.id },
      data: { identityLastReminderAt: now },
    });
    await prisma.studentIdentityVerificationEvent.create({
      data: {
        studentId: student.id,
        studentUid: student.studentUid,
        schoolId: student.schoolId || null,
        requestCode: student.identityRequestCode,
        actorUserId: session.userId,
        actorName: session.name || session.role,
        actorRole: session.role,
        action: 'ESCALATED',
        previousStatus: student.identityVerificationStatus,
        newStatus: student.identityVerificationStatus,
        reason: reason?.trim() || 'Super Admin sent verification reminder / escalation notice to school.',
      },
    });
    if (student.school?.schoolEmail) {
      await sendEmailNotification({
        to: student.school.schoolEmail,
        templateCode: 'SCHOOL_VERIFICATION_REMINDER',
        eventType: 'SCHOOL_VERIFICATION_REMINDER',
        userType: 'SCHOOL',
        relatedEntity: 'StudentProfile',
        relatedId: student.studentUid,
        dedupeKey: `idv-reminder:${student.id}:${now.toISOString().slice(0, 13)}`,
        subject: `Reminder: Student Verification Pending – ${student.fullName} (${student.studentUid})`,
        message: [
          `Dear ${student.school.schoolName},`,
          '',
          `This is a reminder from THE IMPERIAL EXPRESS administration that identity verification is still pending for:`,
          `Student Name: ${student.fullName}`,
          `Student ID: ${student.studentUid}`,
          `Class: Class ${student.currentClass}${student.section ? `-${student.section}` : ''}`,
          '',
          `Note: Pending requests are never auto-approved or auto-rejected. Please review in your School Portal → Student Verification Management.`,
          `Portal: https://theimperialexpress.com/school`,
        ].join('\n'),
      }).catch(() => {});
    }
    return NextResponse.json({ success: true, remindedAt: now });
  }

  await ensurePendingIdentityVerificationRequest({
    studentId,
    actorUserId: session.userId,
    actorName: session.name || session.role,
    actorRole: session.role,
  });

  const result = await performIdentityVerificationDecision({
    studentId,
    action,
    actorUserId: session.userId,
    actorName: session.name || session.role,
    actorRole: session.role,
    reason,
    remarks,
    isOverride: true,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    success: true,
    student: {
      id: result.student.id,
      studentUid: result.student.studentUid,
      identityVerificationStatus: result.student.identityVerificationStatus,
      identityRequestCode: result.student.identityRequestCode,
      identityVerifiedAt: result.student.identityVerifiedAt,
    },
    event: result.event,
  });
}
