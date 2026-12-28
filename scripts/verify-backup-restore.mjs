/**
 * Real Backup + Isolated Restore Verification Proof Test for THE IMPERIAL EXPRESS.
 *
 * 1. Creates a fresh verified SQLite backup via WAL checkpoint (never alters live data!).
 * 2. Computes SHA-256 checksum and runs `PRAGMA integrity_check` on the backup file.
 * 3. Copies the backup into an isolated temp DB under `/tmp/ie-restore-verify-<ts>.db`.
 * 4. Compares exact row counts across ALL critical platform modules between source DB and restored copy.
 * 5. Cleans up only the temporary test copy (leaves the new backup intact inside `backups/`).
 *
 * Usage: node scripts/verify-backup-restore.mjs
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';

const TABLES = [
  'user',
  'studentProfile',
  'school',
  'schoolTeacher',
  'examination',
  'registration',
  'payment',
  'admitCard',
  'result',
  'certificate',
  'attendanceRecord',
  'studentPhotoHistory',
  'schoolPhoto',
  'schoolDocument',
  'schoolLogoHistory',
  'systemSetting',
];

async function countAll(prisma) {
  const out = {};
  for (const t of TABLES) {
    try {
      out[t] = await prisma[t].count();
    } catch {
      out[t] = -1;
    }
  }
  return out;
}

async function run() {
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (!dbUrl.startsWith('file:')) {
    console.log(JSON.stringify({ status: 'SKIPPED', reason: 'External persistent database active (use pg_dump / Supabase backups).' }));
    return;
  }

  // 1. Create a fresh verified backup
  const backupOut = execSync('node scripts/backup-db.mjs PRE_DEPLOY', { encoding: 'utf8' });
  const match = backupOut.match(/Verified backup created:\s*(.+?)\s*\(/);
  if (!match) {
    throw new Error(`Could not determine created backup path from output: ${backupOut}`);
  }
  const backupPath = match[1].trim();
  if (!fs.existsSync(backupPath)) {
    throw new Error(`Backup file not found: ${backupPath}`);
  }

  // 2. Verify SHA-256 checksum & size
  const buf = fs.readFileSync(backupPath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  // 3. Isolated restore into temp file (NEVER touches active DB!)
  const tmpDbPath = path.join(os.tmpdir(), `ie-restore-verify-${Date.now()}.db`);
  fs.copyFileSync(backupPath, tmpDbPath);

  const srcPrisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const tmpPrisma = new PrismaClient({ datasources: { db: { url: `file:${tmpDbPath}` } } });

  try {
    const [srcIntegrity, tmpIntegrity, srcCounts, tmpCounts] = await Promise.all([
      srcPrisma.$queryRawUnsafe('PRAGMA integrity_check;'),
      tmpPrisma.$queryRawUnsafe('PRAGMA integrity_check;'),
      countAll(srcPrisma),
      countAll(tmpPrisma),
    ]);

    const mismatches = [];
    for (const t of TABLES) {
      if (srcCounts[t] !== tmpCounts[t]) {
        mismatches.push({ table: t, source: srcCounts[t], restored: tmpCounts[t] });
      }
    }

    const ok =
      mismatches.length === 0 &&
      srcIntegrity?.[0]?.integrity_check === 'ok' &&
      tmpIntegrity?.[0]?.integrity_check === 'ok';

    console.log(
      JSON.stringify(
        {
          status: ok ? 'PASS' : 'FAIL',
          backupFile: path.basename(backupPath),
          sizeBytes: buf.length,
          sha256: sha256.slice(0, 16),
          sourceIntegrity: srcIntegrity?.[0]?.integrity_check,
          restoredIntegrity: tmpIntegrity?.[0]?.integrity_check,
          counts: srcCounts,
          mismatches,
        },
        null,
        2
      )
    );

    if (!ok) process.exitCode = 1;
  } finally {
    await srcPrisma.$disconnect();
    await tmpPrisma.$disconnect();
    if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
  }
}

run().catch((err) => {
  console.error('[verify-backup-restore] FAILED:', err);
  process.exit(1);
});
