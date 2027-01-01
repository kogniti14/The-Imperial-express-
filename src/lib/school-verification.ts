import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { sendEmailNotification } from '@/lib/notifications';
import { writeAuditLog } from '@/lib/auth';

export const SCHOOL_ID_CARD_MAX_BYTES = 4 * 1024 * 1024; // 4 MB
export const SCHOOL_CONFIRMATION_TEXT =
  'I confirm that the student belongs to our school and that the submitted details and School ID Card have been reviewed.';
export const STUDENT_SUBMITTED_MESSAGE =
  "Your examination registration has been successfully submitted. Your School ID Card and registration details have been forwarded to your school's portal for verification. Your examination registration will become active after school approval.";
export const STUDENT_APPROVED_MESSAGE =
  'Congratulations! Your school has successfully verified and approved your examination registration. Your examination registration is now active. You can access your examination-related information through your Student Dashboard.';
export const STUDENT_REJECTED_REFUND_MESSAGE =
  'Your school has not approved your examination registration. Your application has therefore been rejected. A refund of your examination registration fee has been initiated and is expected to be processed within 24–48 hours.';

export const COMMON_REJECTION_REASONS = [
  'Student does not belong to our school.',
  'Invalid School ID Card.',
  'Student information does not match school records.',
  'Student is not enrolled in the selected class.',
  'School cannot verify the submitted information.',
];

export type SchoolIdCardValidation =
  | { valid: true; mimeType: string; sizeBytes: number; dataUri: string }
  | { valid: false; error: string };

/**
 * Validates School ID Card uploads (PDF, JPG, JPEG, PNG) by declared MIME AND actual file magic bytes!
 */
export function validateSchoolIdCardDataUri(raw: unknown): SchoolIdCardValidation {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { valid: false, error: 'School ID Card upload is mandatory. Please upload PDF, JPG, JPEG, or PNG (max 4 MB).' };
  }
  const trimmed = raw.trim();
  const match = /^data:(application\/pdf|image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    return { valid: false, error: 'Invalid file format. Only PDF, JPG, JPEG, and PNG School ID Cards are accepted.' };
  }
  const declaredRaw = match[1].toLowerCase();
  const declared = declaredRaw === 'image/jpg' ? 'image/jpeg' : declaredRaw;
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

  if (buf.length < 32) {
    return { valid: false, error: 'Uploaded School ID Card file is empty or corrupted.' };
  }
  if (buf.length > SCHOOL_ID_CARD_MAX_BYTES) {
    return { valid: false, error: 'School ID Card file exceeds the 4 MB maximum limit.' };
  }

  const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;

  const signatureOk =
    (declared === 'application/pdf' && isPdf) ||
    (declared === 'image/jpeg' && isJpeg) ||
    (declared === 'image/png' && isPng);

  if (!signatureOk) {
    return { valid: false, error: 'File content does not match the declared PDF/JPG/PNG format.' };
  }

  return {
    valid: true,
    mimeType: declared,
    sizeBytes: buf.length,
    dataUri: `data:${declared};base64,${buf.toString('base64')}`,
  };
}

export async function getSchoolVerificationDeadlineHours(): Promise<number> {
  try {
    const s = await prisma.systemSetting.findUnique({ where: { key: 'school_verification_deadline_hours' } });
    const parsed = Number(s?.value || 48);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 720) return Math.round(parsed);
  } catch {}
  return 48;
}

export function generateRefundRef(): string {
  const yr = new Date().getFullYear();
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `IE-RFD-${yr}-${rnd}`;
}

export async function logVerificationEvent(input: {
  registrationId: string;
  schoolId?: string | null;
  actorUserId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  remarks?: string | null;
  isOverride?: boolean;
}) {
  return prisma.registrationVerificationEvent.create({
    data: {
      registrationId: input.registrationId,
      schoolId: input.schoolId || null,
      actorUserId: input.actorUserId || null,
      actorName: input.actorName,
      actorRole: input.actorRole,
      action: input.action,
      previousStatus: input.previousStatus || null,
      newStatus: input.newStatus || null,
      remarks: input.remarks || null,
      isOverride: Boolean(input.isOverride),
    },
  });
}

/**
 * Initiates an idempotent refund for a rejected PAID registration.
 * - DB-level @unique(paymentId) prevents duplicate refunds.
 * - NEVER refunds unpaid, failed, or already-refunded payments.
 * - NEVER claims SUCCESSFUL unless payment gateway explicitly confirms it.
 */
export async function initiateIdempotentRefund(input: {
  registrationId: string;
  reason: string;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
}) {
  const reg = await prisma.registration.findUnique({
    where: { id: input.registrationId },
    include: {
      student: { include: { user: true } },
      examination: true,
      school: true,
      payments: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!reg) return { ok: false as const, error: 'Registration not found.' };

  const paidPayment = reg.payments.find((p) => p.status === 'SUCCESS');
  if (!paidPayment || paidPayment.amount <= 0) {
    return {
      ok: true as const,
      skipped: true as const,
      reason: 'No paid fee transaction found (nothing to refund).',
    };
  }

  if (paidPayment.status === 'REFUNDED' || paidPayment.refundStatus === 'SUCCESSFUL') {
    return {
      ok: true as const,
      alreadyRefunded: true as const,
      refundRef: paidPayment.refundId,
    };
  }

  const existingRefund = await prisma.refundRequest.findUnique({
    where: { paymentId: paidPayment.id },
  });
  if (existingRefund) {
    return {
      ok: true as const,
      duplicatePrevented: true as const,
      refund: existingRefund,
    };
  }

  const now = new Date();
  const targetDueAt = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const refundRef = generateRefundRef();

  let status: 'INITIATED' | 'PROCESSING' | 'FAILED' = 'INITIATED';
  let gatewayRefundId: string | null = null;
  let failureReason: string | null = null;

  const rzpKey = process.env.RAZORPAY_KEY_ID?.trim();
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const isLiveRazorpay = paidPayment.gateway === 'RAZORPAY' && Boolean(rzpKey && rzpSecret && paidPayment.transactionRef);

  if (isLiveRazorpay) {
    try {
      const authHeader = `Basic ${Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64')}`;
      const rzpRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paidPayment.transactionRef!)}/refund`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(paidPayment.amount * 100),
          notes: {
            refundRef,
            regNumber: reg.regNumber,
            reason: input.reason.slice(0, 200),
          },
        }),
      });
      const rzpJson = await rzpRes.json().catch(() => ({}));
      if (rzpRes.ok && rzpJson?.id) {
        gatewayRefundId = String(rzpJson.id);
        status = rzpJson.status === 'processed' ? 'PROCESSING' : 'INITIATED';
      } else {
        status = 'FAILED';
        failureReason = rzpJson?.error?.description || `Razorpay refund HTTP ${rzpRes.status}`;
      }
    } catch (err) {
      status = 'FAILED';
      failureReason = err instanceof Error ? err.message : 'Payment gateway unreachable during refund';
    }
  } else {
    // Sandbox / unconfigured gateway — HONESTLY record as INITIATED (awaiting provider processing / reconciliation)
    status = 'INITIATED';
    gatewayRefundId = null;
  }

  const refund = await prisma.$transaction(async (tx) => {
    const created = await tx.refundRequest.create({
      data: {
        refundRef,
        registrationId: reg.id,
        paymentId: paidPayment.id,
        studentId: reg.studentId,
        schoolId: reg.schoolId,
        amount: paidPayment.amount,
        currency: paidPayment.currency,
        gateway: isLiveRazorpay ? 'RAZORPAY' : 'SANDBOX',
        gatewayRefundId,
        status,
        reason: input.reason.slice(0, 500),
        targetSlaHours: 48,
        targetDueAt,
        initiatedBy: input.actorName,
        initiatedAt: now,
        failureReason,
        attempts: 1,
        lastAttemptAt: now,
      },
    });

    await tx.payment.update({
      where: { id: paidPayment.id },
      data: {
        refundId: refundRef,
        refundStatus: status,
        refundAmount: paidPayment.amount,
        refundReason: input.reason.slice(0, 500),
        refundInitiatedAt: now,
        refundFailureReason: failureReason,
        refundAttempts: { increment: 1 },
      },
    });

    await tx.registration.update({
      where: { id: reg.id },
      data: {
        applicationStatus: status === 'FAILED' ? 'REFUND_FAILED' : 'REFUND_INITIATED',
      },
    });

    return created;
  });

  await logVerificationEvent({
    registrationId: reg.id,
    schoolId: reg.schoolId,
    actorUserId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    action: status === 'FAILED' ? 'REFUND_FAILED' : 'REFUND_INITIATED',
    previousStatus: 'REJECTED_BY_SCHOOL',
    newStatus: status === 'FAILED' ? 'REFUND_FAILED' : 'REFUND_INITIATED',
    remarks: failureReason ? `${refundRef} FAILED: ${failureReason}` : `${refundRef} initiated for INR ${paidPayment.amount} (${isLiveRazorpay ? 'Razorpay' : 'Sandbox'}). Target: 24–48 hours.`,
  });

  await writeAuditLog({
    userId: input.actorId || undefined,
    action: status === 'FAILED' ? 'REFUND_INITIATION_FAILED' : 'REFUND_INITIATED',
    entity: 'RefundRequest',
    entityId: refund.id,
    details: { refundRef, regNumber: reg.regNumber, paymentId: paidPayment.id, amount: paidPayment.amount, status, failureReason },
  });

  // Notify student + Super Admin (info@theimperialexpress.com)
  await sendEmailNotification({
    to: reg.student.user.email,
    eventType: status === 'FAILED' ? 'REFUND_FAILED' : 'REFUND_INITIATED',
    userType: 'STUDENT',
    relatedEntity: 'RefundRequest',
    relatedId: refundRef,
    dedupeKey: `refund-init:${refundRef}`,
    subject: `Examination Registration Rejected & Refund ${status === 'FAILED' ? 'Pending Action' : 'Initiated'} – ${reg.regNumber} | THE IMPERIAL EXPRESS`,
    message: [
      `Dear ${reg.student.fullName},`,
      '',
      STUDENT_REJECTED_REFUND_MESSAGE,
      '',
      `Registration No   : ${reg.regNumber}`,
      `Examination       : ${reg.examination.title}`,
      `Selected School   : ${reg.school?.schoolName || reg.student.schoolName}`,
      `Rejection Reason  : ${input.reason}`,
      `Refund Reference  : ${refundRef}`,
      `Refund Amount     : INR ${paidPayment.amount}`,
      `Refund Status     : ${status}`,
      `Target Timeline   : Within 24–48 hours (subject to payment gateway & banking processing)`,
      '',
      `Track your status in your Student Dashboard: https://theimperialexpress.com/login/student`,
      `Support: info@theimperialexpress.com`,
    ].join('\n'),
  }).catch(() => {});

  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || 'info@theimperialexpress.com';
  await sendEmailNotification({
    to: adminEmail,
    eventType: status === 'FAILED' ? 'REFUND_EXCEPTION_ADMIN' : 'SCHOOL_REJECTION_ADMIN',
    userType: 'ADMIN',
    relatedEntity: 'RefundRequest',
    relatedId: refundRef,
    dedupeKey: `refund-admin:${refundRef}`,
    subject: `${status === 'FAILED' ? '[ACTION REQUIRED] Refund Failed' : 'School Rejected Registration & Refund Initiated'} – ${reg.regNumber}`,
    message: [
      `A school rejected an examination registration.`,
      `Registration No : ${reg.regNumber}`,
      `Student         : ${reg.student.fullName} (${reg.student.studentUid})`,
      `School          : ${reg.school?.schoolName || reg.student.schoolName}`,
      `Reason          : ${input.reason}`,
      `Refund Ref      : ${refundRef} | INR ${paidPayment.amount} | Status: ${status}`,
      failureReason ? `Failure Reason  : ${failureReason}` : '',
    ].filter(Boolean).join('\n'),
  }).catch(() => {});

  return { ok: true as const, refund };
}
