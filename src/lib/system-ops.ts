import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';
import prisma from './prisma';
import { broadcastEvent } from './realtime';

const BACKUP_DIR = path.join(process.cwd(), 'backups');

export function resolveSqliteDbPath(): string | null {
  const dbUrl = process.env.DATABASE_URL || '';
  if (!dbUrl.startsWith('file:')) return null;
  const rel = dbUrl.replace(/^file:/, '').split('?')[0];
  if (path.isAbsolute(rel)) return rel;
  const schemaRelative = path.resolve(process.cwd(), 'prisma', rel);
  if (fs.existsSync(schemaRelative)) return schemaRelative;
  const cwdRelative = path.resolve(process.cwd(), rel);
  return fs.existsSync(cwdRelative) ? cwdRelative : schemaRelative;
}

export async function createDatabaseBackup(trigger: 'MANUAL' | 'SCHEDULED' | 'PRE_DEPLOY' = 'MANUAL', createdBy?: string) {
  const sourcePath = resolveSqliteDbPath();
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    const errMsg = !sourcePath
      ? 'DATABASE_URL is not SQLite (file:). For PostgreSQL production databases, schedule pg_dump via cron.'
      : `Database file not found at ${sourcePath}`;
    const failed = await prisma.backupRecord.create({
      data: { fileName: 'unavailable', filePath: sourcePath || 'postgresql', sizeBytes: 0, trigger, status: 'FAILED', error: errMsg, createdBy: createdBy || null },
    });
    broadcastEvent({ type: 'BACKUP_FAILED', entity: 'BackupRecord', summary: errMsg, status: 'FAILED' });
    return { ok: false, record: failed, error: errMsg };
  }

  try {
    if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `imperial-db-${trigger.toLowerCase()}-${stamp}.db`;
    const destPath = path.join(BACKUP_DIR, fileName);

    fs.copyFileSync(sourcePath, destPath);
    const stat = fs.statSync(destPath);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(destPath)).digest('hex');

    // Rotate safely: keep latest 20 backup files
    const existingFiles = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.db'))
      .map((f) => ({ name: f, mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const old of existingFiles.slice(20)) {
      try { fs.unlinkSync(path.join(BACKUP_DIR, old.name)); } catch { /* ignore */ }
    }

    const record = await prisma.backupRecord.create({
      data: {
        fileName,
        filePath: `backups/${fileName}`,
        sizeBytes: stat.size,
        checksum: hash,
        trigger,
        status: 'SUCCESS',
        createdBy: createdBy || null,
      },
    });

    broadcastEvent({
      type: 'BACKUP_CREATED',
      entity: 'BackupRecord',
      summary: `Backup ${fileName} (${Math.round(stat.size / 1024)} KB) completed`,
      status: 'SUCCESS',
    });
    return { ok: true, record };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Backup failed';
    const failed = await prisma.backupRecord.create({
      data: { fileName: 'error', filePath: 'backups/', sizeBytes: 0, trigger, status: 'FAILED', error: errMsg, createdBy: createdBy || null },
    });
    await recordIncident({ severity: 'ERROR', source: 'backup', title: 'Database Backup Failed', message: errMsg });
    return { ok: false, record: failed, error: errMsg };
  }
}

export async function recordIncident(params: {
  severity?: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
  source: string;
  title: string;
  message: string;
  stackTrace?: string | null;
}) {
  try {
    const incident = await prisma.systemIncident.create({
      data: {
        severity: params.severity || 'ERROR',
        source: params.source,
        title: params.title,
        message: params.message.slice(0, 1000),
        stackTrace: params.stackTrace ? params.stackTrace.slice(0, 3000) : null,
        status: 'OPEN',
      },
    });
    broadcastEvent({
      type: 'INCIDENT_OPENED',
      entity: 'SystemIncident',
      summary: `[${incident.severity}] ${incident.title}`,
      status: 'FAILED',
    });
    return incident;
  } catch {
    return null;
  }
}

function safeExec(cmd: string): string | null {
  try {
    return execSync(cmd, { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 })
      .toString('utf8')
      .trim();
  } catch {
    return null;
  }
}

export function getGitSyncStatus() {
  const branch = safeExec('git rev-parse --abbrev-ref HEAD') || 'unknown';
  const headSha = safeExec('git rev-parse --short HEAD') || 'unknown';
  const headMsg = safeExec('git log -1 --pretty=%s') || '—';
  const headDate = safeExec('git log -1 --pretty=%cI') || null;
  const remoteUrl = safeExec('git remote get-url origin') || null;
  const dirtyRaw = safeExec('git status --porcelain') || '';
  const uncommittedCount = dirtyRaw ? dirtyRaw.split('\n').filter(Boolean).length : 0;
  const recentRaw = safeExec('git log -n 8 --pretty=%h||%s||%cI') || '';
  const recentCommits = recentRaw
    ? recentRaw.split('\n').filter(Boolean).map((line) => {
        const [sha, message, date] = line.split('||');
        return { sha, message, date };
      })
    : [];
  const hasWorkflow = fs.existsSync(path.join(process.cwd(), '.github', 'workflows', 'deploy.yml'));

  return {
    branch,
    headSha,
    headMsg,
    headDate,
    remoteUrl,
    uncommittedCount,
    recentCommits,
    hasWorkflow,
  };
}
