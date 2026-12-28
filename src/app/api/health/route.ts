import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSupabaseConfigStatus } from '@/lib/supabase/admin';
import { getAppBuildTime, getAppVersion, getContentRevisionState } from '@/lib/release';
import { getFirebaseConfigStatus } from '@/lib/firebase-rtdb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const start = Date.now();
  // Safely ensure the 9:00 PM IST background scheduler singleton is alive (never blocks or throws!)
  try {
    if (process.env.DISABLE_INTERNAL_SCHEDULER !== 'true') {
      void import('@/lib/daily-backup/scheduler')
        .then((m) => m.startDailyBackupScheduler())
        .catch(() => {});
    }
  } catch {
    // Non-fatal
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [users, exams, registrations] = await Promise.all([
      prisma.user.count(),
      prisma.examination.count(),
      prisma.registration.count(),
    ]);
    const mem = process.memoryUsage();
    const supabase = getSupabaseConfigStatus();
    const firebase = getFirebaseConfigStatus();
    const rev = getContentRevisionState();
    const storageVault =
      supabase.dbEngine !== 'sqlite'
        ? 'external-persistent-db'
        : supabase.hasServiceRoleKey
          ? 'supabase-encrypted-vault'
          : firebase.hasCredentials && firebase.databaseUrl
            ? 'firebase-encrypted-vault'
            : 'local-sqlite-only';
    return NextResponse.json(
      {
        status: 'ok',
        version: getAppVersion(),
        buildTime: getAppBuildTime(),
        contentRevision: rev.revision,
        database: 'connected',
        dbEngine: supabase.dbEngine,
        storageVault,
        supabase: {
          configured: supabase.configured,
          hasServerKey: supabase.hasServiceRoleKey,
          keySource: supabase.serverKeySource,
          hasPublishableKey: supabase.hasAnonKey,
        },
        latencyMs: Date.now() - start,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      },
      counts: { users, exams, registrations },
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'CDN-Cache-Control': 'no-store',
      },
    }
  );
  } catch (err) {
    return NextResponse.json(
      {
        status: 'degraded',
        database: 'disconnected',
        error: err instanceof Error ? err.message : 'Database connectivity check failed',
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
