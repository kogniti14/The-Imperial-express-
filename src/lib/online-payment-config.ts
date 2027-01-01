import prisma from '@/lib/prisma';

export const ONLINE_PAYMENT_SETTING_KEY = 'online_payment_enabled';
export const ONLINE_PAYMENT_COMING_SOON_TITLE = 'Online Payment – Coming Soon';
export const ONLINE_PAYMENT_COMING_SOON_MESSAGE =
  'Online payment facility is currently under development and will be available soon. We appreciate your patience.';

/**
 * Single backend source of truth for Online Payment availability.
 * Defaults strictly to FALSE (Coming Soon / Disabled) until an authorised Super Admin
 * explicitly enables it after completing live gateway integration and testing.
 */
export async function isOnlinePaymentEnabled(): Promise<boolean> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: ONLINE_PAYMENT_SETTING_KEY },
      select: { value: true },
    });
    return setting?.value === 'true';
  } catch {
    return false;
  }
}

export async function getOnlinePaymentStatusPayload() {
  const enabled = await isOnlinePaymentEnabled();
  const gatewayConfigured = Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
  );
  return {
    enabled,
    status: enabled ? ('ENABLED' as const) : ('COMING_SOON' as const),
    title: ONLINE_PAYMENT_COMING_SOON_TITLE,
    message: ONLINE_PAYMENT_COMING_SOON_MESSAGE,
    gatewayConfigured,
  };
}
