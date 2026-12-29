/**
 * Lightweight, zero-static-import Daily 9:00 PM IST (Asia/Kolkata) Scheduler.
 *
 * All heavy modules (Prisma, ExcelJS, pdf-lib, Nodemailer) are dynamically imported
 * ONLY inside the delayed timer tick so server boot / Next.js instrumentation stays
 * instant, tiny, and can NEVER crash the web server or cause HTTP 500 responses.
 */

const gScheduler = globalThis as typeof globalThis & {
  __ieDailySchedulerTimer?: ReturnType<typeof setInterval>;
  __ieDailySchedulerChecking?: boolean;
};

function getCurrentIstParts() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number(map.hour === '24' ? '0' : map.hour || '0');
  const minute = Number(map.minute || '0');
  return {
    dateStr: `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`,
    hour,
    minute,
    timestampLabel: `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${map.second || '00'} IST`,
  };
}

async function tickDailyScheduler() {
  if (gScheduler.__ieDailySchedulerChecking) return;
  gScheduler.__ieDailySchedulerChecking = true;
  try {
    const [{ default: prisma }, { getOrCreateDailyBackupConfig, runDailyBackupWorkflow }, { processScheduledActivityTransitions }] = await Promise.all([
      import('@/lib/prisma'),
      import('./runner'),
      import('@/lib/activity-scheduler'),
    ]);

    // 1. Run idempotent scheduled publication / expiry checks across ManagedActivities (Asia/Kolkata)
    await processScheduledActivityTransitions().catch(() => {});

    // 2. Check daily 9:00 PM IST backup & reporting workflow
    const config = await getOrCreateDailyBackupConfig();
    if (!config.enabled) return;

    const ist = getCurrentIstParts();
    const targetMinutes = config.scheduleHourIst * 60 + config.scheduleMinuteIst;
    const nowMinutes = ist.hour * 60 + ist.minute;

    if (nowMinutes < targetMinutes) return;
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
  try {
    if (gScheduler.__ieDailySchedulerTimer) return;
    // Wait 30s after server boot so startup & DB hydration finish cleanly first
    const initTimer = setTimeout(() => {
      void tickDailyScheduler();
    }, 30_000);
    if (typeof initTimer.unref === 'function') initTimer.unref();

    gScheduler.__ieDailySchedulerTimer = setInterval(() => {
      void tickDailyScheduler();
    }, 60_000);
    if (typeof gScheduler.__ieDailySchedulerTimer.unref === 'function') {
      gScheduler.__ieDailySchedulerTimer.unref();
    }
    console.log('[daily-backup-scheduler] Initialized 9:00 PM IST (Asia/Kolkata) background scheduler.');
  } catch (err) {
    console.warn('[daily-backup-scheduler] Failed to start safely:', err instanceof Error ? err.message : err);
  }
}
