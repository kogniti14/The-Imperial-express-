import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSupabaseConfigStatus } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [users, exams, registrations] = await Promise.all([
      prisma.user.count(),
      prisma.examination.count(),
      prisma.registration.count(),
    ]);
    const mem = process.memoryUsage();
    const supabase = getSupabaseConfigStatus();
    return NextResponse.json({
      status: 'ok',
      database: 'connected',
      dbEngine: supabase.dbEngine,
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
    });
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
