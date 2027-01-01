import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import { buildXlsxBuffer } from '@/lib/excel';
import {
  initiateIdempotentRefund,
  logVerificationEvent,
  STUDENT_APPROVED_MESSAGE,
} from '@/lib/school-verification';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const filter = (sp.get('filter') || 'ALL').toUpperCase();
  const q = (sp.get('q') || '').trim().toLowerCase();

  const [applications, refunds] = await Promise.all([
    prisma.registration.findMany({
      where: {
        OR: [
          { schoolVerificationStatus: { not: 'NOT_REQUIRED' } },
          { mode: 'INDIVIDUAL' },
        ],
      },
      select: {
        id: true,
        regNumber: true,
        mode: true,
        classLevel: true,
        section: true,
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
        verifiedByRole: true,
        schoolVerifiedAt: true,
        verificationDueAt: true,
        submittedAt: true,
        resubmittedAt: true,
        schoolIdCardFileName: true,
        schoolIdCardUploadedAt: true,
        createdAt: true,
        student: { select: { id: true, studentUid: true, fullName: true, schoolName: true, user: { select: { email: true } } } },
        school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true, status: true } },
        examination: { select: { id: true, title: true, code: true } },
        payments: {
          select: { id: true, orderRef: true, transactionRef: true, amount: true, status: true, gateway: true, refundId: true, refundStatus: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        refundRequests: { take: 1 },
        verificationEvents: { orderBy: { createdAt: 'desc' }, take: 30 },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    }),
    prisma.refundRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
  ]);

  const now = Date.now();
  const summary = {
    totalApplications: applications.length,
    pendingSchoolVerification: applications.filter((a) => ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(a.schoolVerificationStatus)).length,
    approvedApplications: applications.filter((a) => a.schoolVerificationStatus === 'APPROVED').length,
    rejectedApplications: applications.filter((a) => a.schoolVerificationStatus === 'REJECTED').length,
    correctionRequired: applications.filter((a) => a.schoolVerificationStatus === 'CORRECTION_REQUIRED').length,
    activeRegistrations: applications.filter((a) => a.status === 'APPROVED' && a.paymentStatus === 'PAID').length,
    overdueVerification: applications.filter(
      (a) =>
        ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(a.schoolVerificationStatus) &&
        a.verificationDueAt &&
        a.verificationDueAt.getTime() < now
    ).length,
    refundPending: refunds.filter((r) => r.status === 'PENDING').length,
    refundInitiated: refunds.filter((r) => ['INITIATED', 'PROCESSING'].includes(r.status)).length,
    refundSuccessful: refunds.filter((r) => r.status === 'SUCCESSFUL').length,
    refundFailed: refunds.filter((r) => r.status === 'FAILED').length,
  };

  let filtered = applications;
  if (filter === 'PENDING') filtered = filtered.filter((a) => ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(a.schoolVerificationStatus));
  else if (filter === 'APPROVED') filtered = filtered.filter((a) => a.schoolVerificationStatus === 'APPROVED');
  else if (filter === 'REJECTED') filtered = filtered.filter((a) => a.schoolVerificationStatus === 'REJECTED');
  else if (filter === 'CORRECTION_REQUIRED') filtered = filtered.filter((a) => a.schoolVerificationStatus === 'CORRECTION_REQUIRED');
  else if (filter === 'ACTIVE') filtered = filtered.filter((a) => a.status === 'APPROVED' && a.paymentStatus === 'PAID');
  else if (filter === 'OVERDUE') filtered = filtered.filter((a) => ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(a.schoolVerificationStatus) && a.verificationDueAt && a.verificationDueAt.getTime() < now);
  else if (filter === 'REFUND_PENDING') filtered = filtered.filter((a) => a.refundRequests[0]?.status === 'PENDING');
  else if (filter === 'REFUND_INITIATED') filtered = filtered.filter((a) => ['INITIATED', 'PROCESSING'].includes(a.refundRequests[0]?.status || ''));
  else if (filter === 'REFUND_SUCCESSFUL') filtered = filtered.filter((a) => a.refundRequests[0]?.status === 'SUCCESSFUL');
  else if (filter === 'REFUND_FAILED') filtered = filtered.filter((a) => a.refundRequests[0]?.status === 'FAILED');

  if (q) {
    filtered = filtered.filter(
      (a) =>
        a.regNumber.toLowerCase().includes(q) ||
        a.student.fullName.toLowerCase().includes(q) ||
        a.student.studentUid.toLowerCase().includes(q) ||
        (a.school?.schoolName || a.student.schoolName || '').toLowerCase().includes(q) ||
        (a.refundRequests[0]?.refundRef || '').toLowerCase().includes(q)
    );
  }

  return NextResponse.json({
    summary,
    applications: filtered.map((a) => ({
      ...a,
      hasSchoolIdCard: Boolean(a.schoolIdCardFileName || a.schoolIdCardUploadedAt),
      schoolIdCardUrl: `/api/registrations/${a.id}/school-id-card`,
      isOverdue:
        ['PENDING_SCHOOL_VERIFICATION', 'RESUBMITTED'].includes(a.schoolVerificationStatus) &&
        Boolean(a.verificationDueAt && a.verificationDueAt.getTime() < now),
    })),
    refunds,
  });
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

    if (action === 'OVERRIDE_APPROVE' || action === 'OVERRIDE_REJECT') {
      const registrationId = String(body.registrationId || '');
      const reason = String(body.reason || '').trim().slice(0, 500);
      if (!registrationId || reason.length < 5) {
        return NextResponse.json({ error: 'Registration ID and a mandatory override reason are required.' }, { status: 400 });
      }
      const reg = await prisma.registration.findUnique({
        where: { id: registrationId },
        include: { student: { include: { user: true } }, examination: true, school: true },
      });
      if (!reg) return NextResponse.json({ error: 'Registration not found.' }, { status: 404 });

      const now = new Date();
      const prev = reg.schoolVerificationStatus;
      if (action === 'OVERRIDE_APPROVE') {
        await prisma.registration.update({
          where: { id: reg.id },
          data: {
            status: 'APPROVED',
            schoolVerificationStatus: 'APPROVED',
            applicationStatus: 'APPROVED_ACTIVE',
            verificationRemarks: `[SUPER ADMIN OVERRIDE] ${reason}`,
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
          action: 'OVERRIDE_APPROVE',
          previousStatus: prev,
          newStatus: 'APPROVED',
          remarks: `Super Admin override (original decision preserved in audit log): ${reason}`,
          isOverride: true,
        });
        await sendEmailNotification({
          to: reg.student.user.email,
          eventType: 'ADMIN_VERIFICATION_OVERRIDE',
          userType: 'STUDENT',
          relatedEntity: 'Registration',
          relatedId: reg.regNumber,
          subject: `Registration Approved & Active – ${reg.regNumber}`,
          message: `${STUDENT_APPROVED_MESSAGE}\n\nRegistration No: ${reg.regNumber}\nExamination: ${reg.examination.title}`,
        }).catch(() => {});
      } else {
        await prisma.registration.update({
          where: { id: reg.id },
          data: {
            status: 'REJECTED',
            schoolVerificationStatus: 'REJECTED',
            applicationStatus: 'REJECTED_BY_SCHOOL',
            rejectionReason: `[SUPER ADMIN OVERRIDE] ${reason}`,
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
          action: 'OVERRIDE_REJECT',
          previousStatus: prev,
          newStatus: 'REJECTED',
          remarks: `Super Admin override rejection: ${reason}`,
          isOverride: true,
        });
        await initiateIdempotentRefund({
          registrationId: reg.id,
          reason: `Super Admin override rejection: ${reason}`,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
        });
      }

      await writeAuditLog({
        userId: session.userId,
        action: `VERIFICATION_${action}`,
        entity: 'Registration',
        entityId: reg.id,
        details: { regNumber: reg.regNumber, previousStatus: prev, reason },
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: true, message: `Override (${action}) logged with full audit history.` });
    }

    if (action === 'MARK_REFUND_SUCCESS' || action === 'MARK_REFUND_FAILED' || action === 'RETRY_REFUND') {
      const refundId = String(body.refundId || '');
      const note = String(body.note || '').trim().slice(0, 400);
      const gatewayRefundId = String(body.gatewayRefundId || '').trim().slice(0, 120) || null;
      const rf = await prisma.refundRequest.findUnique({
        where: { id: refundId },
        include: {
          registration: { include: { student: { include: { user: true } }, examination: true } },
          payment: true,
        },
      });
      if (!rf) return NextResponse.json({ error: 'Refund record not found.' }, { status: 404 });

      const now = new Date();
      if (action === 'MARK_REFUND_SUCCESS') {
        if (rf.status === 'SUCCESSFUL') return NextResponse.json({ success: true, alreadySuccessful: true });
        await prisma.$transaction([
          prisma.refundRequest.update({
            where: { id: rf.id },
            data: {
              status: 'SUCCESSFUL',
              gatewayRefundId: gatewayRefundId || rf.gatewayRefundId,
              completedAt: now,
              reconciledById: session.userId,
              reconciledByName: session.name,
              reconciledNote: note || 'Confirmed & reconciled by Super Admin.',
              failureReason: null,
            },
          }),
          prisma.payment.update({
            where: { id: rf.paymentId },
            data: {
              status: 'REFUNDED',
              refundStatus: 'SUCCESSFUL',
              refundedAt: now,
              refundCompletedAt: now,
              refundFailureReason: null,
            },
          }),
          prisma.registration.update({
            where: { id: rf.registrationId },
            data: {
              paymentStatus: 'REFUNDED',
              applicationStatus: 'REFUND_SUCCESSFUL',
            },
          }),
        ]);
        await logVerificationEvent({
          registrationId: rf.registrationId,
          schoolId: rf.schoolId,
          actorUserId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          action: 'REFUND_SUCCESS',
          previousStatus: rf.status,
          newStatus: 'REFUND_SUCCESSFUL',
          remarks: `${rf.refundRef} confirmed successful (${gatewayRefundId || 'manual reconciliation'}). ${note}`,
        });
        await sendEmailNotification({
          to: rf.registration.student.user.email,
          eventType: 'REFUND_SUCCESSFUL',
          userType: 'STUDENT',
          relatedEntity: 'RefundRequest',
          relatedId: rf.refundRef,
          dedupeKey: `refund-success:${rf.refundRef}`,
          subject: `Refund Successful: INR ${rf.amount} – ${rf.refundRef} | THE IMPERIAL EXPRESS`,
          message: `Dear ${rf.registration.student.fullName},\n\nYour refund of INR ${rf.amount} for ${rf.registration.examination.title} (${rf.registration.regNumber}) has been confirmed as SUCCESSFUL.\n\nRefund Ref: ${rf.refundRef}${gatewayRefundId ? `\nGateway Refund ID: ${gatewayRefundId}` : ''}\n\nThank you for your patience.`,
        }).catch(() => {});
        return NextResponse.json({ success: true, message: `Refund ${rf.refundRef} marked SUCCESSFUL and student notified.` });
      }

      if (action === 'MARK_REFUND_FAILED') {
        await prisma.$transaction([
          prisma.refundRequest.update({
            where: { id: rf.id },
            data: { status: 'FAILED', failureReason: note || 'Marked failed by Super Admin', reconciledById: session.userId, reconciledByName: session.name },
          }),
          prisma.payment.update({ where: { id: rf.paymentId }, data: { refundStatus: 'FAILED', refundFailureReason: note || 'Marked failed by Super Admin' } }),
          prisma.registration.update({ where: { id: rf.registrationId }, data: { applicationStatus: 'REFUND_FAILED' } }),
        ]);
        return NextResponse.json({ success: true, message: `Refund ${rf.refundRef} marked FAILED.` });
      }

      if (action === 'RETRY_REFUND') {
        if (rf.status === 'SUCCESSFUL') return NextResponse.json({ error: 'Already refunded successfully.' }, { status: 409 });
        await prisma.$transaction([
          prisma.refundRequest.update({
            where: { id: rf.id },
            data: { status: 'INITIATED', attempts: { increment: 1 }, lastAttemptAt: now, failureReason: null, reconciledNote: note || 'Retry initiated by Super Admin' },
          }),
          prisma.payment.update({ where: { id: rf.paymentId }, data: { refundStatus: 'INITIATED', refundAttempts: { increment: 1 }, refundFailureReason: null } }),
          prisma.registration.update({ where: { id: rf.registrationId }, data: { applicationStatus: 'REFUND_INITIATED' } }),
        ]);
        await logVerificationEvent({
          registrationId: rf.registrationId,
          schoolId: rf.schoolId,
          actorUserId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          action: 'REFUND_INITIATED',
          previousStatus: rf.status,
          newStatus: 'REFUND_INITIATED',
          remarks: `Super Admin retried refund ${rf.refundRef}. ${note}`,
        });
        return NextResponse.json({ success: true, message: `Refund ${rf.refundRef} queued for retry (INITIATED).` });
      }
    }

    if (action === 'EXPORT_XLSX') {
      const rows = await prisma.registration.findMany({
        where: { OR: [{ schoolVerificationStatus: { not: 'NOT_REQUIRED' } }, { mode: 'INDIVIDUAL' }] },
        include: { student: true, school: true, examination: true, refundRequests: { take: 1 } },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });
      const buf = await buildXlsxBuffer(
        'Verification & Refunds',
        ['Reg Number', 'Student UID', 'Student Name', 'Class', 'School Code', 'School Name', 'Exam', 'Fee', 'Payment Status', 'Verification Status', 'Application Status', 'Rejection/Correction Reason', 'Refund Ref', 'Refund Status', 'Submitted Date'],
        rows.map((r) => [
          r.regNumber,
          r.student.studentUid,
          r.student.fullName,
          r.classLevel,
          r.school?.schoolCode || '',
          r.school?.schoolName || r.student.schoolName,
          r.examination.title,
          r.finalFee,
          r.paymentStatus,
          r.schoolVerificationStatus,
          r.applicationStatus,
          r.rejectionReason || r.correctionNote || '',
          r.refundRequests[0]?.refundRef || '',
          r.refundRequests[0]?.status || '',
          r.createdAt.toISOString().slice(0, 10),
        ])
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="Verification-And-Refunds-Report.xlsx"',
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[admin/verifications] Error:', err);
    return NextResponse.json({ error: 'Super Admin verification operation failed.' }, { status: 500 });
  }
}
