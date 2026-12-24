import nodemailer from 'nodemailer';
import prisma from './prisma';

function interpolate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => String(vars[key] ?? ''));
}

export async function sendEmailNotification(params: {
  to: string;
  templateCode?: string;
  subject?: string;
  message?: string;
  vars?: Record<string, string | number>;
}) {
  let subject = params.subject || 'Notification from THE IMPERIAL EXPRESS';
  let body = params.message || '';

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

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM || 'THE IMPERIAL EXPRESS <info@theimperialexpress.com>';

  if (!host || !user || !pass) {
    await prisma.notificationLog.create({
      data: {
        channel: 'EMAIL',
        recipient: params.to,
        templateCode: params.templateCode || null,
        subject,
        message: body,
        status: 'LOGGED_NOT_CONFIGURED',
        error: 'SMTP credentials are not configured in environment variables.',
      },
    });
    return { delivered: false, status: 'LOGGED_NOT_CONFIGURED' as const };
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
      html: `<div style="font-family:Georgia,serif;background:#FAF9F6;padding:28px;border:1px solid #E8E3D5;">
        <div style="background:#0B1730;color:#E2BD59;padding:18px 24px;letter-spacing:2px;font-weight:bold;">THE IMPERIAL EXPRESS</div>
        <div style="background:#FFFFFF;padding:24px;color:#182235;font-family:system-ui,sans-serif;line-height:1.6;">
          ${body.replace(/\n/g, '<br/>')}
        </div>
        <div style="padding:14px 24px;font-size:12px;color:#52607A;font-family:system-ui,sans-serif;">
          This is an automated communication from The Imperial Express Assessment Council.
        </div>
      </div>`,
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
    return { delivered: true, status: 'SENT' as const };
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
    return { delivered: false, status: 'FAILED' as const, error: errMsg };
  }
}

export async function sendSmsNotification(params: {
  mobile: string;
  templateCode?: string;
  message?: string;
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

  const provider = process.env.SMS_PROVIDER;
  const apiKey = process.env.SMS_API_KEY;

  if (!provider || !apiKey) {
    await prisma.notificationLog.create({
      data: {
        channel: 'SMS',
        recipient: params.mobile,
        templateCode: params.templateCode || null,
        message,
        status: 'LOGGED_NOT_CONFIGURED',
        error: 'SMS provider API credentials are not configured in environment variables.',
      },
    });
    return { delivered: false, status: 'LOGGED_NOT_CONFIGURED' as const };
  }

  // Provider hook for MSG91 / Twilio when credentials are supplied
  await prisma.notificationLog.create({
    data: {
      channel: 'SMS',
      recipient: params.mobile,
      templateCode: params.templateCode || null,
      message,
      status: 'LOGGED_NOT_CONFIGURED',
      error: `Provider ${provider} requires live endpoint activation.`,
    },
  });
  return { delivered: false, status: 'LOGGED_NOT_CONFIGURED' as const };
}
