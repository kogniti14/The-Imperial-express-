import fs from 'fs';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import {
  createDatabaseBackup,
  getGitSyncStatus,
  resolveSqliteDbPath,
  verifyLocalBackupRecord,
  restoreLocalSqliteBackup,
  recordIncident,
} from '@/lib/system-ops';
import {
  backupEncryptedDbToFirebase,
  listCloudVaultBackups,
  restoreCloudVaultBackup,
} from '@/lib/firebase-vault';
import {
  runDataIntegrityCheck,
  saveIntegrityBaseline,
  collectIntegrityCounts,
} from '@/lib/data-integrity';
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
    integrity,
    cloudVault,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { lastActivityAt: { gte: fifteenMinAgo } } }),
    prisma.auditLog.count({ where: { status: { in: ['FAILED', 'BLOCKED'] }, createdAt: { gte: twentyFourHoursAgo } } }),
    prisma.systemIncident.count({ where: { status: 'OPEN' } }),
    prisma.systemIncident.findMany({ orderBy: { createdAt: 'desc' }, take: 25 }),
    prisma.backupRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.deploymentRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.auditLog.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
    runDataIntegrityCheck(),
    listCloudVaultBackups(),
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
      cloudBackupsCount: cloudVault.backups.length,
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
    integrity,
    cloudBackups: cloudVault,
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
      const [localRes, cloudRes] = await Promise.all([
        createDatabaseBackup('MANUAL', session.email),
        backupEncryptedDbToFirebase(true, {
          saveHistory: true,
          trigger: 'MANUAL',
          createdBy: session.email,
        }).catch((err) => ({ ok: false, error: err instanceof Error ? err.message : 'Cloud backup error', skipped: false, historyId: null })),
      ]);

      // Auto-update verified baseline ONLY when integrity has zero unexpected drops
      const integrity = await runDataIntegrityCheck();
      if (integrity.anomalies.length === 0) {
        await saveIntegrityBaseline(integrity.current, session.email);
      } else {
        await recordIncident({
          severity: 'CRITICAL',
          source: 'integrity-monitor',
          title: 'Unexpected Record Count Drop Detected',
          message: integrity.anomalies.map((a) => `${a.label}: ${a.previous} -> ${a.current} (${a.delta})`).join('; '),
        });
      }

      await writeAuditLog({
        userId: session.userId,
        action: 'DATABASE_BACKUP_TRIGGERED',
        entity: 'BackupRecord',
        entityId: localRes.record.id,
        details: {
          localOk: localRes.ok,
          fileName: localRes.record.fileName,
          sizeBytes: localRes.record.sizeBytes,
          cloudOk: cloudRes.ok,
          cloudHistoryId: (cloudRes as any).historyId || null,
        },
        status: localRes.ok || cloudRes.ok ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });

      const msgParts = [];
      if (localRes.ok) msgParts.push(`Local verified backup: ${localRes.record.fileName}`);
      if (cloudRes.ok) msgParts.push(`Encrypted Cloud Vault version saved`);
      return NextResponse.json(
        {
          success: localRes.ok || cloudRes.ok,
          record: localRes.record,
          cloud: cloudRes,
          error: !localRes.ok && !cloudRes.ok ? localRes.error : undefined,
          message: msgParts.length ? msgParts.join(' · ') : localRes.error,
        },
        { status: localRes.ok || cloudRes.ok ? 200 : 500 }
      );
    }

    if (action === 'verify_backup') {
      const id = String(body.id || '');
      const result = await verifyLocalBackupRecord(id);
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }

    if (action === 'restore_local_backup') {
      if (String(body.confirmText || '').trim() !== 'RESTORE') {
        return NextResponse.json(
          { error: 'Explicit confirmation required: type RESTORE to confirm restoring from backup.' },
          { status: 400 }
        );
      }
      const id = String(body.id || '');
      const res = await restoreLocalSqliteBackup(id, session.email);
      await writeAuditLog({
        userId: session.userId,
        action: 'LOCAL_BACKUP_RESTORED',
        entity: 'BackupRecord',
        entityId: id,
        details: res as any,
        status: res.ok ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    if (action === 'restore_cloud_backup') {
      if (String(body.confirmText || '').trim() !== 'RESTORE') {
        return NextResponse.json(
          { error: 'Explicit confirmation required: type RESTORE to confirm cloud vault restoration.' },
          { status: 400 }
        );
      }
      const backupId = String(body.backupId || 'latest');
      const res = await restoreCloudVaultBackup(backupId, session.email);
      await writeAuditLog({
        userId: session.userId,
        action: 'CLOUD_BACKUP_RESTORED',
        entity: 'FirebaseRTDB',
        entityId: backupId,
        details: res as any,
        status: res.ok ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }

    if (action === 'refresh_baseline') {
      const counts = await collectIntegrityCounts();
      const baseline = await saveIntegrityBaseline(counts, session.email);
      await writeAuditLog({
        userId: session.userId,
        action: 'INTEGRITY_BASELINE_UPDATED',
        entity: 'SystemSetting',
        entityId: 'integrity_baseline_v1',
        newValues: counts as any,
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({
        success: true,
        baseline,
        message: 'Verified Data Integrity baseline updated across all 20 modules.',
      });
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
