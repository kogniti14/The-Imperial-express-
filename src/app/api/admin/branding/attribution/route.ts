import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import {
  ALLOWED_COLLABORATION_ATTRIBUTIONS,
  DEFAULT_COLLABORATION_ATTRIBUTION,
  normalizeAttribution,
} from '@/lib/collaboration-branding';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SETTING_KEY = 'dual_branding_attribution';

export async function GET() {
  const row = await prisma.systemSetting.findUnique({ where: { key: SETTING_KEY } });
  const attribution = normalizeAttribution(row?.value);
  return NextResponse.json({
    attribution,
    defaultAttribution: DEFAULT_COLLABORATION_ATTRIBUTION,
    allowedLabels: ALLOWED_COLLABORATION_ATTRIBUTIONS,
  });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await req.json();
    const raw = String(body.attribution || '').trim().toUpperCase();
    if (!(ALLOWED_COLLABORATION_ATTRIBUTIONS as readonly string[]).includes(raw)) {
      return NextResponse.json(
        { error: `Invalid attribution wording. Choose one of: ${ALLOWED_COLLABORATION_ATTRIBUTIONS.join(', ')}` },
        { status: 400 }
      );
    }

    const prev = await prisma.systemSetting.findUnique({ where: { key: SETTING_KEY } });
    await prisma.systemSetting.upsert({
      where: { key: SETTING_KEY },
      update: { value: raw, group: 'BRANDING' },
      create: {
        key: SETTING_KEY,
        value: raw,
        group: 'BRANDING',
        description: 'Official dual-branding collaboration attribution wording displayed between logos',
      },
    });

    await writeAuditLog({
      userId: session.userId,
      action: 'DUAL_BRANDING_ATTRIBUTION_UPDATED',
      entity: 'SystemSetting',
      entityId: SETTING_KEY,
      previousValues: { attribution: prev?.value || DEFAULT_COLLABORATION_ATTRIBUTION },
      newValues: { attribution: raw },
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json({ success: true, attribution: raw });
  } catch (err) {
    console.error('[branding/attribution] Error:', err);
    return NextResponse.json({ error: 'Unable to update collaboration attribution.' }, { status: 500 });
  }
}
