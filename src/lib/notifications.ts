import nodemailer from 'nodemailer';
import prisma from './prisma';

function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => String(vars[key] ?? ''));
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailHtml(body: string): string {
  return `<div style="font-family:Georgia,serif;background:#FAF9F6;padding:28px;border:1px solid #E8E3D5;">
    <div style="background:#0B1730;color:#E2BD59;padding:18px 24px;letter-spacing:2px;font-weight:bold;">THE IMPERIAL EXPRESS</div>
    <div style="background:#FFFFFF;padding:24px;color:#182235;font-family:system-ui,sans-serif;line-height:1.6;">
      ${escapeHtml(body).replace(/\n/g, '<br/>')}
    </div>
    <div style="padding:14px 24px;font-size:12px;color:#52607A;font-family:system-ui,sans-serif;">
      Official communication from THE IMPERIAL EXPRESS &bull; <a href="https://theimperialexpress.com" style="color:#0B1730;">theimperialexpress.com</a> &bull; info@theimperialexpress.com
    </div>
  </div>`;
}

function maskOtpInLog(text: string): string {
  return text.replace(/\b\d{6}\b/g, '••••••');
}

export function getEmailFromAddress(): string {
  return (
    process.env.EMAIL_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    'THE IMPERIAL EXPRESS <info@theimperialexpress.com>'
  );
}

export function getAdminNotificationEmail(): string {
  return (process.env.ADMIN_NOTIFICATION_EMAIL?.trim() || 'info@theimperialexpress.com').toLowerCase();
}

export function getEmailProviderStatus(): {
  configured: boolean;
  provider: 'RESEND' | 'SMTP' | 'NONE';
  from: string;
  adminEmail: string;
  missingKeys: string[];
} {
  const from = getEmailFromAddress();
  const adminEmail = getAdminNotificationEmail();
  if (process.env.RESEND_API_KEY?.trim()) {
    return { configured: true, provider: 'RESEND', from, adminEmail, missingKeys: [] };
  }
  if (process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    return { configured: true, provider: 'SMTP', from, adminEmail, missingKeys: [] };
  }
  return {
    configured: false,
    provider: 'NONE',
    from,
    adminEmail,
    missingKeys: ['RESEND_API_KEY (or SMTP_HOST + SMTP_USER + SMTP_PASS)'],
  };
}

export async function sendEmailNotification(params: {
  to: string;
  templateCode?: string;
  eventType?: string;
  userType?: 'STUDENT' | 'SCHOOL' | 'ADMIN' | 'PUBLIC';
  relatedEntity?: string;
  relatedId?: string;
  dedupeKey?: string;
  redactMessageForLog?: boolean;
  subject?: string;
  message?: string;
  htmlBody?: string;
  vars?: Record<string, string | number>;
  attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
}) {
  const recipient = String(params.to || '').trim().toLowerCase();
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient: String(params.to || ''),
        userType: params.userType || null,
        templateCode: params.templateCode || null,
        eventType: params.eventType || params.templateCode || null,
        relatedEntity: params.relatedEntity || null,
        relatedId: params.relatedId || null,
        subject: params.subject || null,
        message: 'Invalid email address',
        provider: 'NONE',
        status: 'FAILED',
        error: 'Recipient email address format is invalid.',
      },
    }).catch(() => {});
    return { delivered: false, status: 'FAILED' as const, deliveryStage: 'FAILED' as const, error: 'Invalid email address.', provider: 'NONE' };
  }

  // Duplicate prevention when caller supplies a unique event+recipient dedupeKey
  if (params.dedupeKey) {
    const existing = await prisma.notificationLog.findFirst({
      where: {
        dedupeKey: params.dedupeKey,
        status: { in: ['ACCEPTED_BY_PROVIDER', 'DELIVERED', 'OPENED', 'SENT'] },
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
      select: { id: true, providerMessageId: true, status: true },
    });
    if (existing) {
      return {
        delivered: true,
        duplicatePrevented: true,
        status: 'SENT' as const,
        deliveryStage: existing.status,
        providerMessageId: existing.providerMessageId,
        logId: existing.id,
        provider: 'DEDUPED',
      };
    }
  }

  let subject = params.subject || 'Notification from THE IMPERIAL EXPRESS';
  let body = params.message || '';
  const attachments = params.attachments && params.attachments.length > 0 ? params.attachments : undefined;

  if (params.templateCode) {
    const template = await prisma.notificationTemplate.findUnique({
      where: { code: params.templateCode },
    }).catch(() => null);
    if (template && template.isActive) {
      subject = params.subject || interpolate(template.subject || subject, params.vars || {});
      body = params.message || interpolate(template.body, params.vars || {});
    }
  } else if (params.vars) {
    subject = interpolate(subject, params.vars);
    body = interpolate(body, params.vars);
  }

  const html = params.htmlBody || buildEmailHtml(body);
  const shouldRedact =
    Boolean(params.redactMessageForLog) ||
    params.eventType === 'EMAIL_OTP' ||
    params.eventType === 'PASSWORD_RESET' ||
    params.templateCode === 'EMAIL_OTP' ||
    params.templateCode === 'PASSWORD_RESET';
  const logBody = shouldRedact ? maskOtpInLog(body) : body;
  const from = getEmailFromAddress();

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const authSettings = await prisma.authSettings.findUnique({ where: { id: 'default' } }).catch(() => null);
  const preferResend = authSettings?.emailProvider === 'RESEND' || (Boolean(resendKey) && !process.env.SMTP_HOST);

  // 1. Resend API (with safe 1x retry on transient 5xx / network errors)
  if (preferResend && resendKey) {
    let lastError = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const payload: Record<string, unknown> = {
          from,
          to: [recipient],
          subject,
          text: body,
          html,
        };
        if (attachments) {
          payload.attachments = attachments.map((a) => ({
            filename: a.filename,
            content: a.content.toString('base64'),
            ...(a.contentType ? { content_type: a.contentType } : {}),
          }));
        }
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const json = await res.json().catch(() => ({} as any));
          const providerMessageId = typeof json?.id === 'string' ? json.id : null;
          const now = new Date();
          const log = await prisma.notificationLog.create({
            data: {
              channel: 'EMAIL',
              recipient,
              userType: params.userType || null,
              templateCode: params.templateCode || null,
              eventType: params.eventType || params.templateCode || null,
              relatedEntity: params.relatedEntity || null,
              relatedId: params.relatedId || null,
              dedupeKey: params.dedupeKey || null,
              subject,
              message: logBody,
              provider: 'RESEND',
              providerMessageId,
              retryCount: attempt,
              // Distinct lifecycle tracking: ACCEPTED_BY_PROVIDER (NOT DELIVERED or OPENED yet!)
              status: 'ACCEPTED_BY_PROVIDER',
              acceptedAt: now,
            },
          });
          return {
            delivered: true,
            status: 'SENT' as const,
            deliveryStage: 'ACCEPTED_BY_PROVIDER' as const,
            providerMessageId,
            logId: log.id,
            provider: 'RESEND',
          };
        }
        lastError = (await res.text()).slice(0, 300);
        if (res.status < 500 || attempt === 1) break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Resend API error';
        if (attempt === 1) break;
      }
    }
    const log = await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient,
        userType: params.userType || null,
        templateCode: params.templateCode || null,
        eventType: params.eventType || params.templateCode || null,
        relatedEntity: params.relatedEntity || null,
        relatedId: params.relatedId || null,
        dedupeKey: params.dedupeKey || null,
        subject,
        message: logBody,
        provider: 'RESEND',
        retryCount: 1,
        status: 'FAILED',
        error: lastError,
      },
    });
    return { delivered: false, status: 'FAILED' as const, deliveryStage: 'FAILED' as const, logId: log.id, error: lastError.slice(0, 200), provider: 'RESEND' };
  }

  // 2. SMTP via Nodemailer
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || 587);

  if (!host || !user || !pass) {
    const log = await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient,
        userType: params.userType || null,
        templateCode: params.templateCode || null,
        eventType: params.eventType || params.templateCode || null,
        relatedEntity: params.relatedEntity || null,
        relatedId: params.relatedId || null,
        dedupeKey: params.dedupeKey || null,
        subject,
        message: logBody,
        provider: 'NONE',
        status: 'LOGGED_NOT_CONFIGURED',
        error: 'Neither SMTP nor RESEND_API_KEY credentials are configured on server.',
      },
    });
    return {
      delivered: false,
      status: 'LOGGED_NOT_CONFIGURED' as const,
      deliveryStage: 'LOGGED_NOT_CONFIGURED' as const,
      logId: log.id,
      provider: 'NONE',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    const info = await transporter.sendMail({
      from,
      to: recipient,
      subject,
      text: body,
      html,
      ...(attachments
        ? {
            attachments: attachments.map((a) => ({
              filename: a.filename,
              content: a.content,
              contentType: a.contentType,
            })),
          }
        : {}),
    });

    const now = new Date();
    const log = await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient,
        userType: params.userType || null,
        templateCode: params.templateCode || null,
        eventType: params.eventType || params.templateCode || null,
        relatedEntity: params.relatedEntity || null,
        relatedId: params.relatedId || null,
        dedupeKey: params.dedupeKey || null,
        subject,
        message: logBody,
        provider: 'SMTP',
        providerMessageId: info?.messageId || null,
        status: 'ACCEPTED_BY_PROVIDER',
        acceptedAt: now,
      },
    });
    return {
      delivered: true,
      status: 'SENT' as const,
      deliveryStage: 'ACCEPTED_BY_PROVIDER' as const,
      providerMessageId: info?.messageId || null,
      logId: log.id,
      provider: 'SMTP',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Unknown SMTP error';
    const log = await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient,
        userType: params.userType || null,
        templateCode: params.templateCode || null,
        eventType: params.eventType || params.templateCode || null,
        relatedEntity: params.relatedEntity || null,
        relatedId: params.relatedId || null,
        dedupeKey: params.dedupeKey || null,
        subject,
        message: logBody,
        provider: 'SMTP',
        status: 'FAILED',
        error: errMsg,
      },
    });
    return { delivered: false, status: 'FAILED' as const, deliveryStage: 'FAILED' as const, logId: log.id, error: errMsg, provider: 'SMTP' };
  }
}

export async function sendSmsNotification(params: {
  mobile: string;
  templateCode?: string;
  message?: string;
  otp?: string;
  vars?: Record<string, string | number>;
}) {
  let message = params.message || '';
  if (params.templateCode) {
    const template = await prisma.notificationTemplate.findUnique({
      where: { code: params.templateCode },
    }).catch(() => null);
    if (template && template.isActive) {
      message = interpolate(template.body, params.vars || {});
    }
  }
  const logMsg = params.otp ? maskOtpInLog(message) : message;

  const digits = params.mobile.replace(/\D/g, '');
  const toIndia = digits.length === 10 ? `91${digits}` : digits;
  const authSettings = await prisma.authSettings.findUnique({ where: { id: 'default' } }).catch(() => null);
  const provider = (process.env.SMS_PROVIDER || authSettings?.smsProvider || 'NONE').toUpperCase();

  // 1. MSG91 real API delivery
  if (provider === 'MSG91' && process.env.SMS_API_KEY) {
    const templateId = process.env.SMS_TEMPLATE_ID;
    try {
      const url = templateId
        ? `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(templateId)}&mobile=${encodeURIComponent(toIndia)}&otp=${encodeURIComponent(params.otp || '')}`
        : `https://api.msg91.com/api/v2/sendsms`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          authkey: process.env.SMS_API_KEY,
          'Content-Type': 'application/json',
        },
        body: templateId
          ? undefined
          : JSON.stringify({
              sender: process.env.SMS_SENDER_ID || 'IMPEXP',
              route: '4',
              country: '91',
              sms: [{ message, to: [digits.slice(-10)] }],
            }),
      });
      if (res.ok) {
        await prisma.notificationLog.create({
          data: {
            channel: 'SMS',
            recipient: params.mobile,
            templateCode: params.templateCode || null,
            eventType: params.otp ? 'MOBILE_OTP' : 'SMS_NOTIFICATION',
            provider: 'MSG91',
            message: logMsg,
            status: 'ACCEPTED_BY_PROVIDER',
            acceptedAt: new Date(),
          },
        });
        return { delivered: true, status: 'SENT' as const, provider: 'MSG91' };
      }
      const errText = await res.text();
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, provider: 'MSG91', message: logMsg, status: 'FAILED', error: errText.slice(0, 300) },
      });
      return { delivered: false, status: 'FAILED' as const, error: errText.slice(0, 200), provider: 'MSG91' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'MSG91 request error';
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, provider: 'MSG91', message: logMsg, status: 'FAILED', error: errMsg },
      });
      return { delivered: false, status: 'FAILED' as const, error: errMsg, provider: 'MSG91' };
    }
  }

  // 2. Twilio real API delivery
  const twSid = process.env.TWILIO_ACCOUNT_SID;
  const twToken = process.env.TWILIO_AUTH_TOKEN;
  const twFrom = process.env.TWILIO_FROM_NUMBER;
  if (provider === 'TWILIO' && twSid && twToken && twFrom) {
    try {
      const basicAuth = Buffer.from(`${twSid}:${twToken}`).toString('base64');
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twSid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          From: twFrom,
          To: `+${toIndia}`,
          Body: message,
        }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({} as any));
        await prisma.notificationLog.create({
          data: {
            channel: 'SMS',
            recipient: params.mobile,
            templateCode: params.templateCode || null,
            eventType: params.otp ? 'MOBILE_OTP' : 'SMS_NOTIFICATION',
            provider: 'TWILIO',
            providerMessageId: json?.sid || null,
            message: logMsg,
            status: 'ACCEPTED_BY_PROVIDER',
            acceptedAt: new Date(),
          },
        });
        return { delivered: true, status: 'SENT' as const, provider: 'TWILIO' };
      }
      const errText = await res.text();
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, provider: 'TWILIO', message: logMsg, status: 'FAILED', error: errText.slice(0, 300) },
      });
      return { delivered: false, status: 'FAILED' as const, error: errText.slice(0, 200), provider: 'TWILIO' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Twilio request error';
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, provider: 'TWILIO', message: logMsg, status: 'FAILED', error: errMsg },
      });
      return { delivered: false, status: 'FAILED' as const, error: errMsg, provider: 'TWILIO' };
    }
  }

  await prisma.notificationLog.create({
    data: {
      channel: 'SMS',
      recipient: params.mobile,
      templateCode: params.templateCode || null,
      eventType: params.otp ? 'MOBILE_OTP' : 'SMS_NOTIFICATION',
      provider: 'NONE',
      message: logMsg,
      status: 'LOGGED_NOT_CONFIGURED',
      error: 'SMS provider API credentials (MSG91 or Twilio) are not configured on server.',
    },
  });
  return { delivered: false, status: 'LOGGED_NOT_CONFIGURED' as const, provider: 'NONE' };
}
