import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { sendPaymentConfirmationEmails } from '@/lib/payment-emails';

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] as const;

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const mode = (url.searchParams.get('mode') || '').toUpperCase();
  const status = (url.searchParams.get('status') || '').toUpperCase();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');

  const all = await prisma.payment.findMany({
    include: {
      school: { select: { id: true, schoolCode: true, schoolName: true } },
      registration: {
        select: {
          regNumber: true,
          mode: true,
          student: { select: { fullName: true, studentUid: true } },
          examination: { select: { shortTitle: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 1000,
  });

  let totalOnline = 0;
  let totalCash = 0;
  let totalCollected = 0;
  let pendingAmount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  let refundedAmount = 0;

  const schoolAgg = new Map<
    string,
    { schoolCode: string; schoolName: string; online: number; cash: number; pending: number; count: number }
  >();

  for (const p of all) {
    if (p.status === 'SUCCESS') {
      totalCollected += p.amount;
      if (p.paymentMode === 'CASH') totalCash += p.amount;
      else totalOnline += p.amount;
    } else if (p.status === 'CREATED' || p.status === 'PENDING_CASH_CONFIRMATION') {
      pendingAmount += p.amount;
      pendingCount += 1;
    } else if (p.status === 'FAILED') {
      failedCount += 1;
    } else if (p.status === 'REFUNDED') {
      refundedAmount += p.refundAmount || p.amount;
    }

    if (p.school) {
      const key = p.school.id;
      const cur = schoolAgg.get(key) || {
        schoolCode: p.school.schoolCode,
        schoolName: p.school.schoolName,
        online: 0,
        cash: 0,
        pending: 0,
        count: 0,
      };
      cur.count += 1;
      if (p.status === 'SUCCESS') {
        if (p.paymentMode === 'CASH') cur.cash += p.amount;
        else cur.online += p.amount;
      } else if (p.status === 'CREATED' || p.status === 'PENDING_CASH_CONFIRMATION') {
        cur.pending += p.amount;
      }
      schoolAgg.set(key, cur);
    }
  }

  const fromDt = from ? new Date(`${from}T00:00:00Z`) : null;
  const toDt = to ? new Date(`${to}T23:59:59Z`) : null;

  const filtered = all.filter((p) => {
    if (mode && mode !== 'ALL' && p.paymentMode !== mode) return false;
    if (status && status !== 'ALL' && p.status !== status) return false;
    if (fromDt && p.createdAt < fromDt) return false;
    if (toDt && p.createdAt > toDt) return false;
    if (q) {
      const hay = [
        p.orderRef,
        p.transactionRef || '',
        p.cashReceiptNumber || '',
        p.payerName,
        p.payerEmail,
        p.studentCode || '',
        p.schoolCode || '',
        p.school?.schoolName || '',
        p.school?.schoolCode || '',
        p.registration?.student.studentUid || '',
        p.registration?.student.fullName || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    summary: {
      totalOnline,
      totalCash,
      totalCollected,
      pendingAmount,
      pendingCount,
      failedCount,
      refundedAmount,
      totalCount: all.length,
    },
    schoolReport: Array.from(schoolAgg.values()).sort((a, b) => b.online + b.cash - (a.online + a.cash)),
    payments: filtered,
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const { action, paymentId, reason, refundAmount } = body || {};
  if (!paymentId) return NextResponse.json({ error: 'Payment ID required.' }, { status: 400 });

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      school: { select: { schoolName: true } },
      registration: { include: { student: { select: { fullName: true, studentUid: true, schoolName: true } } } },
    },
  });
  if (!payment) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });

  if (action === 'confirm_cash') {
    if (payment.paymentMode !== 'CASH' || !payment.cashReceiptNumber) {
      return NextResponse.json({ error: 'Only recorded cash receipts can be confirmed here.' }, { status: 400 });
    }
    const now = new Date();
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCESS',
        confirmedById: session.userId,
        confirmedByName: session.name,
        confirmedAt: now,
        verifiedAt: now,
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
      action: 'ADMIN_CONFIRM_CASH_PAYMENT',
      entity: 'Payment',
      entityId: payment.id,
      details: { cashReceiptNumber: payment.cashReceiptNumber, amount: payment.amount },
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
      status: 'PAID (ADMIN CONFIRMED)',
      collectedByName: payment.collectedByName,
    });
    return NextResponse.json({ success: true });
  }

  if (action === 'refund') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'REFUNDED',
        refundedAt: new Date(),
        refundAmount: Number(refundAmount || payment.amount),
        refundReason: String(reason || 'Approved administrative refund').slice(0, 500),
      },
    });
    await writeAuditLog({
      userId: session.userId,
      action: 'ADMIN_PAYMENT_REFUND',
      entity: 'Payment',
      entityId: payment.id,
      details: { amount: Number(refundAmount || payment.amount), reason },
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Unsupported payment action.' }, { status: 400 });
}
