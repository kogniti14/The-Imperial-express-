import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { evaluateMaintenanceState, getOrCreateMaintenanceConfig, invalidateMaintenanceCache } from '@/lib/maintenance';
import { broadcastEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const [snapshot, history] = await Promise.all([
    evaluateMaintenanceState(),
    prisma.maintenanceHistory.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);

  return NextResponse.json({ status: snapshot, history });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const current = await getOrCreateMaintenanceConfig();

    const parseDate = (val: unknown) => {
      if (!val || String(val).trim() === '') return null;
      const d = new Date(String(val));
      return Number.isNaN(d.getTime()) ? null : d;
    };

    if (action === 'enable') {
      const updated = await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: {
          enabled: true,
          emergencyLockdown: false,
          reason: body.reason ? String(body.reason).trim() : current.reason,
          heading: body.heading ? String(body.heading).trim() : current.heading,
          message: body.message ? String(body.message).trim() : current.message,
          scheduledEndAt: body.scheduledEndAt !== undefined ? parseDate(body.scheduledEndAt) : current.scheduledEndAt,
          autoDeactivate: body.autoDeactivate !== undefined ? Boolean(body.autoDeactivate) : current.autoDeactivate,
          updatedById: session.userId,
        },
      });
      await prisma.maintenanceHistory.create({
        data: { mode: 'MAINTENANCE', action: 'ENABLED', reason: updated.reason, startedAt: new Date(), endedAt: updated.scheduledEndAt, actor: session.email },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'MAINTENANCE_ENABLED',
        entity: 'MaintenanceConfig',
        entityId: 'default',
        previousValues: { enabled: current.enabled, emergencyLockdown: current.emergencyLockdown },
        newValues: { enabled: true, reason: updated.reason },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      broadcastEvent({ type: 'MAINTENANCE_ENABLED', entity: 'MaintenanceConfig', summary: 'Website Maintenance Mode ACTIVATED by Super Admin', status: 'INFO' });
      invalidateMaintenanceCache();
      return NextResponse.json({ success: true, status: await evaluateMaintenanceState(), message: 'Global Maintenance Mode ACTIVATED. Only Super Admin has access.' });
    }

    if (action === 'disable') {
      await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: {
          enabled: false,
          emergencyLockdown: false,
          scheduledStartAt: null,
          scheduledEndAt: null,
          updatedById: session.userId,
        },
      });
      await prisma.maintenanceHistory.create({
        data: { mode: current.emergencyLockdown ? 'EMERGENCY' : 'MAINTENANCE', action: 'DISABLED', reason: body.reason || 'Website restored by Super Admin', endedAt: new Date(), actor: session.email },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'MAINTENANCE_DISABLED',
        entity: 'MaintenanceConfig',
        entityId: 'default',
        previousValues: { enabled: current.enabled, emergencyLockdown: current.emergencyLockdown },
        newValues: { enabled: false, emergencyLockdown: false },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      broadcastEvent({ type: 'MAINTENANCE_DISABLED', entity: 'MaintenanceConfig', summary: 'Website restored ONLINE by Super Admin', status: 'SUCCESS' });
      invalidateMaintenanceCache();
      return NextResponse.json({ success: true, status: await evaluateMaintenanceState(), message: 'Website is back ONLINE for all visitors.' });
    }

    if (action === 'emergency_lockdown') {
      const reason = String(body.reason || 'Critical security incident — emergency lockdown').trim();
      await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: { enabled: true, emergencyLockdown: true, reason, updatedById: session.userId },
      });
      await prisma.maintenanceHistory.create({
        data: { mode: 'EMERGENCY', action: 'ENABLED', reason, startedAt: new Date(), actor: session.email },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'EMERGENCY_LOCKDOWN_ACTIVATED',
        entity: 'MaintenanceConfig',
        entityId: 'default',
        newValues: { emergencyLockdown: true, reason },
        status: 'BLOCKED',
        ipAddress: ip,
        userAgent: ua,
      });
      broadcastEvent({ type: 'EMERGENCY_LOCKDOWN', entity: 'MaintenanceConfig', summary: `EMERGENCY LOCKDOWN: ${reason}`, status: 'FAILED' });
      invalidateMaintenanceCache();
      return NextResponse.json({ success: true, status: await evaluateMaintenanceState(), message: 'EMERGENCY LOCKDOWN ACTIVATED! All non-Super Admin access blocked immediately.' });
    }

    if (action === 'schedule') {
      const start = parseDate(body.scheduledStartAt);
      const end = parseDate(body.scheduledEndAt);
      if (!start) return NextResponse.json({ error: 'Choose a valid start date & time.' }, { status: 400 });
      if (end && end <= start) return NextResponse.json({ error: 'Expected completion time must be after start time.' }, { status: 400 });

      await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: {
          scheduledStartAt: start,
          scheduledEndAt: end,
          autoDeactivate: body.autoDeactivate !== undefined ? Boolean(body.autoDeactivate) : true,
          timezone: body.timezone ? String(body.timezone) : current.timezone,
          reason: body.reason !== undefined ? String(body.reason).trim() : current.reason,
          heading: body.heading ? String(body.heading).trim() : current.heading,
          message: body.message ? String(body.message).trim() : current.message,
          updatedById: session.userId,
        },
      });
      await prisma.maintenanceHistory.create({
        data: { mode: 'SCHEDULED', action: 'SCHEDULED', reason: body.reason || null, startedAt: start, endedAt: end, actor: session.email },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'MAINTENANCE_SCHEDULED',
        entity: 'MaintenanceConfig',
        entityId: 'default',
        newValues: { scheduledStartAt: start.toISOString(), scheduledEndAt: end?.toISOString() || null, autoDeactivate: Boolean(body.autoDeactivate ?? true) },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      invalidateMaintenanceCache();
      return NextResponse.json({ success: true, status: await evaluateMaintenanceState(), message: 'Maintenance window scheduled successfully.' });
    }

    if (action === 'extend') {
      const minutes = Math.max(5, Math.min(1440, Number(body.minutes || 30)));
      const baseEnd = current.scheduledEndAt && current.scheduledEndAt > new Date() ? current.scheduledEndAt : new Date();
      const newEnd = new Date(baseEnd.getTime() + minutes * 60_000);
      await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: { scheduledEndAt: newEnd, updatedById: session.userId },
      });
      await prisma.maintenanceHistory.create({
        data: { mode: 'MAINTENANCE', action: 'EXTENDED', reason: `Extended by ${minutes} minutes`, endedAt: newEnd, actor: session.email },
      });
      invalidateMaintenanceCache();
      return NextResponse.json({ success: true, status: await evaluateMaintenanceState(), message: `Maintenance extended by ${minutes} minutes.` });
    }

    if (action === 'update_content') {
      await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: {
          heading: String(body.heading || current.heading).trim(),
          message: String(body.message || current.message).trim(),
          reason: body.reason !== undefined ? String(body.reason).trim() || null : current.reason,
          supportEmail: String(body.supportEmail || current.supportEmail).trim(),
          supportPhone: String(body.supportPhone || current.supportPhone).trim(),
          timezone: String(body.timezone || current.timezone).trim(),
          autoDeactivate: body.autoDeactivate !== undefined ? Boolean(body.autoDeactivate) : current.autoDeactivate,
          updatedById: session.userId,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'MAINTENANCE_CONTENT_UPDATED',
        entity: 'MaintenanceConfig',
        entityId: 'default',
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      invalidateMaintenanceCache();
      return NextResponse.json({ success: true, status: await evaluateMaintenanceState(), message: 'Maintenance page content saved.' });
    }

    return NextResponse.json({ error: 'Unsupported maintenance action.' }, { status: 400 });
  } catch (err) {
    console.error('Maintenance POST error:', err);
    return NextResponse.json({ error: 'Unable to update maintenance settings.' }, { status: 500 });
  }
}
