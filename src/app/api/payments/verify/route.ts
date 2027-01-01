import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { verifyRazorpaySignature } from '@/lib/payment';
import { validatePaymentModeForRequest } from '@/lib/payment-policy';
import { isOnlinePaymentEnabled, ONLINE_PAYMENT_COMING_SOON_MESSAGE } from '@/lib/online-payment-config';
import { sendPaymentConfirmationEmails } from '@/lib/payment-emails';
import { sendEmailNotification } from '@/lib/notifications';
import {
  getSchoolVerificationDeadlineHours,
  logVerificationEvent,
  STUDENT_SUBMITTED_MESSAGE,
} from '@/lib/school-verification';
import { generateOrderRef, randomToken, formatDate } from '@/lib/utils';

const verifySchema = z.object({
  orderRef: z.string().min(3),
  method: z.enum(['UPI', 'CARD', 'NETBANKING', 'SANDBOX']).default('UPI'),
  outcome: z.enum(['SUCCESS', 'FAILED']).default('SUCCESS'),
  razorpayOrderId: z.string().optional(),
  razorpayPaymentId: z.string().optional(),
  razorpaySignature: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    // Master server-side switch: block ALL new online payment verifications when Coming Soon / Disabled
    if (!(await isOnlinePaymentEnabled())) {
      return NextResponse.json(
        {
          error: ONLINE_PAYMENT_COMING_SOON_MESSAGE,
          title: 'Online Payment – Coming Soon',
          code: 'ONLINE_PAYMENT_COMING_SOON',
        },
        { status: 503 }
      );
    }

    const body = await req.json();

    // Never permit Cash payment through the Online Gateway verification endpoint
    const modeCheck = validatePaymentModeForRequest({
      requestedMode: body?.paymentMode,
      requestedMethod: body?.method,
      source: 'INDIVIDUAL',
      role: 'STUDENT',
    });
    if (!modeCheck.ok) {
      return NextResponse.json({ error: modeCheck.error, code: 'CASH_NOT_ALLOWED_ON_ONLINE_VERIFY' }, { status: 403 });
    }

    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payment verification payload.' }, { status: 400 });
    }

    const d = parsed.data;
    const payment = await prisma.payment.findUnique({
      where: { orderRef: d.orderRef },
      include: {
        registration: {
          include: {
            student: { include: { user: true } },
            examination: true,
            school: true,
          },
        },
      },
    });

    if (!payment) {
      return NextResponse.json({ error: 'Payment order not found.' }, { status: 404 });
    }

    if (payment.status === 'SUCCESS') {
      return NextResponse.json({
        success: true,
        alreadyVerified: true,
        payment,
        regNumber: payment.registration?.regNumber,
      });
    }

    // If Razorpay is configured, strictly require cryptographic HMAC signature verification
    const razorpayConfigured = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
    if (payment.gateway === 'RAZORPAY' && razorpayConfigured) {
      if (!d.razorpayOrderId || !d.razorpayPaymentId || !d.razorpaySignature) {
        return NextResponse.json({ error: 'Missing Razorpay signature verification fields.' }, { status: 400 });
      }
      const valid = verifyRazorpaySignature({
        orderId: d.razorpayOrderId,
        paymentId: d.razorpayPaymentId,
        signature: d.razorpaySignature,
      });
      if (!valid) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', gatewayPayload: 'Signature verification failed' },
        });
        if (payment.registrationId) {
          await prisma.registration.update({
            where: { id: payment.registrationId },
            data: { paymentStatus: 'FAILED', status: 'PENDING_PAYMENT' },
          });
        }
        return NextResponse.json({ error: 'Payment signature verification failed. Registration was NOT confirmed.' }, { status: 400 });
      }
    }

    // Failed outcome never confirms registration
    if (d.outcome === 'FAILED') {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', method: d.method },
      });
      if (payment.registrationId) {
        await prisma.registration.update({
          where: { id: payment.registrationId },
          data: { paymentStatus: 'FAILED', status: 'PENDING_PAYMENT' },
        });
      }
      if (payment.batchRef) {
        await prisma.registration.updateMany({
          where: { batchRef: payment.batchRef },
          data: { paymentStatus: 'FAILED', status: 'PENDING_PAYMENT' },
        });
      }
      return NextResponse.json(
        {
          success: false,
          status: 'FAILED',
          error: 'Payment failed. No registration has been confirmed. You may retry payment safely.',
        },
        { status: 402 }
      );
    }

    const txnRef = d.razorpayPaymentId || `SBX-${generateOrderRef()}`;
    const verifiedAt = new Date();

    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCESS',
        method: d.method,
        paymentMode: 'ONLINE',
        transactionRef: txnRef,
        verifiedAt,
        gatewayPayload: JSON.stringify({
          mode: razorpayConfigured ? 'RAZORPAY' : 'SANDBOX_VERIFICATION',
          verifiedAt: verifiedAt.toISOString(),
        }),
      },
    });

    // Notify info@theimperialexpress.com + payer for verified online payments
    sendPaymentConfirmationEmails({
      recipientEmail: payment.payerEmail,
      studentName: payment.registration?.student.fullName || payment.payerName,
      studentCode: payment.studentCode || payment.registration?.student.studentUid,
      schoolName: payment.registration?.student.schoolName || null,
      paymentMode: 'ONLINE',
      amount: payment.amount,
      paymentDate: verifiedAt,
      referenceNumber: txnRef,
      status: 'PAID',
    }).catch(() => null);

    let responseMessage = 'Payment verified successfully.';
    let schoolVerificationRequired = false;

    if (payment.registrationId && payment.registration) {
      const reg = payment.registration;
      const needsSchoolVerification = reg.mode === 'INDIVIDUAL' && Boolean(reg.schoolId);
      schoolVerificationRequired = needsSchoolVerification;

      if (needsSchoolVerification) {
        const deadlineHours = await getSchoolVerificationDeadlineHours();
        const dueAt = new Date(verifiedAt.getTime() + deadlineHours * 60 * 60 * 1000);

        await prisma.registration.update({
          where: { id: reg.id },
          data: {
            paymentStatus: 'PAID',
            status: 'PENDING_SCHOOL_VERIFICATION',
            schoolVerificationStatus: 'PENDING_SCHOOL_VERIFICATION',
            applicationStatus: 'PENDING_SCHOOL_VERIFICATION',
            submittedAt: verifiedAt,
            verificationDueAt: dueAt,
          },
        });

        await logVerificationEvent({
          registrationId: reg.id,
          schoolId: reg.schoolId,
          actorUserId: reg.student.userId,
          actorName: reg.student.fullName,
          actorRole: 'STUDENT',
          action: 'SUBMITTED',
          previousStatus: 'PENDING_PAYMENT',
          newStatus: 'PENDING_SCHOOL_VERIFICATION',
          remarks: `Payment verified (${txnRef}). Forwarded to ${reg.school?.schoolName || 'selected school'} for verification (SLA: ${deadlineHours}h).`,
        });

        responseMessage = STUDENT_SUBMITTED_MESSAGE;
      } else {
        await prisma.registration.update({
          where: { id: reg.id },
          data: {
            paymentStatus: 'PAID',
            status: 'APPROVED',
            schoolVerificationStatus: reg.mode === 'SCHOOL_BULK' ? 'APPROVED' : 'NOT_REQUIRED',
            applicationStatus: 'APPROVED_ACTIVE',
            submittedAt: verifiedAt,
            approvedAt: verifiedAt,
          },
        });
      }

      if (reg.couponCode) {
        await prisma.coupon.updateMany({
          where: { code: reg.couponCode },
          data: { usedCount: { increment: 1 } },
        });
      }

      const appUrl = process.env.APP_URL || new URL(req.url).origin;
      if (needsSchoolVerification) {
        await sendEmailNotification({
          to: reg.student.user.email,
          eventType: 'APPLICATION_PENDING_SCHOOL_VERIFICATION',
          userType: 'STUDENT',
          relatedEntity: 'Registration',
          relatedId: reg.regNumber,
          dedupeKey: `reg-pending-school:${reg.id}`,
          subject: `Application Submitted – Awaiting School Verification | ${reg.regNumber}`,
          message: [
            `Dear ${reg.student.fullName},`,
            '',
            STUDENT_SUBMITTED_MESSAGE,
            '',
            `--------------------------------------------------`,
            `Unique Student ID      : ${reg.student.studentUid}`,
            `Registration Number    : ${reg.regNumber}`,
            `Selected School        : ${reg.school?.schoolName || reg.student.schoolName} (${reg.school?.schoolCode || ''})`,
            `Examination            : ${reg.examination.title}`,
            `Payment Status         : PAID (INR ${payment.amount} | Ref: ${txnRef})`,
            `Verification Status    : Pending School Verification`,
            `Admit Card Status      : Not Released Yet`,
            `--------------------------------------------------`,
            '',
            `Note: Payment completion does NOT activate your exam registration. Your examination registration becomes active only after your school approves your School ID Card.`,
            '',
            `Track status: ${appUrl}/login/student`,
            `Support: info@theimperialexpress.com`,
          ].join('\n'),
        }).catch(() => {});

        if (reg.school?.schoolEmail) {
          await sendEmailNotification({
            to: reg.school.schoolEmail,
            eventType: 'SCHOOL_VERIFICATION_REQUEST',
            userType: 'SCHOOL',
            relatedEntity: 'Registration',
            relatedId: reg.regNumber,
            dedupeKey: `school-verify-req:${reg.id}`,
            subject: `Action Required: Student Examination Verification Request – ${reg.regNumber}`,
            message: [
              `Dear ${reg.school.principalName || reg.school.schoolName},`,
              '',
              `A student has submitted an examination registration naming your school and uploaded their School ID Card for verification.`,
              '',
              `Student Name     : ${reg.student.fullName} (${reg.student.studentUid})`,
              `Registration No  : ${reg.regNumber}`,
              `Class & Section  : Class ${reg.classLevel} - ${reg.section || 'A'}`,
              `Examination      : ${reg.examination.title}`,
              `Payment Status   : PAID (INR ${payment.amount})`,
              '',
              `Please log in to your School Portal → Verification Requests to review the uploaded School ID Card and Approve, Request Correction, or Reject within 48 hours.`,
              `${appUrl}/login/school`,
            ].join('\n'),
          }).catch(() => {});
        }
      } else {
        await sendEmailNotification({
          to: reg.student.user.email,
          subject: `Registration Approved & Confirmed – ${reg.regNumber} | THE IMPERIAL EXPRESS`,
          message: [
            `Dear ${reg.student.fullName},`,
            '',
            `Congratulations! Your payment has been verified and your registration is CONFIRMED.`,
            '',
            `--------------------------------------------------`,
            `Unique Student ID      : ${reg.student.studentUid}`,
            `Registration Number    : ${reg.regNumber}`,
            `Student Name           : ${reg.student.fullName}`,
            `Class & Section        : Class ${reg.classLevel} - ${reg.section || 'A'}`,
            `School Name            : ${reg.student.schoolName}`,
            `Examination            : ${reg.examination.title} (${reg.examination.shortTitle})`,
            `Exam Date & Time Slot  : ${formatDate(reg.examination.examDate)} | ${reg.examination.examTimeSlot}`,
            `Fee Paid               : INR ${payment.amount}`,
            `Transaction Reference  : ${txnRef}`,
            `Admit Card Status      : Not Released Yet (awaiting official Super Admin release)`,
            `--------------------------------------------------`,
            '',
            `Note: Your Admit Card has NOT been issued yet. Once the Super Admin officially releases Admit Cards, you will receive a separate email notification and can download it securely from your Student Dashboard.`,
            '',
            `Student Portal Login: ${appUrl}/login/student`,
            `Support: info@theimperialexpress.com`,
          ].join('\n'),
        }).catch(() => {});
      }
    }

    if (payment.batchRef) {
      await prisma.registration.updateMany({
        where: { batchRef: payment.batchRef },
        data: {
          paymentStatus: 'PAID',
          status: 'APPROVED',
          schoolVerificationStatus: 'APPROVED',
          applicationStatus: 'APPROVED_ACTIVE',
          approvedAt: verifiedAt,
        },
      });
    }

    await writeAuditLog({
      action: 'PAYMENT_VERIFIED',
      entity: 'Payment',
      entityId: payment.id,
      details: { orderRef: payment.orderRef, transactionRef: txnRef, amount: payment.amount, method: d.method, schoolVerificationRequired },
    });

    return NextResponse.json({
      success: true,
      status: 'SUCCESS',
      transactionRef: txnRef,
      orderRef: payment.orderRef,
      regNumber: payment.registration?.regNumber || null,
      rollNumber: null,
      admitCardStatus: 'NOT_RELEASED',
      schoolVerificationRequired,
      verificationStatus: schoolVerificationRequired ? 'PENDING_SCHOOL_VERIFICATION' : 'NOT_REQUIRED',
      message: responseMessage,
      studentUid: payment.registration?.student.studentUid || null,
      amount: payment.amount,
    });
  } catch (err) {
    console.error('Payment verify error:', err);
    return NextResponse.json({ error: 'Payment verification error.' }, { status: 500 });
  }
}

export async function GET() {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;
  const payments = await prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
  return NextResponse.json({ payments });
}
