import crypto from 'crypto';
import prisma from './prisma';
import { firebaseRequest, getFirebaseConfigStatus } from './firebase-rtdb';
import { hydrateDatabaseFromSupabaseVaultIfEmpty } from './supabase-vault';

/**
 * Checks whether a strong user-configured encryption secret is active for the vault.
 */
export function isUsingFallbackVaultKey(): boolean {
  return !(process.env.BACKUP_ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim());
}

/**
 * Derives a 256-bit AES-GCM key from BACKUP_ENCRYPTION_KEY or JWT_SECRET.
 * Ensures private database backups stored under /_private_vault are unreadable ciphertext.
 */
function getVaultKey(): Buffer {
  const secret =
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'imperial-express-dev-fallback-secret-change-in-production';
  return crypto.createHash('sha256').update(`ie-vault-v1:${secret}`).digest();
}

export function encryptVaultPayload(
  data: unknown,
  counts?: Record<string, number>,
  meta?: { trigger?: string; createdBy?: string }
): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(data);
  const sha256 = crypto.createHash('sha256').update(json, 'utf8').digest('hex');
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 3,
    alg: 'AES-256-GCM',
    sha256,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: encrypted.toString('base64'),
    savedAt: new Date().toISOString(),
    trigger: meta?.trigger || 'AUTO_SYNC',
    createdBy: meta?.createdBy || 'system',
    ...(counts ? { counts } : {}),
  });
}

export function decryptVaultPayload<T = any>(
  raw: string | Record<string, any>
): { data: T | null; checksumValid: boolean; expectedSha256: string | null } {
  try {
    const env = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!env?.iv || !env?.tag || !env?.ct) {
      return { data: null, checksumValid: false, expectedSha256: null };
    }
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(env.ct, 'base64')),
      decipher.final(),
    ]);
    const jsonStr = dec.toString('utf8');
    const actualSha = crypto.createHash('sha256').update(jsonStr, 'utf8').digest('hex');
    const expectedSha = env.sha256 ? String(env.sha256) : null;
    const checksumValid = !expectedSha || actualSha === expectedSha;
    return {
      data: JSON.parse(jsonStr) as T,
      checksumValid,
      expectedSha256: expectedSha,
    };
  } catch {
    return { data: null, checksumValid: false, expectedSha256: null };
  }
}

async function collectAllTables() {
  const [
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
    attendanceRecords,
    studentPhotoHistory,
    schoolPhotos,
    schoolDocuments,
    schoolVerificationHistory,
    schoolLogoHistory,
    policyAcceptances,
    supportTicketAttachments,
    supportTicketHistory,
    supportSessions,
    supportKnowledgeArticles,
    supportKnowledgeSuggestions,
    resourceVersions,
    emailCampaigns,
    emailCampaignRecipients,
    dailyBackupConfigs,
    dailyReportRuns,
    dailySchoolReports,
    dailyReportArtifacts,
    managedActivities,
    activityScheduleHistory,
    recycleBinItems,
    industryPartners,
    schoolOnboardingRecords,
    registrationVerificationEvents,
    refundRequests,
    practiceSets,
    practiceQuestions,
    practiceAttempts,
    practiceAnswers,
    studentEditRequests,
    studentIdentityVerificationEvents,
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
    prisma.attendanceRecord.findMany(),
    prisma.studentPhotoHistory.findMany(),
    prisma.schoolPhoto.findMany(),
    prisma.schoolDocument.findMany(),
    prisma.schoolVerificationHistory.findMany(),
    prisma.schoolLogoHistory.findMany(),
    prisma.policyAcceptance.findMany(),
    prisma.supportTicketAttachment.findMany(),
    prisma.supportTicketHistory.findMany(),
    prisma.supportSession.findMany(),
    prisma.supportKnowledgeArticle.findMany(),
    prisma.supportKnowledgeSuggestion.findMany(),
    prisma.resourceVersion.findMany(),
    prisma.emailCampaign.findMany(),
    prisma.emailCampaignRecipient.findMany(),
    prisma.dailyBackupConfig.findMany(),
    prisma.dailyReportRun.findMany(),
    prisma.dailySchoolReport.findMany(),
    prisma.dailyReportArtifact.findMany(),
    prisma.managedActivity.findMany(),
    prisma.activityScheduleHistory.findMany(),
    prisma.recycleBinItem.findMany(),
    prisma.industryPartner.findMany(),
    prisma.schoolOnboardingRecord.findMany(),
    prisma.registrationVerificationEvent.findMany(),
    prisma.refundRequest.findMany(),
    prisma.practiceSet.findMany(),
    prisma.practiceQuestion.findMany(),
    prisma.practiceAttempt.findMany(),
    prisma.practiceAnswer.findMany(),
    prisma.studentEditRequest.findMany(),
    prisma.studentIdentityVerificationEvent.findMany(),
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
    attendanceRecords,
    studentPhotoHistory,
    schoolPhotos,
    schoolDocuments,
    schoolVerificationHistory,
    schoolLogoHistory,
    policyAcceptances,
    supportTicketAttachments,
    supportTicketHistory,
    supportSessions,
    supportKnowledgeArticles,
    supportKnowledgeSuggestions,
    resourceVersions,
    emailCampaigns,
    emailCampaignRecipients,
    dailyBackupConfigs,
    dailyReportRuns,
    dailySchoolReports,
    dailyReportArtifacts,
    managedActivities,
    activityScheduleHistory,
    recycleBinItems,
    industryPartners,
    schoolOnboardingRecords,
    registrationVerificationEvents,
    refundRequests,
    practiceSets,
    practiceQuestions,
    practiceAttempts,
    practiceAnswers,
    studentEditRequests,
    studentIdentityVerificationEvents,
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
    galleryItems: galleryItems.length,
    attendanceRecords: attendanceRecords.length,
  };

  return { tables, counts, userCount: users.length };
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
      sha256: null,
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
      sha256: null,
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
      sha256: null,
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
    sha256: res.data.sha256 || null,
    counts: res.data.counts || null,
    hasCiphertext: Boolean(res.data.iv && res.data.tag && res.data.ct),
    error: null,
  };
}

/**
 * Saves an AES-256-GCM encrypted backup of ALL 37 persistent tables to /_private_vault/db_snapshot.
 * Optionally writes an immutable historical version under /_private_vault/history/<id> too!
 */
export async function backupEncryptedDbToFirebase(
  force = false,
  options?: { saveHistory?: boolean; trigger?: string; createdBy?: string }
) {
  const status = getFirebaseConfigStatus();
  if (!status.databaseUrl || !status.hasCredentials) {
    return { ok: false, skipped: true, reason: 'Firebase auth credentials not set' };
  }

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

  const { tables, counts, userCount } = await collectAllTables();
  const savedAt = new Date().toISOString();
  const payload = { version: 3, savedAt, tables };
  const envelopeObj = JSON.parse(
    encryptVaultPayload(payload, counts, {
      trigger: options?.trigger || (force ? 'MANUAL' : 'AUTO_SYNC'),
      createdBy: options?.createdBy || 'system',
    })
  );

  // Never overwrite the latest verified cloud snapshot with an empty DB!
  const writeLatest = userCount > 0 || force;
  let res: { ok: boolean; status: number; error?: string } = { ok: true, status: 200 };
  if (writeLatest) {
    res = await firebaseRequest('PUT', '_private_vault/db_snapshot', envelopeObj);
  }

  let historyId: string | null = null;
  if (res.ok && options?.saveHistory) {
    historyId = `snap_${savedAt.replace(/[-:.TZ]/g, '').slice(0, 14)}_${crypto.randomBytes(3).toString('hex')}`;
    await firebaseRequest('PUT', `_private_vault/history/${historyId}`, envelopeObj);
    // Keep last 20 historical versions (never deletes the newest verified backup)
    try {
      const listRes = await firebaseRequest<Record<string, boolean>>('GET', '_private_vault/history', undefined, 'shallow=true');
      if (listRes.ok && listRes.data && typeof listRes.data === 'object') {
        const keys = Object.keys(listRes.data).sort().reverse();
        for (const oldKey of keys.slice(20)) {
          await firebaseRequest('DELETE', `_private_vault/history/${oldKey}`);
        }
      }
    } catch {
      // Non-blocking rotation
    }
  }

  return {
    ok: res.ok,
    status: res.status,
    savedAt,
    sha256: envelopeObj.sha256,
    historyId,
    usingFallbackKey,
    userCount,
    counts,
    error: res.ok ? null : res.error || 'Vault upload failed',
  };
}

/**
 * Lists metadata of all immutable historical backups stored in /_private_vault/history.
 */
export async function listCloudVaultBackups() {
  const status = getFirebaseConfigStatus();
  if (!status.databaseUrl || !status.hasCredentials) {
    return { configured: false, backups: [] as any[], error: null };
  }
  const keysRes = await firebaseRequest<Record<string, boolean>>('GET', '_private_vault/history', undefined, 'shallow=true');
  if (!keysRes.ok) {
    return { configured: true, backups: [] as any[], error: keysRes.error || 'Unable to list cloud backups' };
  }
  if (!keysRes.data || typeof keysRes.data !== 'object') {
    return { configured: true, backups: [] as any[], error: null };
  }
  const keys = Object.keys(keysRes.data).sort().reverse().slice(0, 20);
  const items = await Promise.all(
    keys.map(async (id) => {
      const r = await firebaseRequest<any>('GET', `_private_vault/history/${id}`);
      if (!r.ok || !r.data) return null;
      return {
        id,
        savedAt: r.data.savedAt || null,
        version: r.data.v || null,
        sha256: r.data.sha256 || null,
        trigger: r.data.trigger || 'MANUAL',
        createdBy: r.data.createdBy || 'system',
        counts: r.data.counts || null,
        hasCiphertext: Boolean(r.data.iv && r.data.tag && r.data.ct),
      };
    })
  );
  return { configured: true, backups: items.filter(Boolean), error: null };
}

const gVaultRestore = globalThis as unknown as {
  __ieVaultRestoreDone?: boolean;
  __ieVaultRestorePromise?: Promise<boolean> | null;
};

async function restoreTableRows(model: any, rows: any[] | undefined, uniqueField: string): Promise<number> {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  let count = 0;
  for (const row of rows) {
    try {
      const keyVal = row?.[uniqueField];
      if (keyVal === undefined || keyVal === null) continue;
      await model.upsert({
        where: { [uniqueField]: keyVal },
        update: {},
        create: row,
      });
      count += 1;
    } catch {
      // Skip individual incompatible/duplicate row without aborting restore
    }
  }
  return count;
}

async function applyTablesRestore(t: Record<string, any[]>) {
  const usersN = await restoreTableRows(prisma.user, t.users, 'id');
  await restoreTableRows(prisma.academicSession, t.academicSessions, 'id');
  await restoreTableRows(prisma.classLevel, t.classLevels, 'id');
  await restoreTableRows(prisma.subject, t.subjects, 'id');
  await restoreTableRows(prisma.examCentre, t.examCentres, 'id');
  const examsN = await restoreTableRows(prisma.examination, t.examinations, 'id');
  await restoreTableRows(prisma.coupon, t.coupons, 'id');
  await restoreTableRows(prisma.certificateTemplate, t.certificateTemplates, 'id');
  await restoreTableRows(prisma.announcement, t.announcements, 'id');
  await restoreTableRows(prisma.galleryItem, t.galleryItems, 'id');
  await restoreTableRows(prisma.cmsPage, t.cmsPages, 'id');
  await restoreTableRows(prisma.faq, t.faqs, 'id');
  await restoreTableRows(prisma.contactEnquiry, t.contactEnquiries, 'id');
  await restoreTableRows(prisma.notificationTemplate, t.notificationTemplates, 'id');
  await restoreTableRows(prisma.systemSetting, t.systemSettings, 'key');
  await restoreTableRows(prisma.adSenseConfig, t.adSenseConfigs, 'id');
  await restoreTableRows(prisma.adSenseUnit, t.adSenseUnits, 'id');
  await restoreTableRows(prisma.adSenseReportSnapshot, t.adSenseReportSnapshots, 'id');
  await restoreTableRows(prisma.authSettings, t.authSettings, 'id');
  await restoreTableRows(prisma.maintenanceConfig, t.maintenanceConfigs, 'id');
  await restoreTableRows(prisma.maintenanceHistory, t.maintenanceHistory, 'id');

  const schoolsN = await restoreTableRows(prisma.school, t.schools, 'id');
  await restoreTableRows(prisma.schoolTeacher, t.schoolTeachers, 'id');
  const studentsN = await restoreTableRows(prisma.studentProfile, t.studentProfiles, 'id');
  await restoreTableRows(prisma.question, t.questions, 'id');
  await restoreTableRows(prisma.supportTicket, t.supportTickets, 'id');

  await restoreTableRows(prisma.examQuestion, t.examQuestions, 'id');
  const regsN = await restoreTableRows(prisma.registration, t.registrations, 'id');
  await restoreTableRows(prisma.supportTicketReply, t.supportTicketReplies, 'id');

  const paymentsN = await restoreTableRows(prisma.payment, t.payments, 'id');
  await restoreTableRows(prisma.admitCard, t.admitCards, 'id');
  const resultsN = await restoreTableRows(prisma.result, t.results, 'id');
  await restoreTableRows(prisma.examAttempt, t.examAttempts, 'id');

  await restoreTableRows(prisma.resultAuditLog, t.resultAuditLogs, 'id');
  const certsN = await restoreTableRows(prisma.certificate, t.certificates, 'id');
  await restoreTableRows(prisma.award, t.awards, 'id');
  await restoreTableRows(prisma.resource, t.resources, 'id');
  await restoreTableRows(prisma.attendanceRecord, t.attendanceRecords, 'id');
  await restoreTableRows(prisma.studentPhotoHistory, t.studentPhotoHistory, 'id');
  await restoreTableRows(prisma.schoolPhoto, t.schoolPhotos, 'id');
  await restoreTableRows(prisma.schoolDocument, t.schoolDocuments, 'id');
  await restoreTableRows(prisma.schoolVerificationHistory, t.schoolVerificationHistory, 'id');
  await restoreTableRows(prisma.schoolLogoHistory, t.schoolLogoHistory, 'id');
  await restoreTableRows(prisma.policyAcceptance, t.policyAcceptances, 'id');
  await restoreTableRows(prisma.supportTicketAttachment, t.supportTicketAttachments, 'id');
  await restoreTableRows(prisma.supportTicketHistory, t.supportTicketHistory, 'id');
  await restoreTableRows(prisma.supportSession, t.supportSessions, 'id');
  await restoreTableRows(prisma.supportKnowledgeArticle, t.supportKnowledgeArticles, 'id');
  await restoreTableRows(prisma.supportKnowledgeSuggestion, t.supportKnowledgeSuggestions, 'id');
  await restoreTableRows(prisma.resourceVersion, t.resourceVersions, 'id');
  await restoreTableRows(prisma.emailCampaign, t.emailCampaigns, 'id');
  await restoreTableRows(prisma.emailCampaignRecipient, t.emailCampaignRecipients, 'id');
  await restoreTableRows(prisma.dailyBackupConfig, t.dailyBackupConfigs, 'id');
  await restoreTableRows(prisma.dailyReportRun, t.dailyReportRuns, 'id');
  await restoreTableRows(prisma.dailySchoolReport, t.dailySchoolReports, 'id');
  await restoreTableRows(prisma.dailyReportArtifact, t.dailyReportArtifacts, 'id');
  await restoreTableRows(prisma.managedActivity, t.managedActivities, 'id');
  await restoreTableRows(prisma.activityScheduleHistory, t.activityScheduleHistory, 'id');
  await restoreTableRows(prisma.recycleBinItem, t.recycleBinItems, 'id');
  await restoreTableRows(prisma.industryPartner, t.industryPartners, 'id');
  await restoreTableRows(prisma.schoolOnboardingRecord, t.schoolOnboardingRecords, 'id');
  await restoreTableRows(prisma.registrationVerificationEvent, t.registrationVerificationEvents, 'id');
  await restoreTableRows(prisma.refundRequest, t.refundRequests, 'id');
  await restoreTableRows(prisma.practiceSet, t.practiceSets, 'id');
  await restoreTableRows(prisma.practiceQuestion, t.practiceQuestions, 'id');
  await restoreTableRows(prisma.practiceAttempt, t.practiceAttempts, 'id');
  await restoreTableRows(prisma.practiceAnswer, t.practiceAnswers, 'id');
  await restoreTableRows(prisma.studentEditRequest, t.studentEditRequests, 'id');
  await restoreTableRows(prisma.studentIdentityVerificationEvent, t.studentIdentityVerificationEvents, 'id');

  return { usersN, schoolsN, studentsN, examsN, regsN, paymentsN, resultsN, certsN };
}

/**
 * Explicitly restores a selected historical cloud backup (or 'latest') NON-DESTRUCTIVELY
 * (upsert update: {}). Always takes a PRE-RESTORE safety backup first!
 */
export async function restoreCloudVaultBackup(backupId: string, actor: string) {
  if (backupId !== 'latest' && !/^[a-zA-Z0-9_-]+$/.test(backupId)) {
    return { ok: false, error: 'Invalid backup identifier.' };
  }

  // 1. Pre-restore safety snapshot so restoration is always reversible
  await backupEncryptedDbToFirebase(true, {
    saveHistory: true,
    trigger: 'PRE_RESTORE',
    createdBy: actor,
  }).catch(() => {});

  // 2. Fetch selected encrypted snapshot
  const nodePath = backupId === 'latest' ? '_private_vault/db_snapshot' : `_private_vault/history/${backupId}`;
  const res = await firebaseRequest<any>('GET', nodePath);
  if (!res.ok || !res.data?.iv || !res.data?.tag || !res.data?.ct) {
    return { ok: false, error: res.error || 'Selected cloud backup was not found or unreadable.' };
  }

  // 3. Decrypt & verify SHA-256 integrity checksum
  const decrypted = decryptVaultPayload<{ version: number; savedAt: string; tables: Record<string, any[]> }>(res.data);
  if (!decrypted.data?.tables) {
    return { ok: false, error: 'Failed to decrypt backup (check JWT_SECRET / BACKUP_ENCRYPTION_KEY matches).' };
  }
  if (!decrypted.checksumValid) {
    return { ok: false, error: 'Backup integrity verification FAILED (SHA-256 mismatch). Restore aborted!' };
  }

  // 4. Non-destructive upsert restore in FK order
  const restored = await applyTablesRestore(decrypted.data.tables);
  return {
    ok: true,
    backupId,
    savedAt: decrypted.data.savedAt,
    checksumVerified: true,
    restored,
  };
}

/**
 * Self-healing runtime guard:
 * Even if Hostinger runs `next start` directly or wipes SQLite on redeploy, the VERY FIRST
 * request seeing an empty User table restores ALL 37 tables from /_private_vault/db_snapshot.
 * Non-destructive (update: {}) — NEVER overwrites existing records!
 */
export async function ensureDatabaseHydratedFromVault(): Promise<boolean> {
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (!dbUrl.startsWith('file:')) return false;

  if (gVaultRestore.__ieVaultRestoreDone) return false;

  if (gVaultRestore.__ieVaultRestorePromise) {
    return gVaultRestore.__ieVaultRestorePromise;
  }

  const status = getFirebaseConfigStatus();

  gVaultRestore.__ieVaultRestorePromise = (async () => {
    try {
      const userCount = await prisma.user.count();
      if (userCount > 0) {
        gVaultRestore.__ieVaultRestoreDone = true;
        return false; // Already populated — never overwrite!
      }

      // 1. Try Firebase encrypted vault if configured
      if (status.databaseUrl && status.hasCredentials) {
        const res = await firebaseRequest<any>('GET', '_private_vault/db_snapshot');
        if (res.ok && res.data?.iv && res.data?.tag && res.data?.ct) {
          const decrypted = decryptVaultPayload<{ version: number; savedAt: string; tables: Record<string, any[]> }>(res.data);
          const t = decrypted.data?.tables;
          if (decrypted.checksumValid && t && Array.isArray(t.users) && t.users.length > 0) {
            const restored = await applyTablesRestore(t);
            gVaultRestore.__ieVaultRestoreDone = true;
            console.log(`[firebase-vault] Auto-hydrated ${restored.usersN} users & all 43 tables on runtime boot!`);
            return restored.usersN > 0;
          }
        }
      }

      // 2. Try private Supabase Storage encrypted vault (`imperial-vault`) if configured
      const sbRestored = await hydrateDatabaseFromSupabaseVaultIfEmpty();
      if (sbRestored) {
        gVaultRestore.__ieVaultRestoreDone = true;
        return true;
      }

      return false;
    } catch (err) {
      console.warn('[firebase-vault] Runtime hydration skipped:', err instanceof Error ? err.message : err);
      return false;
    } finally {
      gVaultRestore.__ieVaultRestorePromise = null;
    }
  })();

  return gVaultRestore.__ieVaultRestorePromise;
}
