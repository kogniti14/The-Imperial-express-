import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { getBackupDir, restoreLocalSqliteBackup } from '@/lib/system-ops';
import {
  getOrCreateDailyBackupConfig,
  resendAdminConsolidatedReport,
  resendSchoolDailyReport,
  retryFailedDailyOperations,
  runDailyBackupWorkflow,
  runStagingRestoreTest,
} from '@/lib/daily-backup/runner';
import { getIstDateParts } from '@/lib/daily-backup/data-collector';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

async function requireSuperAdmin() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) };
  if (session.role !== 'SUPER_ADMIN') {
    return { error: NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 }) };
  }
  return { session };
}

export async function GET(req: NextRequest) {
  const guard = await requireSuperAdmin();
  if (guard.error) return guard.error;

  const runId = req.nextUrl.searchParams.get('runId');
  const [config, runs, backupRecords] = await Promise.all([
    getOrCreateDailyBackupConfig(),
    prisma.dailyReportRun.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        artifacts: {
          orderBy: { scope: 'asc' },
          select: {
            id: true,
            schoolId: true,
            scope: true,
            format: true,
            fileName: true,
            mimeType: true,
            sizeBytes: true,
            sha256: true,
            storageType: true,
            encrypted: true,
            recordCount: true,
            expiresAt: true,
            createdAt: true,
          },
        },
        _count: { select: { schoolDeliveries: true } },
      },
    }),
    prisma.backupRecord.findMany({
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
  ]);

  let selectedRunDetails = null;
  if (runId) {
    selectedRunDetails = await prisma.dailyReportRun.findUnique({
      where: { id: runId },
      include: {
        schoolDeliveries: { orderBy: { schoolName: 'asc' } },
        artifacts: { orderBy: { scope: 'asc' } },
      },
    });
  }

  const ist = getIstDateParts();
  return NextResponse.json({
    istNow: ist.timestampLabel,
    todayIst: ist.dateStr,
    config,
    runs,
    selectedRunDetails,
    backupRecords,
    emailConfigured: Boolean(process.env.RESEND_API_KEY?.trim() || (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)),
    supabaseVaultConfigured: Boolean(process.env.SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_API_KEY)),
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireSuperAdmin();
  if (guard.error) return guard.error;
  const session = guard.session!;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '').toUpperCase();

  if (action === 'RUN_NOW') {
    const reportDate = typeof body.reportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.reportDate)
      ? body.reportDate
      : getIstDateParts().dateStr;
    const res = await runDailyBackupWorkflow({
      reportDate,
      trigger: 'MANUAL',
      force: true,
      actorId: session.userId,
      actorName: session.name || session.email,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 500 });
  }

  if (action === 'UPDATE_CONFIG') {
    const hour = Math.max(0, Math.min(23, Number(body.scheduleHourIst ?? 21)));
    const minute = Math.max(0, Math.min(59, Number(body.scheduleMinuteIst ?? 0)));
    const retention = Math.max(7, Math.min(3650, Number(body.retentionDays ?? 90)));
    const adminEmail = String(body.adminEmail || 'info@theimperialexpress.com').trim();
    if (!adminEmail.includes('@')) {
      return NextResponse.json({ error: 'Valid admin email address is required.' }, { status: 400 });
    }
    const updated = await prisma.dailyBackupConfig.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        enabled: Boolean(body.enabled ?? true),
        scheduleHourIst: hour,
        scheduleMinuteIst: minute,
        timezone: 'Asia/Kolkata',
        adminEmail,
        retentionDays: retention,
        includeParentDetails: Boolean(body.includeParentDetails ?? true),
        includePaymentDetails: Boolean(body.includePaymentDetails ?? true),
        includeExamDetails: Boolean(body.includeExamDetails ?? true),
        includeActivityLog: Boolean(body.includeActivityLog ?? true),
        sendSchoolEmails: Boolean(body.sendSchoolEmails ?? true),
        sendAdminEmail: Boolean(body.sendAdminEmail ?? true),
        updatedById: session.userId,
        updatedByName: session.name || session.email,
      },
      update: {
        enabled: Boolean(body.enabled ?? true),
        scheduleHourIst: hour,
        scheduleMinuteIst: minute,
        adminEmail,
        retentionDays: retention,
        includeParentDetails: Boolean(body.includeParentDetails ?? true),
        includePaymentDetails: Boolean(body.includePaymentDetails ?? true),
        includeExamDetails: Boolean(body.includeExamDetails ?? true),
        includeActivityLog: Boolean(body.includeActivityLog ?? true),
        sendSchoolEmails: Boolean(body.sendSchoolEmails ?? true),
        sendAdminEmail: Boolean(body.sendAdminEmail ?? true),
        updatedById: session.userId,
        updatedByName: session.name || session.email,
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'DAILY_BACKUP_CONFIG_UPDATED',
        entity: 'DailyBackupConfig',
        entityId: 'default',
        details: `Schedule ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} IST, retention ${retention}d, enabled=${updated.enabled}`,
        status: 'SUCCESS',
      },
    });
    return NextResponse.json({ ok: true, config: updated });
  }

  if (action === 'RETRY_FAILED') {
    const runId = String(body.runId || '');
    if (!runId) return NextResponse.json({ error: 'runId is required.' }, { status: 400 });
    const res = await retryFailedDailyOperations(runId, session.name || session.email);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (action === 'RESEND_SCHOOL') {
    const id = String(body.dailySchoolReportId || '');
    if (!id) return NextResponse.json({ error: 'dailySchoolReportId is required.' }, { status: 400 });
    const res = await resendSchoolDailyReport(id, session.name || session.email);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (action === 'RESEND_ADMIN') {
    const runId = String(body.runId || '');
    if (!runId) return NextResponse.json({ error: 'runId is required.' }, { status: 400 });
    const res = await resendAdminConsolidatedReport(runId, session.name || session.email);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (action === 'STAGING_RESTORE_TEST') {
    const backupRecordId = typeof body.backupRecordId === 'string' && body.backupRecordId ? body.backupRecordId : undefined;
    const res = await runStagingRestoreTest(backupRecordId);
    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'STAGING_RESTORE_TEST',
        entity: 'BackupRecord',
        entityId: backupRecordId || 'latest',
        details: `Isolated staging restore test: ok=${res.ok}`,
        status: res.ok ? 'SUCCESS' : 'FAILED',
      },
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 500 });
  }

  if (action === 'RESTORE_LIVE_DB') {
    if (body.confirmation !== 'RESTORE_LIVE_DB') {
      return NextResponse.json(
        { error: 'Explicit confirmation phrase "RESTORE_LIVE_DB" is required to restore the live database.' },
        { status: 400 }
      );
    }
    const backupRecordId = String(body.backupRecordId || '');
    if (!backupRecordId) return NextResponse.json({ error: 'backupRecordId is required.' }, { status: 400 });
    const res = await restoreLocalSqliteBackup(backupRecordId, session.name || session.email);
    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'LIVE_DB_RESTORE',
        entity: 'BackupRecord',
        entityId: backupRecordId,
        details: `Controlled live restore by ${session.email}: ok=${res.ok}`,
        status: res.ok ? 'SUCCESS' : 'FAILED',
      },
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 500 });
  }

  if (action === 'CLEANUP_EXPIRED') {
    const now = new Date();
    const expired = await prisma.dailyReportArtifact.findMany({ where: { expiresAt: { lt: now } } });
    let removed = 0;
    for (const art of expired) {
      const localPath = path.join(getBackupDir(), art.storageKey);
      if (fs.existsSync(localPath)) {
        try { fs.unlinkSync(localPath); } catch {}
      }
      await prisma.dailyReportArtifact.delete({ where: { id: art.id } });
      removed += 1;
    }
    return NextResponse.json({ ok: true, removed });
  }

  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
