import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';

const schema = z.object({
  code: z.string().min(2),
  amount: z.number().nonnegative(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Enter a valid coupon code.' }, { status: 400 });
    }

    const enabled = await prisma.systemSetting.findUnique({ where: { key: 'coupons_enabled' } });
    if (enabled?.value === 'false') {
      return NextResponse.json({ error: 'Coupon codes are currently disabled.' }, { status: 400 });
    }

    const coupon = await prisma.coupon.findUnique({
      where: { code: parsed.data.code.trim().toUpperCase() },
    });

    if (!coupon || !coupon.isActive) {
      return NextResponse.json({ error: 'Invalid or inactive coupon code.' }, { status: 404 });
    }
    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      return NextResponse.json({ error: 'This coupon code has expired.' }, { status: 400 });
    }
    if (coupon.usedCount >= coupon.maxUses) {
      return NextResponse.json({ error: 'This coupon code has reached its redemption limit.' }, { status: 400 });
    }
    if (parsed.data.amount < coupon.minAmount) {
      return NextResponse.json({ error: `Minimum order value for this coupon is ₹${coupon.minAmount}.` }, { status: 400 });
    }

    const discount =
      coupon.discountType === 'PERCENT'
        ? Math.min(parsed.data.amount, Math.round((parsed.data.amount * coupon.discountValue) / 100))
        : Math.min(parsed.data.amount, coupon.discountValue);

    return NextResponse.json({
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountAmount: discount,
      finalAmount: Math.max(0, parsed.data.amount - discount),
    });
  } catch {
    return NextResponse.json({ error: 'Unable to validate coupon.' }, { status: 500 });
  }
}
