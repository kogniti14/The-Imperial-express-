import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { verifyRazorpayWebhook } from '@/lib/payment';
import { writeAuditLog } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature') || '';

    if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
      return NextResponse.json(
        { error: 'Webhook secret not configured. Set RAZORPAY_WEBHOOK_SECRET in environment variables.' },
        { status: 503 }
      );
    }

    if (!verifyRazorpayWebhook(rawBody, signature)) {
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
    }

    const event = JSON.parse(rawBody);
    const paymentEntity = event?.payload?.payment?.entity;
    const orderRef = paymentEntity?.notes?.orderRef;

    if (event.event === 'payment.captured' && orderRef) {
      const payment = await prisma.payment.findUnique({ where: { orderRef } });
      if (payment && payment.status !== 'SUCCESS') {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'SUCCESS',
            transactionRef: paymentEntity.id,
            method: (paymentEntity.method || 'UPI').toUpperCase(),
            verifiedAt: new Date(),
            gatewayPayload: rawBody.slice(0, 2000),
          },
        });
        if (payment.registrationId) {
          await prisma.registration.update({
            where: { id: payment.registrationId },
            data: { paymentStatus: 'PAID', status: 'APPROVED', approvedAt: new Date() },
          });
        }
        await writeAuditLog({
          action: 'WEBHOOK_PAYMENT_CAPTURED',
          entity: 'Payment',
          entityId: payment.id,
          details: { orderRef, txnId: paymentEntity.id },
        });
      }
    } else if (event.event === 'payment.failed' && orderRef) {
      const payment = await prisma.payment.findUnique({ where: { orderRef } });
      if (payment && payment.status !== 'SUCCESS') {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', gatewayPayload: rawBody.slice(0, 2000) },
        });
        if (payment.registrationId) {
          await prisma.registration.update({
            where: { id: payment.registrationId },
            data: { paymentStatus: 'FAILED', status: 'PENDING_PAYMENT' },
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 400 });
  }
}
