import prisma from '@/lib/prisma';
import { writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  DEFAULT_IDENTITY_SLA_HOURS,
  IDENTITY_VERIFICATION_STATUS_META,
  IdentityVerificationStatus,
  normalizeIdentityStatus,
} from '@/lib/identity-verification-constants';

export const IDENTITY_SLA_SETTING_KEY = 'identity_verification_sla_hours';

export async function getIdentityVerificationSlaHours(): Promise<number> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: IDENTITY_SLA_SETTING_KEY },
      select: { value: true },
    });
    const parsed = Number(row?.value);
    if (Number.isFinite(parsed) && parsed >= 6 && parsed <= 720) {
      return Math.round(parsed);
    }
  } catch {}
  return DEFAULT_IDENTITY_SLA_HOURS;
}

export async function generateIdentityRequestCode(): Promise<string> {
  const year = new Date().getFullYear();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `IDV-${year}-${rand}${suffix}`;
}

export async function ensurePendingIdentityVerificationRequest(params: {
  studentId: string;
  actorUserId?: string | null;
  actorName?: string;
  actorRole?: string;
  notifySchool?: boolean;
  notifyStudent?: boolean;
}) {
  const student = await prisma.studentProfile.findUnique({
    where: { id: params.studentId },
    include: {
      user: { select: { email: true, name: true } },
      school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true } },
      identityVerificationEvents: { take: 1, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!student) return null;

  const alreadyInitialized = Boolean(student.identityRequestCode || student.identityVerificationEvents.length > 0);
  const currentStatus = normalizeIdentityStatus(student.identityVerificationStatus);

  // Never overwrite an already verified or decided status, and never duplicate an active request!
  if (alreadyInitialized) {
    return student;
  }

  const slaHours = await getIdentityVerificationSlaHours();
  const now = new Date();
  const dueAt = new Date(now.getTime() + slaHours * 3600 * 1000);
  const requestCode = await generateIdentityRequestCode();

  const updated = await prisma.studentProfile.update({
    where: { id: student.id },
    data: {
      identityVerificationStatus: currentStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING_VERIFICATION',
      identityRequestCode: requestCode,
      identityVerificationRequestedAt: now,
      identityVerificationDueAt: dueAt,
    },
  });

  await prisma.studentIdentityVerificationEvent.create({
    data: {
      studentId: student.id,
      studentUid: student.studentUid,
      schoolId: student.schoolId || null,
      requestCode,
      actorUserId: params.actorUserId || student.userId,
      actorName: params.actorName || student.fullName,
      actorRole: params.actorRole || 'STUDENT',
      action: 'REQUEST_CREATED',
      previousStatus: null,
      newStatus: updated.identityVerificationStatus,
      reason: student.school
        ? `Pending school verification request automatically created for ${student.school.schoolName} (${student.school.schoolCode}).`
        : 'Student account created; awaiting school association verification.',
      docRefs: JSON.stringify({
        hasPhoto: Boolean(student.photoUrl),
        photoStatus: student.photoStatus,
        schoolCode: student.school?.schoolCode || null,
      }),
    },
  });

  if (params.notifySchool && student.school?.schoolEmail) {
    await sendEmailNotification({
      to: student.school.schoolEmail,
      templateCode: 'SCHOOL_NEW_STUDENT_VERIFICATION',
      eventType: 'SCHOOL_STUDENT_VERIFICATION_PENDING',
      userType: 'SCHOOL',
      relatedEntity: 'StudentProfile',
      relatedId: student.studentUid,
      dedupeKey: `idv-school-new:${student.id}:${student.school.id}`,
      subject: `New Student Verification Pending – ${student.fullName} (${student.studentUid})`,
      message: [
        `Dear ${student.school.schoolName},`,
        '',
        `A student has registered under your school and requires identity & association verification.`,
        '',
        `Request Code: ${requestCode}`,
        `Student Name: ${student.fullName}`,
        `Student ID: ${student.studentUid}`,
        `Class: Class ${student.currentClass}${student.section ? `-${student.section}` : ''}`,
        `Verification Due By: ${dueAt.toISOString().slice(0, 10)}`,
        '',
        `Please review and verify or respond in your School Portal → Student Verification Management.`,
        `Portal: https://theimperialexpress.com/school`,
      ].join('\n'),
    }).catch(() => {});
  }

  if (params.notifyStudent && student.user?.email) {
    await sendEmailNotification({
      to: student.user.email,
      templateCode: 'STUDENT_VERIFICATION_PENDING',
      eventType: 'STUDENT_IDENTITY_VERIFICATION_PENDING',
      userType: 'STUDENT',
      relatedEntity: 'StudentProfile',
      relatedId: student.studentUid,
      dedupeKey: `idv-student-pending:${student.id}`,
      subject: 'School Verification Pending – Your Student Account Is Active',
      message: [
        `Dear ${student.fullName},`,
        '',
        `Your Student Account on THE IMPERIAL EXPRESS is ACTIVE and ready to use.`,
        `You can log in to your Student Portal and fill out examination registration forms right away.`,
        '',
        `Student ID: ${student.studentUid}`,
        `Verification Request Code: ${requestCode}`,
        `Selected School: ${student.school?.schoolName || student.schoolName}`,
        `Verification Status: Pending Verification`,
        '',
        `Your account will display the "Verified" badge once your selected school or Super Admin completes verification.`,
        `Portal: https://theimperialexpress.com/student`,
      ].join('\n'),
    }).catch(() => {});
  }

  return updated;
}

export type VerificationDecisionAction =
  | 'VERIFY'
  | 'REJECT'
  | 'REQUEST_INFO'
  | 'MARK_IN_PROGRESS'
  | 'REOPEN_REVIEW';

export async function performIdentityVerificationDecision(params: {
  studentId: string;
  action: VerificationDecisionAction;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  reason?: string;
  remarks?: string;
  isOverride?: boolean;
}) {
  const student = await prisma.studentProfile.findUnique({
    where: { id: params.studentId },
    include: {
      user: { select: { email: true, name: true } },
      school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true } },
      registrations: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { schoolIdCardFileName: true, schoolIdCardMimeType: true },
      },
    },
  });
  if (!student) {
    return { ok: false as const, status: 404, error: 'Student record not found.' };
  }

  const prevStatus = normalizeIdentityStatus(student.identityVerificationStatus);
  const now = new Date();
  let newStatus: IdentityVerificationStatus = prevStatus;
  let eventAction = 'VERIFIED';

  const cleanReason = String(params.reason || '').trim();
  const cleanRemarks = String(params.remarks || '').trim();

  if (params.action === 'VERIFY') {
    newStatus = 'VERIFIED';
    eventAction = 'VERIFIED';
  } else if (params.action === 'REJECT') {
    if (cleanReason.length < 5) {
      return { ok: false as const, status: 400, error: 'A clear rejection reason (at least 5 characters) is mandatory.' };
    }
    newStatus = 'REJECTED';
    eventAction = 'REJECTED';
  } else if (params.action === 'REQUEST_INFO') {
    if (cleanReason.length < 5) {
      return { ok: false as const, status: 400, error: 'Please specify what additional information is required (at least 5 characters).' };
    }
    newStatus = 'ADDITIONAL_INFO_REQUIRED';
    eventAction = 'ADDITIONAL_INFO_REQUIRED';
  } else if (params.action === 'MARK_IN_PROGRESS') {
    newStatus = 'IN_PROGRESS';
    eventAction = 'MARKED_IN_PROGRESS';
  } else if (params.action === 'REOPEN_REVIEW') {
    newStatus = 'REVIEW_REQUIRED';
    eventAction = 'REOPENED_REVIEW';
  }

  const requestCode = student.identityRequestCode || (await generateIdentityRequestCode());
  const latestReg = student.registrations[0];

  // CRITICAL GUARANTEE: We NEVER modify User.isActive, User.dashboardAccessStatus, or delete the student account!
  const updated = await prisma.studentProfile.update({
    where: { id: student.id },
    data: {
      identityVerificationStatus: newStatus,
      identityRequestCode: requestCode,
      identityVerifiedById: params.actorUserId,
      identityVerifiedByName: params.actorName,
      identityVerifiedByRole: params.actorRole,
      identityVerifiedAt: now,
      identityVerificationRemarks: cleanRemarks || cleanReason || null,
      identityRejectionReason: newStatus === 'REJECTED' ? cleanReason : newStatus === 'VERIFIED' ? null : student.identityRejectionReason,
      identityAdditionalInfoNote:
        newStatus === 'ADDITIONAL_INFO_REQUIRED' ? cleanReason : newStatus === 'VERIFIED' ? null : student.identityAdditionalInfoNote,
    },
  });

  const event = await prisma.studentIdentityVerificationEvent.create({
    data: {
      studentId: student.id,
      studentUid: student.studentUid,
      schoolId: student.schoolId || null,
      requestCode,
      actorUserId: params.actorUserId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: eventAction,
      previousStatus: prevStatus,
      newStatus,
      reason: cleanReason || cleanRemarks || null,
      docRefs: JSON.stringify({
        hasPhoto: Boolean(student.photoUrl),
        photoStatus: student.photoStatus,
        schoolIdCardFileName: latestReg?.schoolIdCardFileName || null,
      }),
      isOverride: Boolean(params.isOverride),
    },
  });

  await writeAuditLog({
    userId: params.actorUserId,
    targetUserId: student.userId,
    targetEmail: student.user?.email || undefined,
    action: `STUDENT_IDENTITY_${eventAction}`,
    entity: 'StudentProfile',
    entityId: student.id,
    details: {
      studentUid: student.studentUid,
      schoolId: student.schoolId,
      requestCode,
      previousStatus: prevStatus,
      newStatus,
      reason: cleanReason || cleanRemarks || null,
      isOverride: Boolean(params.isOverride),
    },
  });

  const meta = IDENTITY_VERIFICATION_STATUS_META[newStatus];
  if (student.user?.email) {
    await sendEmailNotification({
      to: student.user.email,
      templateCode: `STUDENT_IDENTITY_${newStatus}`,
      eventType: `STUDENT_IDENTITY_${newStatus}`,
      userType: 'STUDENT',
      relatedEntity: 'StudentProfile',
      relatedId: student.studentUid,
      dedupeKey: `idv-status:${student.id}:${event.id}`,
      subject: `Student Identity Verification Update: ${meta.label} – THE IMPERIAL EXPRESS`,
      message: [
        `Dear ${student.fullName},`,
        '',
        `Your school identity verification status has been updated.`,
        '',
        `Student ID: ${student.studentUid}`,
        `Request Code: ${requestCode}`,
        `School: ${student.school?.schoolName || student.schoolName}`,
        `New Verification Status: ${meta.label}`,
        `Reviewed By: ${params.actorName} (${params.actorRole})`,
        ...(cleanReason ? [`Notes / Reason: ${cleanReason}`] : []),
        '',
        `Note: ${meta.studentHint}`,
        `Portal: https://theimperialexpress.com/student`,
      ].join('\n'),
    }).catch(() => {});
  }

  return { ok: true as const, student: updated, event };
}
