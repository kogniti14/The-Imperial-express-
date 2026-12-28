import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { verifyRazorpaySignature } from '@/lib/payment';
import { validatePaymentModeForRequest } from '@/lib/payment-policy';
import { sendPaymentConfirmationEmails } from '@/lib/payment-emails';
import { sendEmailNotification } from '@/lib/notifications';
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

    if (payment.registrationId && payment.registration) {
      await prisma.registration.update({
        where: { id: payment.registrationId },
        data: {
          paymentStatus: 'PAID',
          status: 'APPROVED',
          approvedAt: verifiedAt,
        },
      });

      // CRITICAL RULE: Registration & payment confirmation NEVER auto-issue,
      // auto-publish, or auto-email an Admit Card. Only Super Admin releases Admit Cards.
      if (payment.registration.couponCode) {
        await prisma.coupon.updateMany({
          where: { code: payment.registration.couponCode },
          data: { usedCount: { increment: 1 } },
        });
      }

      const appUrl = process.env.APP_URL || new URL(req.url).origin;
      await sendEmailNotification({
        to: payment.registration.student.user.email,
        subject: `Registration Approved & Confirmed – ${payment.registration.regNumber} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${payment.registration.student.fullName},`,
          '',
          `Congratulations! Your payment has been verified and your registration is CONFIRMED.`,
          '',
          `--------------------------------------------------`,
          `Unique Student ID      : ${payment.registration.student.studentUid}`,
          `Registration Number    : ${payment.registration.regNumber}`,
          `Student Name           : ${payment.registration.student.fullName}`,
          `Class & Section        : Class ${payment.registration.classLevel} - ${payment.registration.section || 'A'}`,
          `School Name            : ${payment.registration.student.schoolName}`,
          `Examination            : ${payment.registration.examination.title} (${payment.registration.examination.shortTitle})`,
          `Exam Date & Time Slot  : ${formatDate(payment.registration.examination.examDate)} | ${payment.registration.examination.examTimeSlot}`,
          `Fee Paid               : INR ${payment.amount}`,
          `Transaction Reference  : ${txnRef}`,
          `Admit Card Status      : Not Released Yet (awaiting official Super Admin release)`,
          `--------------------------------------------------`,
          '',
          `Note: Your Admit Card has NOT been issued yet. Once the Super Admin officially releases Admit Cards, you will receive a separate email notification and can download it securely from your Student Dashboard.`,
          '',
          `Student Portal Login (use Email, Mobile, or Student ID ${payment.registration.student.studentUid}):`,
          `${appUrl}/login/student`,
          '',
          `For any support, contact info@theimperialexpress.com.`,
          '',
          `Warm regards,`,
          `THE IMPERIAL EXPRESS – Assessment Council`,
        ].join('\n'),
      });
    }

    if (payment.batchRef) {
      await prisma.registration.updateMany({
        where: { batchRef: payment.batchRef },
        data: { paymentStatus: 'PAID', status: 'APPROVED', approvedAt: verifiedAt },
      });
    }

    await writeAuditLog({
      action: 'PAYMENT_VERIFIED',
      entity: 'Payment',
      entityId: payment.id,
      details: { orderRef: payment.orderRef, transactionRef: txnRef, amount: payment.amount, method: d.method },
    });

    return NextResponse.json({
      success: true,
      status: 'SUCCESS',
      transactionRef: txnRef,
      orderRef: payment.orderRef,
      regNumber: payment.registration?.regNumber || null,
      rollNumber: null,
      admitCardStatus: 'NOT_RELEASED',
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
