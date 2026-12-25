import crypto from 'crypto';
import prisma from './prisma';
import { firebaseRequest, getFirebaseConfigStatus } from './firebase-rtdb';

/**
 * Checks whether a strong user-configured encryption secret is active for the vault.
 * Warns if falling back to the built-in default so Super Admin sets a stable JWT_SECRET
 * or BACKUP_ENCRYPTION_KEY across Hostinger redeploys.
 */
export function isUsingFallbackVaultKey(): boolean {
  return !(process.env.BACKUP_ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim());
}

/**
 * Derives a 256-bit AES-GCM key from BACKUP_ENCRYPTION_KEY or JWT_SECRET.
 * Ensures private database backups stored under /_private_vault are unreadable ciphertext
 * even if someone accidentally misconfigured Firebase Realtime Database rules.
 */
function getVaultKey(): Buffer {
  const secret =
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'imperial-express-dev-fallback-secret-change-in-production';
  return crypto.createHash('sha256').update(`ie-vault-v1:${secret}`).digest();
}

export function encryptVaultPayload(data: unknown, counts?: Record<string, number>): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(data);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 2,
    alg: 'AES-256-GCM',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: encrypted.toString('base64'),
    savedAt: new Date().toISOString(),
    ...(counts ? { counts } : {}),
  });
}

export function decryptVaultPayload<T = any>(raw: string): T | null {
  try {
    const env = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!env?.iv || !env?.tag || !env?.ct) return null;
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(env.ct, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(dec.toString('utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * Inspects metadata of /_private_vault/db_snapshot without exposing encrypted ciphertext.
 */
export async function getFirebaseVaultStatus() {
  const status = getFirebaseConfigStatus();
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  const usingFallbackKey = isUsingFallbackVaultKey();
  if (!status.databaseUrl || !status.hasCredentials) {
    return {
      configured: false,
      activeForDb: dbUrl.startsWith('file:'),
      usingFallbackKey,
      savedAt: null,
      version: null,
      counts: null,
      error: 'Firebase credentials not configured.',
    };
  }
  const res = await firebaseRequest<any>('GET', '_private_vault/db_snapshot');
  if (!res.ok) {
    return {
      configured: true,
      activeForDb: dbUrl.startsWith('file:'),
      usingFallbackKey,
      savedAt: null,
      version: null,
      counts: null,
      error: res.error || 'Unable to inspect vault.',
    };
  }
  if (!res.data) {
    return {
      configured: true,
      activeForDb: dbUrl.startsWith('file:'),
      usingFallbackKey,
      savedAt: null,
      version: null,
      counts: null,
      error: null,
    };
  }
  return {
    configured: true,
    activeForDb: dbUrl.startsWith('file:'),
    usingFallbackKey,
    savedAt: res.data.savedAt || null,
    version: res.data.v || null,
    counts: res.data.counts || null,
    hasCiphertext: Boolean(res.data.iv && res.data.tag && res.data.ct),
    error: null,
  };
}

/**
 * Saves an AES-256-GCM encrypted backup of ALL 37 persistent business/config tables
 * to /_private_vault/db_snapshot in exact foreign-key restore order.
 * Strictly requires Firebase Service Account / Secret auth. Never stores plaintext PII/hashes!
 */
export async function backupEncryptedDbToFirebase(force = false) {
  const status = getFirebaseConfigStatus();
  if (!status.databaseUrl || !status.hasCredentials) {
    return { ok: false, skipped: true, reason: 'Firebase auth credentials not set' };
  }

  // Only automatic for SQLite ephemeral containers; allow manual trigger if force=true
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (!force && !dbUrl.startsWith('file:')) {
    return { ok: false, skipped: true, reason: 'External persistent database active' };
  }

  const usingFallbackKey = isUsingFallbackVaultKey();
  if (usingFallbackKey && process.env.NODE_ENV === 'production') {
    console.warn(
      '[firebase-vault] WARNING: Set a stable JWT_SECRET or BACKUP_ENCRYPTION_KEY in Hostinger Environment Variables to protect encrypted vault backups.'
    );
  }

  const [
    // Level 0 — no foreign keys
    users,
    academicSessions,
    classLevels,
    subjects,
    examCentres,
    examinations,
    coupons,
    certificateTemplates,
    announcements,
    galleryItems,
    cmsPages,
    faqs,
    contactEnquiries,
    notificationTemplates,
    systemSettings,
    adSenseConfigs,
    adSenseUnits,
    adSenseReportSnapshots,
    authSettings,
    maintenanceConfigs,
    maintenanceHistory,
    // Level 1
    schools,
    schoolTeachers,
    studentProfiles,
    questions,
    supportTickets,
    // Level 2
    examQuestions,
    registrations,
    supportTicketReplies,
    // Level 3
    payments,
    admitCards,
    results,
    examAttempts,
    // Level 4
    resultAuditLogs,
    certificates,
    awards,
    resources,
  ] = await Promise.all([
    prisma.user.findMany(),
    prisma.academicSession.findMany(),
    prisma.classLevel.findMany(),
    prisma.subject.findMany(),
    prisma.examCentre.findMany(),
    prisma.examination.findMany(),
    prisma.coupon.findMany(),
    prisma.certificateTemplate.findMany(),
    prisma.announcement.findMany(),
    prisma.galleryItem.findMany(),
    prisma.cmsPage.findMany(),
    prisma.faq.findMany(),
    prisma.contactEnquiry.findMany(),
    prisma.notificationTemplate.findMany(),
    prisma.systemSetting.findMany(),
    prisma.adSenseConfig.findMany(),
    prisma.adSenseUnit.findMany(),
    prisma.adSenseReportSnapshot.findMany(),
    prisma.authSettings.findMany(),
    prisma.maintenanceConfig.findMany(),
    prisma.maintenanceHistory.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
    prisma.school.findMany(),
    prisma.schoolTeacher.findMany(),
    prisma.studentProfile.findMany(),
    prisma.question.findMany(),
    prisma.supportTicket.findMany(),
    prisma.examQuestion.findMany(),
    prisma.registration.findMany(),
    prisma.supportTicketReply.findMany(),
    prisma.payment.findMany(),
    prisma.admitCard.findMany(),
    prisma.result.findMany(),
    prisma.examAttempt.findMany(),
    prisma.resultAuditLog.findMany(),
    prisma.certificate.findMany(),
    prisma.award.findMany(),
    prisma.resource.findMany(),
  ]);

  const tables = {
    users,
    academicSessions,
    classLevels,
    subjects,
    examCentres,
    examinations,
    coupons,
    certificateTemplates,
    announcements,
    galleryItems,
    cmsPages,
    faqs,
    contactEnquiries,
    notificationTemplates,
    systemSettings,
    adSenseConfigs,
    adSenseUnits,
    adSenseReportSnapshots,
    authSettings,
    maintenanceConfigs,
    maintenanceHistory,
    schools,
    schoolTeachers,
    studentProfiles,
    questions,
    supportTickets,
    examQuestions,
    registrations,
    supportTicketReplies,
    payments,
    admitCards,
    results,
    examAttempts,
    resultAuditLogs,
    certificates,
    awards,
    resources,
  };

  const counts: Record<string, number> = {
    users: users.length,
    schools: schools.length,
    schoolTeachers: schoolTeachers.length,
    studentProfiles: studentProfiles.length,
    examinations: examinations.length,
    registrations: registrations.length,
    payments: payments.length,
    admitCards: admitCards.length,
    results: results.length,
    certificates: certificates.length,
    awards: awards.length,
    resources: resources.length,
    announcements: announcements.length,
    faqs: faqs.length,
    cmsPages: cmsPages.length,
    systemSettings: systemSettings.length,
    maintenanceConfigs: maintenanceConfigs.length,
    supportTickets: supportTickets.length,
    questions: questions.length,
  };

  const payload = {
    version: 2,
    savedAt: new Date().toISOString(),
    tables,
  };

  const envelope = encryptVaultPayload(payload, counts);
  const res = await firebaseRequest('PUT', '_private_vault/db_snapshot', JSON.parse(envelope));
  return {
    ok: res.ok,
    status: res.status,
    savedAt: payload.savedAt,
    usingFallbackKey,
    userCount: users.length,
    counts,
    error: res.ok ? null : res.error || 'Vault upload failed',
  };
}
