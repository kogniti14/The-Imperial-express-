import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireCompletedProfile } from '@/lib/auth';
import {
  ensurePendingIdentityVerificationRequest,
  performIdentityVerificationDecision,
} from '@/lib/identity-verification';
import { normalizeIdentityStatus } from '@/lib/identity-verification-constants';

export const dynamic = 'force-dynamic';

const actionSchema = z.object({
  studentId: z.string().min(1),
  action: z.enum(['VERIFY', 'REJECT', 'REQUEST_INFO', 'MARK_IN_PROGRESS']),
  confirmed: z.boolean().optional(),
  reason: z.string().optional(),
  remarks: z.string().optional(),
});

async function resolveSchool(session: any) {
  if (session.schoolId) {
    return prisma.school.findUnique({ where: { id: session.schoolId } });
  }
  return prisma.school.findFirst({ where: { userId: session.userId } });
}

export async function GET(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile([
    'SCHOOL_COORDINATOR',
    'SUPER_ADMIN',
    'ADMIN',
  ]);
  if (errorResponse) return errorResponse;

  const school = await resolveSchool(session);
  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Your school account must be approved before managing student verifications.' },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const statusFilter = (searchParams.get('status') || 'ALL').toUpperCase();
  const classFilter = (searchParams.get('classLevel') || '').trim();
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  // Strictly isolated to students mapped to THIS school!
  const students = await prisma.studentProfile.findMany({
    where: { schoolId: school.id },
    include: {
      user: { select: { email: true, mobile: true, isActive: true, dashboardAccessStatus: true } },
      registrations: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          regNumber: true,
          status: true,
          paymentStatus: true,
          schoolIdCardFileName: true,
          schoolIdCardMimeType: true,
          schoolIdCardUploadedAt: true,
          examination: { select: { title: true, shortTitle: true } },
        },
      },
      identityVerificationEvents: {
        orderBy: { createdAt: 'desc' },
        take: 15,
      },
    },
    orderBy: [{ createdAt: 'desc' }],
  });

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
      accountStatus: s.user?.isActive === false ? 'INACTIVE' : s.user?.dashboardAccessStatus || 'ACTIVE',
      identityVerificationStatus: st,
      identityRequestCode: s.identityRequestCode,
      identityVerificationRequestedAt: s.identityVerificationRequestedAt,
      identityVerificationDueAt: s.identityVerificationDueAt,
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
    if (classFilter && s.currentClass !== classFilter) return false;
    if (q) {
      const hay = [s.fullName, s.studentUid, s.email, s.mobile, s.identityRequestCode || '', s.parentName]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    school: { id: school.id, schoolCode: school.schoolCode, schoolName: school.schoolName },
    summary,
    students: filtered,
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile([
    'SCHOOL_COORDINATOR',
    'SUPER_ADMIN',
    'ADMIN',
  ]);
  if (errorResponse) return errorResponse;

  const school = await resolveSchool(session);
  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Your school account must be approved before performing student verification actions.' },
      { status: 403 }
    );
  }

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
  const { studentId, action, confirmed, reason, remarks } = parsed.data;

  const student = await prisma.studentProfile.findUnique({
    where: { id: studentId },
    select: { id: true, schoolId: true, studentUid: true },
  });
  if (!student) {
    return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
  }

  // STRICT CROSS-SCHOOL ISOLATION: School B can NEVER verify/reject School A's student!
  if (session.role !== 'SUPER_ADMIN' && session.role !== 'ADMIN' && student.schoolId !== school.id) {
    return NextResponse.json(
      { error: 'Access denied: you can only verify students mapped to your own school.' },
      { status: 403 }
    );
  }

  if (action === 'VERIFY' && confirmed !== true) {
    return NextResponse.json(
      { error: 'Please tick the mandatory confirmation checkbox before marking the student as Verified.' },
      { status: 400 }
    );
  }

  await ensurePendingIdentityVerificationRequest({
    studentId: student.id,
    actorUserId: session.userId,
    actorName: session.name || school.schoolName,
    actorRole: session.role,
  });

  const result = await performIdentityVerificationDecision({
    studentId: student.id,
    action,
    actorUserId: session.userId,
    actorName: session.name || school.schoolName,
    actorRole: session.role === 'SCHOOL_COORDINATOR' ? 'SCHOOL_COORDINATOR' : session.role,
    reason,
    remarks,
    isOverride: false,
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
