import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { isValidSlotId, AD_PLACEMENTS } from '@/lib/adsense';

const VALID_PLACEMENTS = new Set<string>(AD_PLACEMENTS.map((p) => p.key));
const VALID_FORMATS = new Set(['auto', 'fluid', 'rectangle', 'horizontal', 'vertical']);
const VALID_DEVICES = new Set(['ALL', 'DESKTOP', 'MOBILE']);

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || 'create');

    if (action === 'create') {
      const name = String(body.name || '').trim();
      const slotId = String(body.slotId || '').trim();
      const placement = String(body.placement || '').trim().toUpperCase();
      if (!name) return NextResponse.json({ error: 'Enter a unit name.' }, { status: 400 });
      if (!isValidSlotId(slotId)) {
        return NextResponse.json({ error: 'Ad Slot ID must be an 8–14 digit number copied directly from Google AdSense.' }, { status: 400 });
      }
      if (!VALID_PLACEMENTS.has(placement)) {
        return NextResponse.json({ error: 'Invalid placement location.' }, { status: 400 });
      }

      const unit = await prisma.adSenseUnit.create({
        data: {
          name,
          slotId,
          placement,
          format: VALID_FORMATS.has(body.format) ? body.format : 'auto',
          fullWidthResponsive: body.fullWidthResponsive !== false,
          pageScope: String(body.pageScope || 'ALL_ELIGIBLE'),
          deviceTarget: VALID_DEVICES.has(body.deviceTarget) ? body.deviceTarget : 'ALL',
          enabled: body.enabled !== false,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_UNIT_CREATED',
        entity: 'AdSenseUnit',
        entityId: unit.id,
        newValues: { name: unit.name, slotId: unit.slotId, placement: unit.placement, pageScope: unit.pageScope },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, unit, message: 'AdSense unit created.' });
    }

    if (action === 'toggle') {
      const id = String(body.id || '');
      const existing = await prisma.adSenseUnit.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Unit not found.' }, { status: 404 });
      const updated = await prisma.adSenseUnit.update({
        where: { id },
        data: { enabled: Boolean(body.enabled) },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_UNIT_TOGGLED',
        entity: 'AdSenseUnit',
        entityId: id,
        previousValues: { enabled: existing.enabled },
        newValues: { enabled: updated.enabled },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, unit: updated });
    }

    if (action === 'delete') {
      const id = String(body.id || '');
      const existing = await prisma.adSenseUnit.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Unit not found.' }, { status: 404 });
      await prisma.adSenseUnit.delete({ where: { id } });
      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_UNIT_DELETED',
        entity: 'AdSenseUnit',
        entityId: id,
        previousValues: { name: existing.name, slotId: existing.slotId, placement: existing.placement },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'AdSense unit deleted.' });
    }

    return NextResponse.json({ error: 'Unsupported unit action.' }, { status: 400 });
  } catch (err) {
    console.error('AdSense unit POST error:', err);
    return NextResponse.json({ error: 'Unable to manage AdSense unit.' }, { status: 500 });
  }
}
