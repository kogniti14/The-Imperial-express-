import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import { getEmailProviderStatus, sendEmailNotification } from '@/lib/notifications';
import { ensureDefaultEmailTemplates } from '@/lib/email-templates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const view = sp.get('view') || 'logs';
  const providerStatus = getEmailProviderStatus();

  if (view === 'templates') {
    await ensureDefaultEmailTemplates();
    const templates = await prisma.notificationTemplate.findMany({
      orderBy: { code: 'asc' },
    });
    return NextResponse.json({ providerStatus, templates });
  }

  const statusFilter = (sp.get('status') || '').trim().toUpperCase();
  const eventFilter = (sp.get('eventType') || '').trim().toUpperCase();
  const q = (sp.get('q') || '').trim().toLowerCase();

  const allLogs = await prisma.notificationLog.findMany({
    where: { channel: 'EMAIL' },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });

  // THREE DISTINCT LIFECYCLE COUNTS (never conflated!)
  const summary = {
    total: allLogs.length,
    acceptedByProvider: allLogs.filter((l) => Boolean(l.acceptedAt) || ['ACCEPTED_BY_PROVIDER', 'SENT', 'DELIVERED', 'OPENED'].includes(l.status)).length,
    delivered: allLogs.filter((l) => Boolean(l.deliveredAt) || ['DELIVERED', 'OPENED'].includes(l.status)).length,
    opened: allLogs.filter((l) => Boolean(l.openedAt) || l.status === 'OPENED').length,
    failedOrBounced: allLogs.filter((l) => ['FAILED', 'BOUNCED', 'SUPPRESSED'].includes(l.status)).length,
    notConfigured: allLogs.filter((l) => l.status === 'LOGGED_NOT_CONFIGURED').length,
  };

  let filtered = allLogs;
  if (statusFilter) {
    if (statusFilter === 'ACCEPTED_BY_PROVIDER') {
      filtered = filtered.filter((l) => l.status === 'ACCEPTED_BY_PROVIDER' || l.status === 'SENT');
    } else if (statusFilter === 'DELIVERED') {
      filtered = filtered.filter((l) => Boolean(l.deliveredAt) || l.status === 'DELIVERED' || l.status === 'OPENED');
    } else if (statusFilter === 'OPENED') {
      filtered = filtered.filter((l) => Boolean(l.openedAt) || l.status === 'OPENED');
    } else {
      filtered = filtered.filter((l) => l.status === statusFilter);
    }
  }
  if (eventFilter) filtered = filtered.filter((l) => (l.eventType || l.templateCode || '').toUpperCase().includes(eventFilter));
  if (q) {
    filtered = filtered.filter((l) =>
      [l.recipient, l.subject, l.relatedId, l.eventType, l.providerMessageId].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }

  return NextResponse.json({
    providerStatus,
    summary,
    logs: filtered.slice(0, 200),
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
    const action = String(body.action || '');

    if (action === 'save_template') {
      const code = String(body.code || '').trim().toUpperCase();
      const subject = String(body.subject || '').trim();
      const tplBody = String(body.body || '').trim();
      const isActive = body.isActive !== false;
      if (!code || !subject || !tplBody) {
        return NextResponse.json({ error: 'Template code, subject, and body are required.' }, { status: 400 });
      }
      const saved = await prisma.notificationTemplate.update({
        where: { code },
        data: { subject, body: tplBody, isActive },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'EMAIL_TEMPLATE_UPDATED',
        entity: 'NotificationTemplate',
        entityId: saved.id,
        details: { code, isActive },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, template: saved });
    }

    if (action === 'retry_log') {
      const logId = String(body.logId || '');
      const log = await prisma.notificationLog.findUnique({ where: { id: logId } });
      if (!log) return NextResponse.json({ error: 'Notification log not found.' }, { status: 404 });

      // SECURITY RULE: Never resend stale OTP codes via retry!
      if (log.eventType === 'EMAIL_OTP' || log.templateCode === 'EMAIL_OTP' || log.eventType === 'PASSWORD_RESET') {
        return NextResponse.json(
          { error: 'OTP & password-reset emails cannot be retried manually for security reasons. Ask the user to request a fresh code.' },
          { status: 400 }
        );
      }

      const res = await sendEmailNotification({
        to: log.recipient,
        eventType: log.eventType || 'RETRY_NOTIFICATION',
        userType: (log.userType as any) || undefined,
        relatedEntity: log.relatedEntity || undefined,
        relatedId: log.relatedId || undefined,
        subject: log.subject || 'Notification from THE IMPERIAL EXPRESS',
        message: log.message,
      });

      await prisma.notificationLog.update({
        where: { id: log.id },
        data: { retryCount: { increment: 1 }, lastRetryAt: new Date() },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'EMAIL_NOTIFICATION_RETRY',
        entity: 'NotificationLog',
        entityId: log.id,
        details: { recipient: log.recipient, outcome: res.deliveryStage },
        status: res.delivered ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: res.delivered, deliveryStage: res.deliveryStage, error: 'error' in res ? res.error : undefined });
    }

    if (action === 'bulk_retry') {
      const logIds: string[] = Array.isArray(body.logIds) ? body.logIds.map(String).filter(Boolean) : [];
      if (logIds.length === 0) return NextResponse.json({ error: 'Select at least one notification log.' }, { status: 400 });
      const logs = await prisma.notificationLog.findMany({ where: { id: { in: logIds } } });
      let succeeded = 0;
      const failed: Array<{ id: string; reason: string }> = [];
      for (const lg of logs) {
        if (['EMAIL_OTP', 'PASSWORD_RESET'].includes(lg.eventType || lg.templateCode || '')) {
          failed.push({ id: lg.recipient, reason: 'OTP emails cannot be retried for security' });
          continue;
        }
        if (!['FAILED', 'LOGGED_NOT_CONFIGURED'].includes(lg.status)) {
          failed.push({ id: lg.recipient, reason: `Status ${lg.status} is not eligible for retry` });
          continue;
        }
        const res = await sendEmailNotification({
          to: lg.recipient,
          eventType: lg.eventType || 'RETRY_NOTIFICATION',
          userType: (lg.userType as any) || undefined,
          relatedEntity: lg.relatedEntity || undefined,
          relatedId: lg.relatedId || undefined,
          subject: lg.subject || 'Notification from THE IMPERIAL EXPRESS',
          message: lg.message,
        });
        await prisma.notificationLog.update({
          where: { id: lg.id },
          data: { retryCount: { increment: 1 }, lastRetryAt: new Date() },
        });
        if (res.delivered) succeeded++;
        else failed.push({ id: lg.recipient, reason: res.deliveryStage });
      }
      await writeAuditLog({
        userId: session.userId,
        action: 'EMAIL_NOTIFICATIONS_BULK_RETRY',
        entity: 'NotificationLog',
        details: { succeeded, failedCount: failed.length },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, succeeded, failed });
    }

    if (action === 'test_email') {
      const to = String(body.to || session.email || 'info@theimperialexpress.com').trim();
      const res = await sendEmailNotification({
        to,
        eventType: 'SYSTEM_TEST_EMAIL',
        userType: 'ADMIN',
        subject: 'Email System Verification Test | THE IMPERIAL EXPRESS',
        message: `This is a test email triggered by Super Admin (${session.email}) at ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST to verify provider acceptance and logging.`,
      });
      return NextResponse.json({
        success: res.delivered,
        deliveryStage: res.deliveryStage,
        provider: res.provider,
        providerMessageId: 'providerMessageId' in res ? res.providerMessageId : null,
        error: 'error' in res ? res.error : undefined,
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[admin/notifications] Error:', err);
    return NextResponse.json({ error: 'Notification operation failed.' }, { status: 500 });
  }
}
