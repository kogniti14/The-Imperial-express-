import { execSync } from 'child_process';

/**
 * Ensures Prisma schema tables exist automatically during Hostinger / cloud deploys
 * when using SQLite (file:./dev.db), so fresh deploys never crash with missing tables.
 */
const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
if (dbUrl.startsWith('file:')) {
  try {
    console.log('[prepare-hostinger] Syncing SQLite schema via prisma db push...');
    execSync('npx prisma db push --skip-generate', {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: dbUrl },
    });
  } catch (err) {
    console.warn('[prepare-hostinger] Non-fatal schema push warning:', err instanceof Error ? err.message : err);
  }
} else {
  console.log('[prepare-hostinger] External database detected; skipping auto SQLite push.');
}
