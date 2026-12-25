import fs from 'fs';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { createDatabaseBackup, getGitSyncStatus, resolveSqliteDbPath } from '@/lib/system-ops';
import { getRecentRealtimeEvents } from '@/lib/realtime';
import { getFirebaseConfigStatus } from '@/lib/firebase-rtdb';
import { getAuthProviderEnvStatus } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const dbStart = Date.now();
  await prisma.$queryRaw`SELECT 1`;
  const dbLatencyMs = Date.now() - dbStart;
  const dbPath = resolveSqliteDbPath();
  const dbFileSizeBytes = dbPath && fs.existsSync(dbPath) ? fs.statSync(dbPath).size : null;

  const fifteenMinAgo = new Date(Date.now() - 15 * 60_000);
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60_000);

  const [
    totalUsers,
    activeUsers15m,
    failedRequests24h,
    openIncidents,
    incidents,
    backups,
    deployments,
    recentAudit,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { lastActivityAt: { gte: fifteenMinAgo } } }),
    prisma.auditLog.count({ where: { status: { in: ['FAILED', 'BLOCKED'] }, createdAt: { gte: twentyFourHoursAgo } } }),
    prisma.systemIncident.count({ where: { status: 'OPEN' } }),
    prisma.systemIncident.findMany({ orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.backupRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.deploymentRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.auditLog.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
  ]);

  const mem = process.memoryUsage();
  const git = getGitSyncStatus();
  const fb = getFirebaseConfigStatus();
  const authEnv = getAuthProviderEnvStatus();

  return NextResponse.json({
    server: {
      status: 'healthy',
      nodeVersion: process.version,
      env: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round(mem.rss / 1024 / 1024),
      memoryHeapMb: Math.round(mem.heapUsed / 1024 / 1024),
      sslEnforced: Boolean((process.env.APP_URL || '').startsWith('https://')),
    },
    database: {
      type: dbPath ? 'SQLite' : 'PostgreSQL / External',
      status: 'connected',
      latencyMs: dbLatencyMs,
      fileSizeBytes: dbFileSizeBytes,
      totalUsers,
    },
    metrics: {
      activeUsers15m,
      failedRequests24h,
      openIncidents,
      totalBackups: backups.length,
    },
    git,
    integrations: {
      firebaseConfigured: Boolean(fb.databaseUrl && fb.hasCredentials),
      firebaseUrl: fb.databaseUrl,
      googleOAuth: authEnv.googleOAuth,
      emailReady: authEnv.smtp || authEnv.resend,
      smsReady: authEnv.msg91 || authEnv.twilio,
      deployWebhookReady: Boolean(process.env.DEPLOY_WEBHOOK_SECRET),
    },
    incidents,
    backups,
    deployments,
    recentAudit,
    realtimeEvents: getRecentRealtimeEvents().slice(0, 20),
    timestamp: new Date().toISOString(),
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'create_backup') {
      const res = await createDatabaseBackup('MANUAL', session.email);
      await writeAuditLog({
        userId: session.userId,
        action: 'DATABASE_BACKUP_TRIGGERED',
        entity: 'BackupRecord',
        entityId: res.record.id,
        details: { ok: res.ok, fileName: res.record.fileName, sizeBytes: res.record.sizeBytes },
        status: res.ok ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { success: res.ok, record: res.record, error: res.error, message: res.ok ? `Backup created: ${res.record.fileName}` : res.error },
        { status: res.ok ? 200 : 500 }
      );
    }

    if (action === 'resolve_incident') {
      const id = String(body.id || '');
      const updated = await prisma.systemIncident.update({
        where: { id },
        data: { status: 'RESOLVED', resolvedAt: new Date(), resolvedBy: session.email },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'INCIDENT_RESOLVED',
        entity: 'SystemIncident',
        entityId: id,
        newValues: { status: 'RESOLVED', resolvedBy: session.email },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, incident: updated, message: 'Incident marked resolved.' });
    }

    return NextResponse.json({ error: 'Unsupported System Control action.' }, { status: 400 });
  } catch (err) {
    console.error('System control POST error:', err);
    return NextResponse.json({ error: 'Unable to execute system operation.' }, { status: 500 });
  }
}
