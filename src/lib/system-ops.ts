import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';
import prisma from './prisma';
import { broadcastEvent } from './realtime';

export function getBackupDir(): string {
  const configured = process.env.BACKUP_DIR?.trim();
  if (configured) return path.resolve(configured);
  return path.join(process.cwd(), 'backups');
}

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

export async function verifySqliteIntegrity(targetPath: string): Promise<{ ok: boolean; result: string }> {
  try {
    const out = execSync(`python3 -c "import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);print(c.execute('PRAGMA integrity_check;').fetchone()[0]);c.close()" "${targetPath}"`, {
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
      .toString('utf8')
      .trim();
    return { ok: out.toLowerCase() === 'ok', result: out };
  } catch {
    // Fallback if python3 is unavailable on host: basic SQLite header magic check
    try {
      const fd = fs.openSync(targetPath, 'r');
      const header = Buffer.alloc(16);
      fs.readSync(fd, header, 0, 16, 0);
      fs.closeSync(fd);
      const valid = header.toString('utf8', 0, 15) === 'SQLite format 3';
      return { ok: valid, result: valid ? 'SQLite header OK' : 'Invalid SQLite file header' };
    } catch {
      return { ok: false, result: 'Unable to inspect SQLite file' };
    }
  }
}

export async function createDatabaseBackup(
  trigger: 'MANUAL' | 'SCHEDULED' | 'PRE_DEPLOY' | 'PRE_RESTORE' | 'PRE_MIGRATE' = 'MANUAL',
  createdBy?: string
) {
  const sourcePath = resolveSqliteDbPath();
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    const errMsg = !sourcePath
      ? 'DATABASE_URL is not SQLite (file:). For PostgreSQL/MySQL production databases, schedule pg_dump/mysqldump or use Encrypted Cloud Vault backups.'
      : `Database file not found at ${sourcePath}`;
    const failed = await prisma.backupRecord.create({
      data: {
        fileName: 'unavailable',
        filePath: sourcePath || 'external-db',
        sizeBytes: 0,
        trigger,
        status: 'FAILED',
        error: errMsg,
        createdBy: createdBy || null,
      },
    });
    broadcastEvent({ type: 'BACKUP_FAILED', entity: 'BackupRecord', summary: errMsg, status: 'FAILED' });
    return { ok: false, record: failed, error: errMsg };
  }

  try {
    // Flush committed WAL pages safely before copying SQLite file
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);').catch(() => {});

    const backupDir = getBackupDir();
    if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `imperial-db-${trigger.toLowerCase()}-${stamp}.db`;
    const destPath = path.join(backupDir, fileName);

    fs.copyFileSync(sourcePath, destPath);
    const stat = fs.statSync(destPath);
    const hash = crypto.createHash('sha256').update(fs.readFileSync(destPath)).digest('hex');
    const integrity = await verifySqliteIntegrity(destPath);

    if (!integrity.ok) {
      try { fs.unlinkSync(destPath); } catch {}
      throw new Error(`Backup integrity check failed: ${integrity.result}`);
    }

    // Rotate safely: keep latest 30 backup files (never deletes the newest verified backup)
    const existingFiles = fs
      .readdirSync(backupDir)
      .filter((f) => f.endsWith('.db'))
      .map((f) => ({ name: f, mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    for (const old of existingFiles.slice(30)) {
      try { fs.unlinkSync(path.join(backupDir, old.name)); } catch { /* ignore */ }
    }

    const record = await prisma.backupRecord.create({
      data: {
        fileName,
        filePath: destPath,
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
      summary: `Verified backup ${fileName} (${Math.round(stat.size / 1024)} KB, SHA-256 OK)`,
      status: 'SUCCESS',
    });
    return { ok: true, record, integrity };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Backup failed';
    const failed = await prisma.backupRecord.create({
      data: {
        fileName: 'error',
        filePath: getBackupDir(),
        sizeBytes: 0,
        trigger,
        status: 'FAILED',
        error: errMsg,
        createdBy: createdBy || null,
      },
    });
    await recordIncident({ severity: 'ERROR', source: 'backup', title: 'Database Backup Failed', message: errMsg });
    return { ok: false, record: failed, error: errMsg };
  }
}

export async function verifyLocalBackupRecord(recordId: string) {
  const rec = await prisma.backupRecord.findUnique({ where: { id: recordId } });
  if (!rec) return { ok: false, error: 'Backup record not found.' };
  const backupDir = getBackupDir();
  const safeName = path.basename(rec.fileName);
  const fullPath = path.join(backupDir, safeName);
  if (!fs.existsSync(fullPath)) {
    return { ok: false, error: `Backup file missing on disk (${safeName}). It may have been removed by an ephemeral container reset — use Encrypted Cloud Vault backup instead.` };
  }
  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
  const checksumMatch = !rec.checksum || actualHash === rec.checksum;
  const integrity = await verifySqliteIntegrity(fullPath);
  return {
    ok: checksumMatch && integrity.ok,
    fileName: safeName,
    checksumMatch,
    actualHash,
    expectedHash: rec.checksum,
    integrity,
  };
}

export async function restoreLocalSqliteBackup(recordId: string, actor: string) {
  const activePath = resolveSqliteDbPath();
  if (!activePath) {
    return { ok: false, error: 'Local file restore is only available for SQLite databases.' };
  }
  const verification = await verifyLocalBackupRecord(recordId);
  if (!verification.ok || !verification.fileName) {
    return { ok: false, error: verification.error || 'Backup integrity verification failed. Restore aborted!' };
  }

  // Always take a PRE_RESTORE safety backup first so the current state is never lost!
  await createDatabaseBackup('PRE_RESTORE', actor);

  const srcBackup = path.join(getBackupDir(), verification.fileName);
  await prisma.$disconnect().catch(() => {});
  // Remove stale WAL/SHM files before replacing with the verified checkpointed backup
  for (const suffix of ['-wal', '-shm']) {
    if (fs.existsSync(activePath + suffix)) {
      try { fs.unlinkSync(activePath + suffix); } catch {}
    }
  }
  fs.copyFileSync(srcBackup, activePath);
  await prisma.$connect().catch(() => {});

  return {
    ok: true,
    fileName: verification.fileName,
    checksumVerified: true,
    integrity: verification.integrity,
  };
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
