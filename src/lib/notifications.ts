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
      This is an automated communication from The Imperial Express Assessment Council.
    </div>
  </div>`;
}

export async function sendEmailNotification(params: {
  to: string;
  templateCode?: string;
  subject?: string;
  message?: string;
  htmlBody?: string;
  vars?: Record<string, string | number>;
  attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
}) {
  let subject = params.subject || 'Notification from THE IMPERIAL EXPRESS';
  let body = params.message || '';
  const html = params.htmlBody || buildEmailHtml(body);
  const attachments = params.attachments && params.attachments.length > 0 ? params.attachments : undefined;

  if (params.templateCode) {
    const template = await prisma.notificationTemplate.findUnique({
      where: { code: params.templateCode },
    });
    if (template && template.isActive) {
      subject = interpolate(template.subject || subject, params.vars || {});
      body = interpolate(template.body, params.vars || {});
    }
  } else if (params.vars) {
    subject = interpolate(subject, params.vars);
    body = interpolate(body, params.vars);
  }

  const from = process.env.SMTP_FROM || 'THE IMPERIAL EXPRESS <info@theimperialexpress.com>';

  // 1. Resend API support when RESEND_API_KEY is configured
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const authSettings = await prisma.authSettings.findUnique({ where: { id: 'default' } }).catch(() => null);
  const preferResend = authSettings?.emailProvider === 'RESEND' || (Boolean(resendKey) && !process.env.SMTP_HOST);

  if (preferResend && resendKey) {
    try {
      const payload: Record<string, unknown> = {
        from,
        to: [params.to],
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
        await prisma.notificationLog.create({
          data: { channel: 'EMAIL', recipient: params.to, templateCode: params.templateCode || null, subject, message: body, status: 'SENT' },
        });
        return { delivered: true, status: 'SENT' as const, provider: 'RESEND' };
      }
      const errText = await res.text();
      await prisma.notificationLog.create({
        data: { channel: 'EMAIL', recipient: params.to, templateCode: params.templateCode || null, subject, message: body, status: 'FAILED', error: errText.slice(0, 300) },
      });
      return { delivered: false, status: 'FAILED' as const, error: errText.slice(0, 200), provider: 'RESEND' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Resend API error';
      await prisma.notificationLog.create({
        data: { channel: 'EMAIL', recipient: params.to, templateCode: params.templateCode || null, subject, message: body, status: 'FAILED', error: errMsg },
      });
      return { delivered: false, status: 'FAILED' as const, error: errMsg, provider: 'RESEND' };
    }
  }

  // 2. SMTP delivery via Nodemailer
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || 587);

  if (!host || !user || !pass) {
    await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient: params.to,
        templateCode: params.templateCode || null,
        subject,
        message: body,
        status: 'LOGGED_NOT_CONFIGURED',
        error: 'Neither SMTP nor RESEND_API_KEY credentials are configured in .env.',
      },
    });
    return { delivered: false, status: 'LOGGED_NOT_CONFIGURED' as const, provider: 'NONE' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({
      from,
      to: params.to,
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

    await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient: params.to,
        templateCode: params.templateCode || null,
        subject,
        message: body,
        status: 'SENT',
      },
    });
    return { delivered: true, status: 'SENT' as const, provider: 'SMTP' };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Unknown SMTP error';
    await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient: params.to,
        templateCode: params.templateCode || null,
        subject,
        message: body,
        status: 'FAILED',
        error: errMsg,
      },
    });
    return { delivered: false, status: 'FAILED' as const, error: errMsg, provider: 'SMTP' };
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
    });
    if (template && template.isActive) {
      message = interpolate(template.body, params.vars || {});
    }
  }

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
          data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, message, status: 'SENT' },
        });
        return { delivered: true, status: 'SENT' as const, provider: 'MSG91' };
      }
      const errText = await res.text();
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, message, status: 'FAILED', error: errText.slice(0, 300) },
      });
      return { delivered: false, status: 'FAILED' as const, error: errText.slice(0, 200), provider: 'MSG91' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'MSG91 request error';
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, message, status: 'FAILED', error: errMsg },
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
        await prisma.notificationLog.create({
          data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, message, status: 'SENT' },
        });
        return { delivered: true, status: 'SENT' as const, provider: 'TWILIO' };
      }
      const errText = await res.text();
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, message, status: 'FAILED', error: errText.slice(0, 300) },
      });
      return { delivered: false, status: 'FAILED' as const, error: errText.slice(0, 200), provider: 'TWILIO' };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Twilio request error';
      await prisma.notificationLog.create({
        data: { channel: 'SMS', recipient: params.mobile, templateCode: params.templateCode || null, message, status: 'FAILED', error: errMsg },
      });
      return { delivered: false, status: 'FAILED' as const, error: errMsg, provider: 'TWILIO' };
    }
  }

  await prisma.notificationLog.create({
    data: {
      channel: 'SMS',
      recipient: params.mobile,
      templateCode: params.templateCode || null,
      message,
      status: 'LOGGED_NOT_CONFIGURED',
      error: 'SMS provider API credentials (MSG91 or Twilio) are not configured in .env.',
    },
  });
  return { delivered: false, status: 'LOGGED_NOT_CONFIGURED' as const, provider: 'NONE' };
}
