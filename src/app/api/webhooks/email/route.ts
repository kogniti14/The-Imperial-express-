import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/email
 * Handles Resend email lifecycle webhooks so Super Admin ALWAYS sees THREE
 * SEPARATE delivery milestones (never conflated into a single "Sent" status!):
 *   1. Accepted by Provider (`acceptedAt`, `ACCEPTED_BY_PROVIDER`)
 *   2. Delivered            (`deliveredAt`, `DELIVERED`)
 *   3. Opened               (`openedAt`, `OPENED`)
 * Plus `BOUNCED` / `SUPPRESSED` failures.
 */
export async function POST(req: Request) {
  try {
    // Optional shared secret / webhook verification check
    const secret = process.env.EMAIL_WEBHOOK_SECRET?.trim();
    if (secret) {
      const provided =
        req.headers.get('x-webhook-secret')?.trim() ||
        req.headers.get('svix-signature')?.trim() ||
        '';
      if (!provided || (req.headers.get('x-webhook-secret') && provided !== secret)) {
        return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
      }
    }

    const payload = await req.json();
    const type = String(payload?.type || '').toLowerCase();
    const data = payload?.data || {};
    const messageId = typeof data?.email_id === 'string' ? data.email_id : typeof data?.id === 'string' ? data.id : null;

    if (!messageId || !type) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const log = await prisma.notificationLog.findFirst({
      where: { providerMessageId: messageId },
      orderBy: { createdAt: 'desc' },
    });
    if (!log) {
      return NextResponse.json({ ok: true, matched: false });
    }

    const now = new Date();
    if (type === 'email.sent') {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          acceptedAt: log.acceptedAt || now,
          ...(log.status === 'QUEUED' || log.status === 'PROCESSING' ? { status: 'ACCEPTED_BY_PROVIDER' } : {}),
        },
      });
    } else if (type === 'email.delivered') {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          deliveredAt: log.deliveredAt || now,
          status: log.openedAt ? 'OPENED' : 'DELIVERED',
        },
      });
    } else if (type === 'email.opened') {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          openedAt: log.openedAt || now,
          ...(log.status !== 'BOUNCED' && log.status !== 'SUPPRESSED' ? { status: 'OPENED' } : {}),
        },
      });
    } else if (type === 'email.bounced') {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          bouncedAt: now,
          status: 'BOUNCED',
          error: typeof data?.bounce?.message === 'string' ? data.bounce.message.slice(0, 300) : 'Email bounced by receiving mail server.',
        },
      });
    } else if (type === 'email.complained') {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          status: 'SUPPRESSED',
          error: 'Recipient marked message as spam / complained.',
        },
      });
    } else if (type === 'email.delivery_delayed') {
      await prisma.notificationLog.update({
        where: { id: log.id },
        data: {
          error: 'Temporary delivery delay reported by provider; provider will retry.',
        },
      });
    }

    return NextResponse.json({ ok: true, matched: true, logId: log.id, event: type });
  } catch (err) {
    console.error('[webhooks/email] Error:', err);
    return NextResponse.json({ error: 'Webhook processing error.' }, { status: 400 });
  }
}
