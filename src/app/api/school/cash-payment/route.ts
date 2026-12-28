import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import {
  CASH_CONFIRM_ROLES,
  INDIVIDUAL_CASH_BLOCK_MESSAGE,
  SCHOOL_PAYMENT_ROLES,
  generateCashReceiptNumber,
} from '@/lib/payment-policy';
import { sendPaymentConfirmationEmails } from '@/lib/payment-emails';

const recordSchema = z.object({
  action: z.literal('record_cash'),
  orderRef: z.string().min(3),
  amountReceived: z.number().positive(),
  collectionDate: z.string().min(4),
  collectedByName: z.string().min(2, 'Collecting representative name is required'),
  notes: z.string().max(500).optional(),
});

const confirmSchema = z.object({
  action: z.literal('confirm_cash'),
  paymentId: z.string().min(3),
  notes: z.string().max(500).optional(),
});

/**
 * School Portal Cash Payment API
 * STRICT SECURITY:
 *  - Individual students (STUDENT role) are ALWAYS blocked with HTTP 403!
 *  - Only SCHOOL_COORDINATOR / TEACHER / ADMIN / SUPER_ADMIN may record cash for school registrations.
 *  - Confirmed (SUCCESS) payment records are immutable for school users.
 */
export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  if (!SCHOOL_PAYMENT_ROLES.has(session.role)) {
    return NextResponse.json(
      { error: INDIVIDUAL_CASH_BLOCK_MESSAGE, code: 'CASH_FORBIDDEN_FOR_ROLE' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    if (body?.action === 'record_cash') {
      const parsed = recordSchema.safeParse({
        ...body,
        amountReceived: Number(body.amountReceived),
      });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid cash payment details.' },
          { status: 400 }
        );
      }

      const d = parsed.data;
      const payment = await prisma.payment.findUnique({
        where: { orderRef: d.orderRef },
        include: {
          school: { select: { id: true, userId: true, schoolCode: true, schoolName: true } },
          registration: { select: { id: true, studentId: true, mode: true, schoolId: true } },
        },
      });

      if (!payment) {
        return NextResponse.json({ error: 'Payment order not found.' }, { status: 404 });
      }

      // Block cash on individual student registrations even if an authorized user calls the API!
      if (payment.registrationSource === 'INDIVIDUAL' && !payment.schoolId && !payment.batchRef) {
        return NextResponse.json(
          { error: INDIVIDUAL_CASH_BLOCK_MESSAGE, code: 'CASH_FORBIDDEN_FOR_INDIVIDUAL_SOURCE' },
          { status: 403 }
        );
      }

      // Ensure school coordinator can only record cash for their own school!
      if (session.role === 'SCHOOL_COORDINATOR') {
        const ownSchool = await prisma.school.findUnique({ where: { userId: session.userId } });
        if (!ownSchool || payment.schoolId !== ownSchool.id) {
          return NextResponse.json(
            { error: 'You are only authorized to record cash payments for your own school.' },
            { status: 403 }
          );
        }
      }

      // Prevent duplicate cash receipts or editing already confirmed payments
      if (payment.status === 'SUCCESS') {
        return NextResponse.json(
          { error: 'This payment is already confirmed and cannot be modified by a school account.' },
          { status: 409 }
        );
      }
      if (payment.cashReceiptNumber) {
        return NextResponse.json(
          { error: `Duplicate cash receipt prevented. Receipt ${payment.cashReceiptNumber} is already recorded.` },
          { status: 409 }
        );
      }

      // Generate unique cash receipt number (collision-safe)
      let receiptNumber = generateCashReceiptNumber(payment.school?.schoolCode || payment.schoolCode);
      for (let i = 0; i < 6; i++) {
        const dup = await prisma.payment.findUnique({ where: { cashReceiptNumber: receiptNumber } });
        if (!dup) break;
        receiptNumber = generateCashReceiptNumber(payment.school?.schoolCode || payment.schoolCode);
      }

      const collectionDt = new Date(d.collectionDate);
      const updated = await prisma.payment.update({
        where: { id: payment.id },
        data: {
          paymentMode: 'CASH',
          registrationSource: 'SCHOOL_BULK',
          gateway: 'SCHOOL_CASH',
          method: 'CASH',
          status: 'PENDING_CASH_CONFIRMATION',
          cashReceiptNumber: receiptNumber,
          transactionRef: receiptNumber,
          collectedByName: d.collectedByName.trim(),
          collectedByRole: session.role,
          collectedByUserId: session.userId,
          collectionDate: Number.isNaN(collectionDt.getTime()) ? new Date() : collectionDt,
          schoolCode: payment.school?.schoolCode || payment.schoolCode || null,
          notes: d.notes?.trim() || `Cash received INR ${d.amountReceived} by ${d.collectedByName.trim()}`,
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'CASH_PAYMENT_RECORDED',
        entity: 'Payment',
        entityId: payment.id,
        details: {
          orderRef: payment.orderRef,
          cashReceiptNumber: receiptNumber,
          amountReceived: d.amountReceived,
          collectedByName: d.collectedByName.trim(),
        },
      });

      return NextResponse.json({
        success: true,
        payment: updated,
        cashReceiptNumber: receiptNumber,
        message: `Cash receipt ${receiptNumber} recorded. Status is Pending Confirmation until confirmed by the authorized School Coordinator or Administrator.`,
      });
    }

    if (body?.action === 'confirm_cash') {
      if (!CASH_CONFIRM_ROLES.has(session.role)) {
        return NextResponse.json(
          { error: 'Only an authorized School Coordinator or Administrator can confirm a cash receipt.' },
          { status: 403 }
        );
      }

      const parsed = confirmSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid confirmation request.' }, { status: 400 });
      }

      const payment = await prisma.payment.findUnique({
        where: { id: parsed.data.paymentId },
        include: {
          school: { select: { id: true, userId: true, schoolName: true, schoolCode: true } },
          registration: {
            include: { student: { select: { fullName: true, studentUid: true, schoolName: true } } },
          },
        },
      });
      if (!payment) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
      if (payment.paymentMode !== 'CASH' || !payment.cashReceiptNumber) {
        return NextResponse.json(
          { error: 'Cash receipt must be recorded before confirming payment.' },
          { status: 400 }
        );
      }
      if (payment.status === 'SUCCESS') {
        return NextResponse.json({ success: true, alreadyConfirmed: true, payment });
      }

      if (session.role === 'SCHOOL_COORDINATOR') {
        const ownSchool = await prisma.school.findUnique({ where: { userId: session.userId } });
        if (!ownSchool || payment.schoolId !== ownSchool.id) {
          return NextResponse.json({ error: 'Not authorized for this school.' }, { status: 403 });
        }
      }

      const now = new Date();
      const confirmed = await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'SUCCESS',
          confirmedById: session.userId,
          confirmedByName: session.name,
          confirmedAt: now,
          verifiedAt: now,
          notes: parsed.data.notes ? `${payment.notes || ''} | Confirmed: ${parsed.data.notes}`.trim() : payment.notes,
        },
      });

      if (payment.registrationId) {
        await prisma.registration.update({
          where: { id: payment.registrationId },
          data: { paymentStatus: 'PAID', status: 'APPROVED', approvedAt: now },
        });
      }
      if (payment.batchRef) {
        await prisma.registration.updateMany({
          where: { batchRef: payment.batchRef },
          data: { paymentStatus: 'PAID', status: 'APPROVED', approvedAt: now },
        });
      }

      await writeAuditLog({
        userId: session.userId,
        action: 'CASH_PAYMENT_CONFIRMED',
        entity: 'Payment',
        entityId: payment.id,
        details: {
          cashReceiptNumber: payment.cashReceiptNumber,
          amount: payment.amount,
          confirmedBy: session.name,
        },
      });

      await sendPaymentConfirmationEmails({
        recipientEmail: payment.payerEmail,
        studentName: payment.registration?.student.fullName || payment.payerName,
        studentCode: payment.studentCode || payment.registration?.student.studentUid,
        schoolName: payment.school?.schoolName || payment.registration?.student.schoolName,
        paymentMode: 'CASH',
        amount: payment.amount,
        paymentDate: payment.collectionDate || now,
        referenceNumber: payment.cashReceiptNumber,
        status: 'PAID (CONFIRMED)',
        collectedByName: payment.collectedByName,
      });

      return NextResponse.json({ success: true, payment: confirmed });
    }

    return NextResponse.json({ error: 'Unsupported cash payment action.' }, { status: 400 });
  } catch (err) {
    console.error('[school/cash-payment] Error:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Could not process cash payment.' }, { status: 500 });
  }
}
