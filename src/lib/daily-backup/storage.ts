import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import prisma from '@/lib/prisma';
import { getSupabaseAdmin, getSupabaseConfigStatus } from '@/lib/supabase/admin';
import { getBackupDir } from '@/lib/system-ops';

const VAULT_BUCKET = 'imperial-vault';

function getEncryptionKey(): Buffer {
  const secret =
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_API_KEY?.trim() ||
    'imperial-express-dev-fallback-secret';
  return crypto.createHash('sha256').update(`ie-daily-report-enc-v1:${secret}`).digest();
}

function getTokenSecret(): string {
  return (
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    'imperial-express-daily-token-secret'
  );
}

export function computeSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function encryptBuffer(plain: Buffer): Buffer {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: [magic "IER1" (4)] [iv (12)] [tag (16)] [ciphertext (...)]
  return Buffer.concat([Buffer.from('IER1', 'ascii'), iv, tag, ct]);
}

export function decryptBuffer(enc: Buffer): Buffer {
  if (enc.length < 32 || enc.subarray(0, 4).toString('ascii') !== 'IER1') {
    throw new Error('Invalid encrypted artifact header');
  }
  const key = getEncryptionKey();
  const iv = enc.subarray(4, 16);
  const tag = enc.subarray(16, 32);
  const ct = enc.subarray(32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

export function createSignedDownloadToken(artifactId: string, expiresInSeconds = 7 * 24 * 3600): string {
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const payload = `${artifactId}.${exp}`;
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  return `${exp}.${sig}`;
}

export function verifySignedDownloadToken(artifactId: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  const sig = parts[1];
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto
    .createHmac('sha256', getTokenSecret())
    .update(`${artifactId}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_').slice(0, 140);
}

export function getLocalReportBaseDir(): string {
  return path.join(getBackupDir(), 'daily-reports');
}

export async function storeEncryptedArtifact(params: {
  runId: string;
  reportDate: string;
  schoolId?: string | null;
  scope: 'SCHOOL' | 'ADMIN_CONSOLIDATED' | 'ADMIN_STUDENT_DB' | 'ADMIN_SCHOOL_PDF_ZIP' | 'ADMIN_SCHOOL_EXCEL_ZIP' | 'DB_BACKUP_ENC';
  format: 'PDF' | 'XLSX' | 'ZIP' | 'ENC_JSON' | 'DB';
  fileName: string;
  mimeType: string;
  plainBuffer: Buffer;
  recordCount?: number;
  retentionDays?: number;
}) {
  const sha256 = computeSha256(params.plainBuffer);
  const encryptedBuf = encryptBuffer(params.plainBuffer);
  const safeName = sanitizeFileName(params.fileName);
  const safeDate = params.reportDate.replace(/[^0-9-]/g, '');
  const storageKey = `daily-reports/${safeDate}/${params.runId}_${safeName}.enc`;
  const expiresAt = params.retentionDays
    ? new Date(Date.now() + Math.max(7, params.retentionDays) * 24 * 3600 * 1000)
    : new Date(Date.now() + 90 * 24 * 3600 * 1000);

  let storageType: 'SUPABASE_VAULT' | 'LOCAL_ENCRYPTED' = 'LOCAL_ENCRYPTED';

  // 1. Always try independent encrypted storage (Private Supabase Storage `imperial-vault`) first
  const sbStatus = getSupabaseConfigStatus();
  if (sbStatus.hasServiceRoleKey && sbStatus.url) {
    try {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const { error } = await supabase.storage
          .from(VAULT_BUCKET)
          .upload(storageKey, encryptedBuf, {
            contentType: 'application/octet-stream',
            upsert: true,
          });
        if (!error) {
          storageType = 'SUPABASE_VAULT';
        }
      }
    } catch {
      // Fall back to local encrypted directory seamlessly
    }
  }

  // 2. Always persist an encrypted local copy when possible (belt-and-suspenders redundancy)
  try {
    const localFull = path.join(getLocalReportBaseDir(), safeDate, `${params.runId}_${safeName}.enc`);
    fs.mkdirSync(path.dirname(localFull), { recursive: true });
    fs.writeFileSync(localFull, encryptedBuf);
    if (storageType !== 'SUPABASE_VAULT') {
      storageType = 'LOCAL_ENCRYPTED';
    }
  } catch (err) {
    if (storageType !== 'SUPABASE_VAULT') {
      throw new Error(`Failed to persist encrypted artifact: ${err instanceof Error ? err.message : 'IO error'}`);
    }
  }

  const artifact = await prisma.dailyReportArtifact.create({
    data: {
      runId: params.runId,
      schoolId: params.schoolId || null,
      scope: params.scope,
      format: params.format,
      fileName: safeName,
      mimeType: params.mimeType,
      sizeBytes: params.plainBuffer.length,
      sha256,
      storageType,
      storageKey,
      encrypted: true,
      recordCount: params.recordCount ?? 0,
      expiresAt,
    },
  });

  return artifact;
}

export async function readDecryptedArtifact(artifactId: string): Promise<{
  artifact: {
    id: string;
    fileName: string;
    mimeType: string;
    sha256: string;
    schoolId: string | null;
    scope: string;
    storageType: string;
    storageKey: string;
  };
  plainBuffer: Buffer;
  checksumValid: boolean;
}> {
  const artifact = await prisma.dailyReportArtifact.findUnique({ where: { id: artifactId } });
  if (!artifact) {
    throw new Error('Report artifact not found.');
  }

  let encBuf: Buffer | null = null;

  // Try Supabase Vault if primary
  if (artifact.storageType === 'SUPABASE_VAULT') {
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase.storage.from(VAULT_BUCKET).download(artifact.storageKey);
      if (!error && data) {
        encBuf = Buffer.from(await data.arrayBuffer());
      }
    }
  }

  // Fallback to local encrypted copy
  if (!encBuf) {
    const localFull = path.join(getBackupDir(), artifact.storageKey);
    if (fs.existsSync(localFull)) {
      encBuf = fs.readFileSync(localFull);
    }
  }

  if (!encBuf) {
    throw new Error('Encrypted artifact file could not be retrieved from storage.');
  }

  const plainBuffer = decryptBuffer(encBuf);
  const actualSha = computeSha256(plainBuffer);
  return {
    artifact,
    plainBuffer,
    checksumValid: actualSha === artifact.sha256,
  };
}
