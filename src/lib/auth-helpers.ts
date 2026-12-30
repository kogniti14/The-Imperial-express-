import crypto from 'crypto';
import prisma from './prisma';

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***@***';
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}${'•'.repeat(Math.max(3, Math.min(6, local.length - visible.length)))}@${domain}`;
}

export function maskMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '••••••••••';
  const last4 = digits.slice(-4);
  return `+91 ••••••${last4}`;
}

export function hashOtpValue(salt: string, code: string): string {
  const secret = process.env.JWT_SECRET || 'ie-otp-salt-dev';
  return crypto.createHash('sha256').update(`${secret}:${salt}:${code.trim()}`).digest('hex');
}

export function hashResetToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

export function safeHashEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function validateStrongPassword(password: string): { ok: boolean; error?: string } {
  if (!password || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { ok: false, error: 'Password must include at least one uppercase letter (A–Z).' };
  }
  if (!/[a-z]/.test(password)) {
    return { ok: false, error: 'Password must include at least one lowercase letter (a–z).' };
  }
  if (!/[0-9]/.test(password)) {
    return { ok: false, error: 'Password must include at least one number (0–9).' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { ok: false, error: 'Password must include at least one special character (e.g. @, #, !, $).' };
  }
  return { ok: true };
}

export function getProfileCompletionPath(role: string): string {
  if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(role)) return '/admin';
  if (role === 'SCHOOL_COORDINATOR') return '/school/complete-profile';
  return '/student/complete-profile';
}

export function getLockedAccountType(role: string): 'STUDENT' | 'SCHOOL' | 'STAFF' {
  if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(role)) return 'STAFF';
  if (role === 'SCHOOL_COORDINATOR') return 'SCHOOL';
  return 'STUDENT';
}

export function getRoleRedirect(
  role: string,
  profileStatus?: string | null,
  dashboardAccessStatus?: string | null
): string {
  if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(role)) return '/admin';
  if (profileStatus && profileStatus !== 'COMPLETED') return getProfileCompletionPath(role);
  if (dashboardAccessStatus && dashboardAccessStatus !== 'ACTIVE') return getProfileCompletionPath(role);
  if (role === 'SCHOOL_COORDINATOR') return '/school';
  return '/student';
}

export async function getOrCreateAuthSettings() {
  const existing = await prisma.authSettings.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return prisma.authSettings.create({
    data: {
      id: 'default',
      emailLoginEnabled: true,
      googleLoginEnabled: true,
      mobileOtpEnabled: true,
      forgotPasswordEnabled: true,
      allowGoogleRegistration: true,
      otpExpiryMinutes: 5,
      otpMaxResends: 3,
      resetTokenExpiryMinutes: 30,
      smsProvider: 'NONE',
      emailProvider: 'SMTP',
    },
  });
}

// Public Google OAuth 2.0 Client ID (safe for client & server; Client Secret is NEVER stored here).
const DEFAULT_GOOGLE_CLIENT_ID = '746764225228-rb6013b7cda3beqj8q2oqhg6m3be16rq.apps.googleusercontent.com';

export function getGoogleClientId(): string {
  return (
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ||
    DEFAULT_GOOGLE_CLIENT_ID
  );
}

export function getAuthProviderEnvStatus() {
  const googleClientId = Boolean(getGoogleClientId());
  const googleClientSecret = Boolean(process.env.GOOGLE_CLIENT_SECRET?.trim());
  const smtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const resend = Boolean(process.env.RESEND_API_KEY?.trim());
  const msg91 = Boolean(process.env.SMS_PROVIDER?.toUpperCase() === 'MSG91' && process.env.SMS_API_KEY?.trim());
  const twilio = Boolean(
    process.env.SMS_PROVIDER?.toUpperCase() === 'TWILIO' &&
      process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );

  return {
    googleOAuth: googleClientId && googleClientSecret,
    googleIdentityServices: googleClientId,
    smtp,
    resend,
    msg91,
    twilio,
    missingGoogleKeys: [
      !googleClientId ? 'GOOGLE_CLIENT_ID' : null,
      !googleClientSecret ? 'GOOGLE_CLIENT_SECRET' : null,
    ].filter(Boolean) as string[],
  };
}
