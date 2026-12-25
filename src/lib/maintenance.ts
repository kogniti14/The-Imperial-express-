import prisma from './prisma';
import { broadcastEvent } from './realtime';

export type EffectiveMaintenanceState =
  | 'ONLINE'
  | 'SCHEDULED'
  | 'MAINTENANCE_ACTIVE'
  | 'EMERGENCY_ACTIVE';

export interface MaintenanceSnapshot {
  state: EffectiveMaintenanceState;
  isLocked: boolean;
  emergencyLockdown: boolean;
  enabled: boolean;
  heading: string;
  message: string;
  reason: string | null;
  supportEmail: string;
  supportPhone: string;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  autoDeactivate: boolean;
  timezone: string;
}

export async function getOrCreateMaintenanceConfig() {
  const existing = await prisma.maintenanceConfig.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return prisma.maintenanceConfig.create({
    data: {
      id: 'default',
      enabled: false,
      emergencyLockdown: false,
      heading: 'We Are Currently Under Maintenance',
      message:
        'Our website is temporarily undergoing scheduled maintenance to improve your experience. We will be back shortly. Thank you for your patience.',
      supportEmail: 'info@theimperialexpress.com',
      supportPhone: '+91-11-4088-2200',
      autoDeactivate: true,
      timezone: 'Asia/Kolkata',
    },
  });
}

/**
 * Evaluates live maintenance state INCLUDING automatic server-side scheduling & auto-shutdown.
 * Persists transitions in the database across restarts and instances.
 */
export async function evaluateMaintenanceState(): Promise<MaintenanceSnapshot> {
  const now = new Date();
  let cfg = await getOrCreateMaintenanceConfig();

  // 1. Emergency Lockdown always overrides scheduled windows
  if (cfg.emergencyLockdown) {
    return toSnapshot(cfg, 'EMERGENCY_ACTIVE', true);
  }

  // 2. Auto-deactivate if maintenance is ON and autoDeactivate end time has passed
  if (cfg.enabled && cfg.autoDeactivate && cfg.scheduledEndAt && now >= cfg.scheduledEndAt) {
    cfg = await prisma.maintenanceConfig.update({
      where: { id: 'default' },
      data: { enabled: false, scheduledStartAt: null, scheduledEndAt: null },
    });
    await prisma.maintenanceHistory.create({
      data: {
        mode: 'SCHEDULED',
        action: 'AUTO_COMPLETED',
        reason: cfg.reason || 'Scheduled maintenance window completed automatically.',
        endedAt: now,
        actor: 'system-scheduler',
      },
    });
    broadcastEvent({
      type: 'MAINTENANCE_AUTO_COMPLETED',
      entity: 'MaintenanceConfig',
      summary: 'Scheduled maintenance completed automatically — website is back ONLINE.',
      status: 'SUCCESS',
    });
    return toSnapshot(cfg, 'ONLINE', false);
  }

  // 3. Manually enabled maintenance
  if (cfg.enabled) {
    return toSnapshot(cfg, 'MAINTENANCE_ACTIVE', true);
  }

  // 4. Scheduled start window reached -> auto-activate!
  if (cfg.scheduledStartAt && now >= cfg.scheduledStartAt) {
    if (!cfg.scheduledEndAt || now < cfg.scheduledEndAt) {
      cfg = await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: { enabled: true },
      });
      await prisma.maintenanceHistory.create({
        data: {
          mode: 'SCHEDULED',
          action: 'AUTO_ACTIVATED',
          reason: cfg.reason || 'Scheduled maintenance started automatically.',
          startedAt: now,
          endedAt: cfg.scheduledEndAt,
          actor: 'system-scheduler',
        },
      });
      broadcastEvent({
        type: 'MAINTENANCE_AUTO_ACTIVATED',
        entity: 'MaintenanceConfig',
        summary: 'Scheduled maintenance activated automatically — non-Super Admin access locked.',
        status: 'INFO',
      });
      return toSnapshot(cfg, 'MAINTENANCE_ACTIVE', true);
    }
    // Past both start & end with autoDeactivate
    if (cfg.autoDeactivate) {
      cfg = await prisma.maintenanceConfig.update({
        where: { id: 'default' },
        data: { scheduledStartAt: null, scheduledEndAt: null },
      });
    }
    return toSnapshot(cfg, 'ONLINE', false);
  }

  // 5. Future scheduled maintenance
  if (cfg.scheduledStartAt && now < cfg.scheduledStartAt) {
    return toSnapshot(cfg, 'SCHEDULED', false);
  }

  return toSnapshot(cfg, 'ONLINE', false);
}

function toSnapshot(cfg: any, state: EffectiveMaintenanceState, isLocked: boolean): MaintenanceSnapshot {
  return {
    state,
    isLocked,
    emergencyLockdown: Boolean(cfg.emergencyLockdown),
    enabled: Boolean(cfg.enabled),
    heading: cfg.heading,
    message: cfg.message,
    reason: cfg.reason || null,
    supportEmail: cfg.supportEmail,
    supportPhone: cfg.supportPhone,
    scheduledStartAt: cfg.scheduledStartAt ? cfg.scheduledStartAt.toISOString() : null,
    scheduledEndAt: cfg.scheduledEndAt ? cfg.scheduledEndAt.toISOString() : null,
    autoDeactivate: Boolean(cfg.autoDeactivate),
    timezone: cfg.timezone || 'Asia/Kolkata',
  };
}
