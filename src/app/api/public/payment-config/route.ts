import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import {
  getOnlinePaymentStatusPayload,
  ONLINE_PAYMENT_SETTING_KEY,
} from '@/lib/online-payment-config';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const payload = await getOnlinePaymentStatusPayload();
  return NextResponse.json(payload);
}

/**
 * Only an authorised SUPER_ADMIN can switch Online Payment Availability.
 * Enabling requires live Razorpay credentials to be configured first!
 */
export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const body = await req.json().catch(() => ({}));
  const enable = body.enabled === true;

  if (enable) {
    const gatewayReady = Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
    );
    if (!gatewayReady) {
      return NextResponse.json(
        {
          error:
            'Cannot enable Online Payment yet: live payment gateway credentials (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET) are not configured on the server.',
        },
        { status: 400 }
      );
    }
  }

  await prisma.systemSetting.upsert({
    where: { key: ONLINE_PAYMENT_SETTING_KEY },
    create: {
      key: ONLINE_PAYMENT_SETTING_KEY,
      value: enable ? 'true' : 'false',
      group: 'PAYMENT',
      description: 'Master switch controlling website-wide Online Payment availability (default: Coming Soon / Disabled).',
    },
    update: {
      value: enable ? 'true' : 'false',
    },
  });

  await writeAuditLog({
    userId: session.userId,
    action: enable ? 'ONLINE_PAYMENT_ENABLED' : 'ONLINE_PAYMENT_DISABLED_COMING_SOON',
    entity: 'SystemSetting',
    entityId: ONLINE_PAYMENT_SETTING_KEY,
    details: { enabled: enable },
  });

  const payload = await getOnlinePaymentStatusPayload();
  return NextResponse.json({
    success: true,
    ...payload,
  });
}
