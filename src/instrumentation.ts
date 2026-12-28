export async function register() {
  // Run ONLY inside Node.js server runtime (never Edge/browser)
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startDailyBackupScheduler } = await import('@/lib/daily-backup/scheduler');
    startDailyBackupScheduler();
  }
}
