import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';

const trigger = process.argv.find((a) => a.startsWith('--trigger='))?.split('=')[1] || 'SCHEDULED';
const backupDir = path.join(process.cwd(), 'backups');
const prisma = new PrismaClient();

async function run() {
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (!dbUrl.startsWith('file:')) {
    console.log('DATABASE_URL is not SQLite. Use pg_dump in cron for PostgreSQL.');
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
    throw new Error(`Database file not found: ${src}`);
  }

  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `imperial-db-${trigger.toLowerCase()}-${stamp}.db`;
  const dest = path.join(backupDir, fileName);

  fs.copyFileSync(src, dest);
  const stat = fs.statSync(dest);
  const checksum = crypto.createHash('sha256').update(fs.readFileSync(dest)).digest('hex');

  // Keep latest 20 backups
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => ({ name: f, mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const old of files.slice(20)) {
    try { fs.unlinkSync(path.join(backupDir, old.name)); } catch {}
  }

  await prisma.backupRecord.create({
    data: {
      fileName,
      filePath: `backups/${fileName}`,
      sizeBytes: stat.size,
      checksum,
      trigger: ['MANUAL', 'SCHEDULED', 'PRE_DEPLOY'].includes(trigger) ? trigger : 'SCHEDULED',
      status: 'SUCCESS',
      createdBy: 'scripts/backup-db.mjs',
    },
  });

  console.log(`Backup created: backups/${fileName} (${Math.round(stat.size / 1024)} KB, sha256:${checksum.slice(0, 12)})`);
  await prisma.$disconnect();
}

run().catch(async (err) => {
  console.error('Backup failed:', err.message);
  await prisma.$disconnect();
  process.exit(1);
});
