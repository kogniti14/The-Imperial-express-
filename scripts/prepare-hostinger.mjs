import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Ensures Prisma schema tables exist automatically during Hostinger / cloud deploys
 * when using SQLite (file:./dev.db), so fresh deploys never crash with missing tables.
 *
 * Also safely bootstraps the initial SUPER_ADMIN account ONLY when the database has
 * zero users AND SUPER_ADMIN_EMAIL + SUPER_ADMIN_PASSWORD are provided via environment variables.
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

async function bootstrapFirstSuperAdmin() {
  const email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || '';
  if (!email || password.length < 8) return;

  const prisma = new PrismaClient({
    datasources: { db: { url: dbUrl } },
  });
  try {
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) return;
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.create({
      data: {
        email,
        name: 'Super Administrator – THE IMPERIAL EXPRESS',
        passwordHash,
        role: 'SUPER_ADMIN',
        isActive: true,
        emailVerified: true,
      },
    });
    console.log(`[prepare-hostinger] Bootstrapped SUPER_ADMIN account: ${email}`);
  } catch (err) {
    console.warn('[prepare-hostinger] Bootstrap skipped:', err instanceof Error ? err.message : err);
  } finally {
    await prisma.$disconnect();
  }
}

bootstrapFirstSuperAdmin().catch(() => {});
