import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  initiateIdempotentRefund,
  logVerificationEvent,
  SCHOOL_CONFIRMATION_TEXT,
  STUDENT_APPROVED_MESSAGE,
} from '@/lib/school-verification';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function resolveOwnSchool(session: { userId: string; schoolId?: string | null; role: string }) {
  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });
  return school;
}

export async function GET(req: NextRequest) {
  const auth = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const school = await resolveOwnSchool(session);
  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'School account is not approved yet.' }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const statusFilter = (sp.get('status') || 'ALL').toUpperCase();
  const q = (sp.get('q') || '').trim().toLowerCase();
  const classFilter = (sp.get('classLevel') || '').trim();
  const examId = (sp.get('examId') || '').trim();

  // Strictly scoped to this school's own applications! Never leaks other schools' students!
  const allRows = await prisma.registration.findMany({
    where: {
      schoolId: school.id,
      schoolVerificationStatus: { not: 'NOT_REQUIRED' },
      paymentStatus: { in: ['PAID', 'REFUNDED'] },
    },
    select: {
      id: true,
      regNumber: true,
      classLevel: true,
      section: true,
      academicSession: true,
      mode: true,
      finalFee: true,
      status: true,
      paymentStatus: true,
      schoolVerificationStatus: true,
      applicationStatus: true,
      verificationDecision: true,
      verificationRemarks: true,
      rejectionReason: true,
      correctionNote: true,
      verifiedByName: true,
      schoolVerifiedAt: true,
      verificationDueAt: true,
      submittedAt: true,
      resubmittedAt: true,
      schoolIdCardFileName: true,
      schoolIdCardMimeType: true,
      schoolIdCardSizeBytes: true,
      schoolIdCardUploadedAt: true,
      createdAt: true,
      updatedAt: true,
      student: {
        select: {
          id: true,
          studentUid: true,
          fullName: true,
          dateOfBirth: true,
          gender: true,
          parentName: true,
          parentMobile: true,
          city: true,
          state: true,
          user: { select: { email: true } },
        },
      },
      examination: {
        select: { id: true, title: true, code: true, shortTitle: true, examDate: true },
      },
      payments: {
        select: {
          id: true,
          orderRef: true,
          transactionRef: true,
          amount: true,
          status: true,
          refundId: true,
          refundStatus: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      refundRequests: {
        select: {
          id: true,
          refundRef: true,
          amount: true,
          status: true,
          reason: true,
          targetDueAt: true,
          initiatedAt: true,
          completedAt: true,
        },
        take: 1,
      },
      verificationEvents: {
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
    orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
  });

  const summary = {
    total: allRows.length,
    pending: allRows.filter((r) => r.schoolVerificationStatus === 'PENDING_SCHOOL_VERIFICATION').length,
    resubmitted: allRows.filter((r) => r.schoolVerificationStatus === 'RESUBMITTED').length,
    correctionRequired: allRows.filter((r) => r.schoolVerificationStatus === 'CORRECTION_REQUIRED').length,
    approved: allRows.filter((r) => r.schoolVerificationStatus === 'APPROVED').length,
    rejected: allRows.filter((r) => r.schoolVerificationStatus === 'REJECTED').length,
    overdue: allRows.filter(
      (r) =>
        ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(r.schoolVerificationStatus) &&
        r.verificationDueAt &&
        r.verificationDueAt.getTime() < Date.now()
    ).length,
  };

  let filtered = allRows;
  if (statusFilter === 'PENDING') {
    filtered = filtered.filter((r) => r.schoolVerificationStatus === 'PENDING_SCHOOL_VERIFICATION');
  } else if (statusFilter === 'RESUBMITTED') {
    filtered = filtered.filter((r) => r.schoolVerificationStatus === 'RESUBMITTED');
  } else if (statusFilter === 'CORRECTION_REQUIRED') {
    filtered = filtered.filter((r) => r.schoolVerificationStatus === 'CORRECTION_REQUIRED');
  } else if (statusFilter === 'APPROVED') {
    filtered = filtered.filter((r) => r.schoolVerificationStatus === 'APPROVED');
  } else if (statusFilter === 'REJECTED') {
    filtered = filtered.filter((r) => r.schoolVerificationStatus === 'REJECTED');
  } else if (statusFilter === 'OVERDUE') {
    filtered = filtered.filter(
      (r) =>
        ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(r.schoolVerificationStatus) &&
        r.verificationDueAt &&
        r.verificationDueAt.getTime() < Date.now()
    );
  }

  if (classFilter) filtered = filtered.filter((r) => r.classLevel === classFilter);
  if (examId) filtered = filtered.filter((r) => r.examination.id === examId);
  if (q) {
    filtered = filtered.filter(
      (r) =>
        r.regNumber.toLowerCase().includes(q) ||
        r.student.fullName.toLowerCase().includes(q) ||
        r.student.studentUid.toLowerCase().includes(q) ||
        r.examination.title.toLowerCase().includes(q)
    );
  }

  const formatted = filtered.map((r) => ({
    ...r,
    hasSchoolIdCard: Boolean(r.schoolIdCardFileName || r.schoolIdCardUploadedAt),
    schoolIdCardUrl: `/api/registrations/${r.id}/school-id-card`,
    isOverdue:
      ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(r.schoolVerificationStatus) &&
      Boolean(r.verificationDueAt && r.verificationDueAt.getTime() < Date.now()),
  }));

  return NextResponse.json({
    school: { id: school.id, schoolCode: school.schoolCode, schoolName: school.schoolName },
    summary,
    applications: formatted,
    confirmationText: SCHOOL_CONFIRMATION_TEXT,
  });
}

export async function POST(req: Request) {
  const auth = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  const school = await resolveOwnSchool(session);
  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'School account is not approved yet.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const registrationId = String(body.registrationId || '');
    const action = String(body.action || '').toUpperCase();

    if (!registrationId) {
      return NextResponse.json({ error: 'Registration ID is required.' }, { status: 400 });
    }

    const reg = await prisma.registration.findUnique({
      where: { id: registrationId },
      include: {
        student: { include: { user: true } },
        examination: true,
        school: true,
      },
    });

    if (!reg) {
      return NextResponse.json({ error: 'Application not found.' }, { status: 404 });
    }

    // STRICT SCHOOL ISOLATION: A school must NEVER access or modify another school's student application!
    if (reg.schoolId !== school.id && session.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Forbidden: This application belongs to a different school.' }, { status: 403 });
    }

    if (reg.paymentStatus !== 'PAID') {
      return NextResponse.json({ error: 'Cannot verify an unpaid registration.' }, { status: 400 });
    }

    const now = new Date();
    const prevStatus = reg.schoolVerificationStatus;

    if (action === 'APPROVE') {
      if (body.confirmationAccepted !== true) {
        return NextResponse.json(
          { error: `Please confirm the declaration: "${SCHOOL_CONFIRMATION_TEXT}"` },
          { status: 400 }
        );
      }
      if (prevStatus === 'REJECTED') {
        return NextResponse.json({ error: 'This application was already rejected. Contact Super Admin for an authorised override.' }, { status: 409 });
      }
      if (prevStatus === 'APPROVED') {
        return NextResponse.json({ success: true, alreadyApproved: true });
      }

      const remarks = String(body.remarks || '').trim().slice(0, 400) || null;
      await prisma.registration.update({
        where: { id: reg.id },
        data: {
          status: 'APPROVED',
          schoolVerificationStatus: 'APPROVED',
          applicationStatus: 'APPROVED_ACTIVE',
          verificationDecision: 'APPROVED',
          verificationRemarks: remarks,
          schoolConfirmationAccepted: true,
          verifiedById: session.userId,
          verifiedByName: session.name,
          verifiedByRole: session.role,
          schoolVerifiedAt: now,
          approvedAt: now,
        },
      });

      await logVerificationEvent({
        registrationId: reg.id,
        schoolId: reg.schoolId,
        actorUserId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'APPROVED',
        previousStatus: prevStatus,
        newStatus: 'APPROVED',
        remarks: remarks || 'School verified student details and School ID Card.',
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'SCHOOL_VERIFICATION_APPROVED',
        entity: 'Registration',
        entityId: reg.id,
        details: { regNumber: reg.regNumber, studentUid: reg.student.studentUid, schoolCode: school.schoolCode },
        ipAddress: ip,
        userAgent: ua,
      });

      await sendEmailNotification({
        to: reg.student.user.email,
        eventType: 'SCHOOL_VERIFICATION_APPROVED',
        userType: 'STUDENT',
        relatedEntity: 'Registration',
        relatedId: reg.regNumber,
        dedupeKey: `school-approved:${reg.id}`,
        subject: `Approved & Active: Examination Registration ${reg.regNumber} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${reg.student.fullName},`,
          '',
          STUDENT_APPROVED_MESSAGE,
          '',
          `Registration No  : ${reg.regNumber}`,
          `Student ID       : ${reg.student.studentUid}`,
          `Approved By      : ${school.schoolName} (${school.schoolCode})`,
          `Examination      : ${reg.examination.title}`,
          `Status           : Approved – Active (eligible for Admit Card release lifecycle)`,
          '',
          `Student Portal: https://theimperialexpress.com/login/student`,
        ].join('\n'),
      }).catch(() => {});

      await sendEmailNotification({
        to: school.schoolEmail,
        eventType: 'SCHOOL_VERIFICATION_COMPLETED',
        userType: 'SCHOOL',
        relatedEntity: 'Registration',
        relatedId: reg.regNumber,
        dedupeKey: `school-approved-confirm:${reg.id}`,
        subject: `Verification Completed (Approved) – ${reg.regNumber}`,
        message: `You have approved ${reg.student.fullName} (${reg.student.studentUid}) for ${reg.examination.title}. Registration ${reg.regNumber} is now Approved – Active.`,
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        status: 'APPROVED',
        message: `Approved ${reg.student.fullName}. Examination registration is now Active!`,
      });
    }

    if (action === 'REQUEST_CORRECTION') {
      const note = String(body.correctionNote || '').trim().slice(0, 500);
      if (note.length < 5) {
        return NextResponse.json({ error: 'Please clearly specify what correction or document is required.' }, { status: 400 });
      }
      if (prevStatus === 'APPROVED' || prevStatus === 'REJECTED') {
        return NextResponse.json({ error: 'Cannot request correction on an already finalized application.' }, { status: 409 });
      }

      await prisma.registration.update({
        where: { id: reg.id },
        data: {
          status: 'HOLD',
          schoolVerificationStatus: 'CORRECTION_REQUIRED',
          applicationStatus: 'CORRECTION_REQUIRED',
          correctionNote: note,
          verifiedById: session.userId,
          verifiedByName: session.name,
          verifiedByRole: session.role,
        },
      });

      await logVerificationEvent({
        registrationId: reg.id,
        schoolId: reg.schoolId,
        actorUserId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'CORRECTION_REQUESTED',
        previousStatus: prevStatus,
        newStatus: 'CORRECTION_REQUIRED',
        remarks: note,
      });

      await sendEmailNotification({
        to: reg.student.user.email,
        eventType: 'SCHOOL_CORRECTION_REQUESTED',
        userType: 'STUDENT',
        relatedEntity: 'Registration',
        relatedId: reg.regNumber,
        subject: `Action Required: Correction Requested for ${reg.regNumber} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${reg.student.fullName},`,
          '',
          `Your school (${school.schoolName}) has requested a correction/clarification before approving your examination registration ${reg.regNumber}.`,
          '',
          `Required Correction: ${note}`,
          '',
          `Please log in to your Student Dashboard → My Examination Registrations to resubmit your corrected School ID Card or details.`,
          `https://theimperialexpress.com/login/student`,
        ].join('\n'),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        status: 'CORRECTION_REQUIRED',
        message: 'Correction request sent to student.',
      });
    }

    if (action === 'REJECT') {
      const reason = String(body.rejectionReason || '').trim().slice(0, 500);
      if (reason.length < 5) {
        return NextResponse.json({ error: 'A mandatory rejection reason is required.' }, { status: 400 });
      }
      if (prevStatus === 'REJECTED') {
        return NextResponse.json({ success: true, alreadyRejected: true });
      }
      if (prevStatus === 'APPROVED') {
        return NextResponse.json({ error: 'Cannot reject an already approved registration. Contact Super Admin.' }, { status: 409 });
      }

      await prisma.registration.update({
        where: { id: reg.id },
        data: {
          status: 'REJECTED',
          schoolVerificationStatus: 'REJECTED',
          applicationStatus: 'REJECTED_BY_SCHOOL',
          verificationDecision: 'REJECTED',
          rejectionReason: reason,
          verificationRemarks: reason,
          verifiedById: session.userId,
          verifiedByName: session.name,
          verifiedByRole: session.role,
          schoolVerifiedAt: now,
        },
      });

      await logVerificationEvent({
        registrationId: reg.id,
        schoolId: reg.schoolId,
        actorUserId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        action: 'REJECTED',
        previousStatus: prevStatus,
        newStatus: 'REJECTED',
        remarks: reason,
      });

      const refundResult = await initiateIdempotentRefund({
        registrationId: reg.id,
        reason,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'SCHOOL_VERIFICATION_REJECTED',
        entity: 'Registration',
        entityId: reg.id,
        details: { regNumber: reg.regNumber, reason, refundOk: refundResult.ok },
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        status: 'REJECTED',
        refund: refundResult,
        message: 'Application rejected and fee refund workflow automatically initiated (target: 24–48 hours).',
      });
    }

    return NextResponse.json({ error: 'Unsupported verification action.' }, { status: 400 });
  } catch (err) {
    console.error('[school/verifications] Error:', err);
    return NextResponse.json({ error: 'Verification action failed.' }, { status: 500 });
  }
}
