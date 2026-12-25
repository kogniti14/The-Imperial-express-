import { NextResponse } from 'next/server';
import { getOrCreateAuthSettings, getAuthProviderEnvStatus } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

export async function GET() {
  const settings = await getOrCreateAuthSettings();
  const env = getAuthProviderEnvStatus();
  return NextResponse.json({
    emailLoginEnabled: settings.emailLoginEnabled,
    googleLoginEnabled: settings.googleLoginEnabled,
    googleConfigured: env.googleOAuth,
    mobileOtpEnabled: settings.mobileOtpEnabled,
    forgotPasswordEnabled: settings.forgotPasswordEnabled,
    allowGoogleRegistration: settings.allowGoogleRegistration,
    otpExpiryMinutes: settings.otpExpiryMinutes,
    otpMaxResends: settings.otpMaxResends,
    smsConfigured: env.msg91 || env.twilio,
    emailConfigured: env.smtp || env.resend,
  });
}
