import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';

const trigger = process.argv.find((a) => a.startsWith('--trigger='))?.split('=')[1] || 'SCHEDULED';
const backupDir = process.env.BACKUP_DIR?.trim()
  ? path.resolve(process.env.BACKUP_DIR.trim())
  : path.join(process.cwd(), 'backups');
const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

function verifyIntegrity(filePath) {
  try {
    const out = execSync(
      `python3 -c "import sqlite3,sys;c=sqlite3.connect(sys.argv[1]);print(c.execute('PRAGMA integrity_check;').fetchone()[0]);c.close()" "${filePath}"`,
      { timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }
    )
      .toString('utf8')
      .trim();
    return { ok: out.toLowerCase() === 'ok', result: out };
  } catch {
    const fd = fs.openSync(filePath, 'r');
    const hdr = Buffer.alloc(16);
    fs.readSync(fd, hdr, 0, 16, 0);
    fs.closeSync(fd);
    const valid = hdr.toString('utf8', 0, 15) === 'SQLite format 3';
    return { ok: valid, result: valid ? 'SQLite header OK' : 'Invalid header' };
  }
}

async function run() {
  if (!dbUrl.startsWith('file:')) {
    console.log('[backup-db] External DB detected (PostgreSQL/MySQL). Use pg_dump / mysqldump in scheduled cron.');
    await prisma.$disconnect();
    return;
  }

  const rel = dbUrl.replace(/^file:/, '').split('?')[0];
  const src = path.isAbsolute(rel)
    ? rel
    : fs.existsSync(path.resolve(process.cwd(), 'prisma', rel))
    ? path.resolve(process.cwd(), 'prisma', rel)
    : path.resolve(process.cwd(), rel);

  if (!fs.existsSync(src)) {
    console.log(`[backup-db] Database file not created yet at ${src} — nothing to back up.`);
    await prisma.$disconnect();
    return;
  }

  // Safely checkpoint committed WAL pages before file copy
  await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);').catch(() => {});

  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `imperial-db-${trigger.toLowerCase()}-${stamp}.db`;
  const dest = path.join(backupDir, fileName);

  fs.copyFileSync(src, dest);
  const stat = fs.statSync(dest);
  const checksum = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
  const check = verifyIntegrity(dest);

  if (!check.ok) {
    try { fs.unlinkSync(dest); } catch {}
    throw new Error(`Backup integrity FAILED: ${check.result}`);
  }

  // Retain latest 30 verified historical backups (never deletes newest!)
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => ({ name: f, mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const old of files.slice(30)) {
    try { fs.unlinkSync(path.join(backupDir, old.name)); } catch {}
  }

  try {
    await prisma.backupRecord.create({
      data: {
        fileName,
        filePath: dest,
        sizeBytes: stat.size,
        checksum,
        trigger: ['MANUAL', 'SCHEDULED', 'PRE_DEPLOY', 'PRE_RESTORE', 'PRE_MIGRATE'].includes(trigger)
          ? trigger
          : 'SCHEDULED',
        status: 'SUCCESS',
        createdBy: 'scripts/backup-db.mjs',
      },
    });
  } catch {
    // Non-blocking if BackupRecord table not yet created
  }

  console.log(
    `[backup-db] Verified backup created: ${dest} (${Math.round(stat.size / 1024)} KB, sha256:${checksum.slice(0, 12)}, integrity:${check.result})`
  );
  await prisma.$disconnect();
}

run().catch(async (err) => {
  console.error('[backup-db] FAILED:', err.message);
  await prisma.$disconnect();
  process.exit(1);
});
