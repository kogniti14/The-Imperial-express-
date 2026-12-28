import prisma from '@/lib/prisma';
import { getIstDateParts } from './data-collector';
import { getOrCreateDailyBackupConfig, runDailyBackupWorkflow } from './runner';

const gScheduler = globalThis as typeof globalThis & {
  __ieDailySchedulerTimer?: ReturnType<typeof setInterval>;
  __ieDailySchedulerChecking?: boolean;
};

async function tickDailyScheduler() {
  if (gScheduler.__ieDailySchedulerChecking) return;
  gScheduler.__ieDailySchedulerChecking = true;
  try {
    const config = await getOrCreateDailyBackupConfig();
    if (!config.enabled) return;

    const ist = getIstDateParts();
    const targetMinutes = config.scheduleHourIst * 60 + config.scheduleMinuteIst;
    const nowMinutes = ist.hour * 60 + ist.minute;

    // Only run once we reach or pass the scheduled IST time (default 21:00 IST)
    if (nowMinutes < targetMinutes) return;

    // Already ran successfully or attempted today? Skip!
    if (config.lastRunDateIst === ist.dateStr) return;

    const existing = await prisma.dailyReportRun.findFirst({
      where: {
        reportDate: ist.dateStr,
        trigger: { in: ['SCHEDULED', 'CATCH_UP'] },
        status: { in: ['VERIFIED', 'EMAIL_SENT', 'PARTIAL_FAILED', 'GENERATING', 'GENERATED'] },
      },
      select: { id: true },
    });
    if (existing) return;

    const isMissed = nowMinutes > targetMinutes + 5;
    console.log(
      `[daily-backup-scheduler] Triggering ${isMissed ? 'CATCH_UP' : 'SCHEDULED'} backup for ${ist.dateStr} (${ist.timestampLabel})`
    );
    await runDailyBackupWorkflow({
      reportDate: ist.dateStr,
      trigger: isMissed ? 'CATCH_UP' : 'SCHEDULED',
      missedExecution: isMissed,
      actorName: isMissed ? 'Missed-Run Auto Catch-Up' : 'Daily 9:00 PM IST Scheduler',
    });
  } catch (err) {
    console.warn('[daily-backup-scheduler] Tick skipped:', err instanceof Error ? err.message : err);
  } finally {
    gScheduler.__ieDailySchedulerChecking = false;
  }
}

export function startDailyBackupScheduler() {
  if (gScheduler.__ieDailySchedulerTimer) return;
  // Delay initial catch-up check by 20s so DB hydration finishes first after boot
  setTimeout(() => {
    void tickDailyScheduler();
  }, 20_000);
  // Check every 60 seconds independently of user login or browser activity
  gScheduler.__ieDailySchedulerTimer = setInterval(() => {
    void tickDailyScheduler();
  }, 60_000);
  if (typeof gScheduler.__ieDailySchedulerTimer.unref === 'function') {
    gScheduler.__ieDailySchedulerTimer.unref();
  }
  console.log('[daily-backup-scheduler] Initialized 9:00 PM IST (Asia/Kolkata) background scheduler.');
}
