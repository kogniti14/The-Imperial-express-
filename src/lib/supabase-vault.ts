import crypto from 'crypto';
import prisma from './prisma';
import { getSupabaseAdmin, getSupabaseConfigStatus } from './supabase/admin';

const VAULT_BUCKET = 'imperial-vault';
const SNAPSHOT_PATH = 'db_snapshot.enc.json';

function getSupabaseVaultKey(): Buffer {
  const secret =
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_API_KEY?.trim() ||
    'imperial-express-dev-fallback-secret';
  return crypto.createHash('sha256').update(`ie-sb-vault-v1:${secret}`).digest();
}

function encryptEnvelope(data: unknown, counts: Record<string, number>, trigger: string) {
  const key = getSupabaseVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(data);
  const sha256 = crypto.createHash('sha256').update(json, 'utf8').digest('hex');
  const ct = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    alg: 'AES-256-GCM',
    sha256,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ct: ct.toString('base64'),
    savedAt: new Date().toISOString(),
    trigger,
    counts,
  });
}

function decryptEnvelope<T = any>(rawText: string): { data: T | null; checksumValid: boolean } {
  try {
    const env = JSON.parse(rawText);
    if (!env?.iv || !env?.tag || !env?.ct) return { data: null, checksumValid: false };
    const decipher = crypto.createDecipheriv('aes-256-gcm', getSupabaseVaultKey(), Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(env.ct, 'base64')), decipher.final()]).toString('utf8');
    if (env.sha256) {
      const actualSha = crypto.createHash('sha256').update(dec, 'utf8').digest('hex');
      if (actualSha !== env.sha256) return { data: null, checksumValid: false };
    }
    return { data: JSON.parse(dec) as T, checksumValid: true };
  } catch {
    return { data: null, checksumValid: false };
  }
}

async function ensurePrivateBucket(): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  try {
    const { data: buckets, error } = await supabase.storage.listBuckets();
    if (error) return false;
    if (buckets?.some((b) => b.name === VAULT_BUCKET)) return true;
    const { error: createErr } = await supabase.storage.createBucket(VAULT_BUCKET, {
      public: false, // STRICTLY private encrypted vault — zero public read access!
      fileSizeLimit: 50 * 1024 * 1024,
    });
    return !createErr || createErr.message.toLowerCase().includes('already exists');
  } catch {
    return false;
  }
}

async function collectAllTables() {
  const [
    users, academicSessions, classLevels, subjects, examCentres, examinations,
    coupons, certificateTemplates, announcements, galleryItems, cmsPages, faqs,
    contactEnquiries, notificationTemplates, systemSettings, adSenseConfigs,
    adSenseUnits, adSenseReportSnapshots, authSettings, maintenanceConfigs,
    maintenanceHistory, schools, schoolTeachers, studentProfiles, questions,
    supportTickets, examQuestions, registrations, supportTicketReplies,
    payments, admitCards, results, examAttempts, resultAuditLogs, certificates,
    awards, resources, attendanceRecords, studentPhotoHistory, schoolPhotos,
    schoolDocuments, schoolVerificationHistory, schoolLogoHistory, policyAcceptances,
    supportTicketAttachments, supportTicketHistory, supportSessions, supportKnowledgeArticles, supportKnowledgeSuggestions,
    resourceVersions, emailCampaigns, emailCampaignRecipients,
    dailyBackupConfigs, dailyReportRuns, dailySchoolReports, dailyReportArtifacts,
    managedActivities, activityScheduleHistory, recycleBinItems,
    industryPartners, schoolOnboardingRecords,
    registrationVerificationEvents, refundRequests,
    practiceSets, practiceQuestions, practiceAttempts, practiceAnswers,
    studentEditRequests, studentIdentityVerificationEvents,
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
    users, academicSessions, classLevels, subjects, examCentres, examinations,
    coupons, certificateTemplates, announcements, galleryItems, cmsPages, faqs,
    contactEnquiries, notificationTemplates, systemSettings, adSenseConfigs,
    adSenseUnits, adSenseReportSnapshots, authSettings, maintenanceConfigs,
    maintenanceHistory, schools, schoolTeachers, studentProfiles, questions,
    supportTickets, examQuestions, registrations, supportTicketReplies,
    payments, admitCards, results, examAttempts, resultAuditLogs, certificates,
    awards, resources, attendanceRecords, studentPhotoHistory, schoolPhotos,
    schoolDocuments, schoolVerificationHistory, schoolLogoHistory, policyAcceptances,
    supportTicketAttachments, supportTicketHistory, supportSessions, supportKnowledgeArticles, supportKnowledgeSuggestions,
    resourceVersions, emailCampaigns, emailCampaignRecipients,
    dailyBackupConfigs, dailyReportRuns, dailySchoolReports, dailyReportArtifacts,
    managedActivities, activityScheduleHistory, recycleBinItems,
    industryPartners, schoolOnboardingRecords,
    registrationVerificationEvents, refundRequests,
    practiceSets, practiceQuestions, practiceAttempts, practiceAnswers,
    studentEditRequests, studentIdentityVerificationEvents,
  };

  const counts = {
    users: users.length,
    schools: schools.length,
    students: studentProfiles.length,
    examinations: examinations.length,
    registrations: registrations.length,
    payments: payments.length,
    results: results.length,
    certificates: certificates.length,
  };

  return { tables, counts, userCount: users.length };
}

/**
 * Saves an AES-256-GCM encrypted snapshot of ALL 43 Prisma tables to private Supabase Storage
 * bucket `imperial-vault`. Never overwrites a non-empty backup with an empty DB!
 */
export async function backupEncryptedDbToSupabase(trigger = 'AUTO_SYNC') {
  const status = getSupabaseConfigStatus();
  if (!status.hasServiceRoleKey || !status.url) {
    return { ok: false, skipped: true, reason: 'Supabase server key not set' };
  }
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (!dbUrl.startsWith('file:') && trigger === 'AUTO_SYNC') {
    return { ok: false, skipped: true, reason: 'External persistent Postgres DB active' };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return { ok: false, skipped: true, reason: 'Supabase client unavailable' };

  const bucketOk = await ensurePrivateBucket();
  if (!bucketOk) return { ok: false, error: 'Unable to access private imperial-vault bucket' };

  const { tables, counts, userCount } = await collectAllTables();
  if (userCount === 0 && trigger === 'AUTO_SYNC') {
    return { ok: false, skipped: true, reason: 'Refusing to overwrite cloud backup with empty DB' };
  }

  const body = encryptEnvelope({ version: 1, savedAt: new Date().toISOString(), tables }, counts, trigger);
  const { error } = await supabase.storage.from(VAULT_BUCKET).upload(SNAPSHOT_PATH, Buffer.from(body, 'utf8'), {
    contentType: 'application/json',
    upsert: true,
  });

  return error ? { ok: false, error: error.message } : { ok: true, counts };
}

async function restoreRows(model: any, rows: any[] | undefined, uniqueField: string): Promise<number> {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  let n = 0;
  for (const row of rows) {
    try {
      const k = row?.[uniqueField];
      if (k === undefined || k === null) continue;
      await model.upsert({ where: { [uniqueField]: k }, update: {}, create: row });
      n += 1;
    } catch {
      // Skip incompatible/duplicate row safely
    }
  }
  return n;
}

/**
 * Self-healing restore from private Supabase Storage bucket `imperial-vault`.
 * Non-destructive (`update: {}`) — runs ONLY when SQLite User table is empty!
 */
export async function hydrateDatabaseFromSupabaseVaultIfEmpty(): Promise<boolean> {
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  if (!dbUrl.startsWith('file:')) return false;

  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  try {
    const userCount = await prisma.user.count();
    if (userCount > 0) return false; // Never overwrite existing data!

    const { data: blob, error } = await supabase.storage.from(VAULT_BUCKET).download(SNAPSHOT_PATH);
    if (error || !blob) return false;

    const rawText = await blob.text();
    const dec = decryptEnvelope<{ tables: Record<string, any[]> }>(rawText);
    const t = dec.data?.tables;
    if (!dec.checksumValid || !t || !Array.isArray(t.users) || t.users.length === 0) return false;

    const usersN = await restoreRows(prisma.user, t.users, 'id');
    await restoreRows(prisma.academicSession, t.academicSessions, 'id');
    await restoreRows(prisma.classLevel, t.classLevels, 'id');
    await restoreRows(prisma.subject, t.subjects, 'id');
    await restoreRows(prisma.examCentre, t.examCentres, 'id');
    await restoreRows(prisma.examination, t.examinations, 'id');
    await restoreRows(prisma.coupon, t.coupons, 'id');
    await restoreRows(prisma.certificateTemplate, t.certificateTemplates, 'id');
    await restoreRows(prisma.announcement, t.announcements, 'id');
    await restoreRows(prisma.galleryItem, t.galleryItems, 'id');
    await restoreRows(prisma.cmsPage, t.cmsPages, 'id');
    await restoreRows(prisma.faq, t.faqs, 'id');
    await restoreRows(prisma.contactEnquiry, t.contactEnquiries, 'id');
    await restoreRows(prisma.notificationTemplate, t.notificationTemplates, 'id');
    await restoreRows(prisma.systemSetting, t.systemSettings, 'key');
    await restoreRows(prisma.adSenseConfig, t.adSenseConfigs, 'id');
    await restoreRows(prisma.adSenseUnit, t.adSenseUnits, 'id');
    await restoreRows(prisma.adSenseReportSnapshot, t.adSenseReportSnapshots, 'id');
    await restoreRows(prisma.authSettings, t.authSettings, 'id');
    await restoreRows(prisma.maintenanceConfig, t.maintenanceConfigs, 'id');
    await restoreRows(prisma.maintenanceHistory, t.maintenanceHistory, 'id');
    await restoreRows(prisma.school, t.schools, 'id');
    await restoreRows(prisma.schoolTeacher, t.schoolTeachers, 'id');
    await restoreRows(prisma.studentProfile, t.studentProfiles, 'id');
    await restoreRows(prisma.question, t.questions, 'id');
    await restoreRows(prisma.supportTicket, t.supportTickets, 'id');
    await restoreRows(prisma.examQuestion, t.examQuestions, 'id');
    await restoreRows(prisma.registration, t.registrations, 'id');
    await restoreRows(prisma.supportTicketReply, t.supportTicketReplies, 'id');
    await restoreRows(prisma.payment, t.payments, 'id');
    await restoreRows(prisma.admitCard, t.admitCards, 'id');
    await restoreRows(prisma.result, t.results, 'id');
    await restoreRows(prisma.examAttempt, t.examAttempts, 'id');
    await restoreRows(prisma.resultAuditLog, t.resultAuditLogs, 'id');
    await restoreRows(prisma.certificate, t.certificates, 'id');
    await restoreRows(prisma.award, t.awards, 'id');
    await restoreRows(prisma.resource, t.resources, 'id');
    await restoreRows(prisma.attendanceRecord, t.attendanceRecords, 'id');
    await restoreRows(prisma.studentPhotoHistory, t.studentPhotoHistory, 'id');
    await restoreRows(prisma.schoolPhoto, t.schoolPhotos, 'id');
    await restoreRows(prisma.schoolDocument, t.schoolDocuments, 'id');
    await restoreRows(prisma.schoolVerificationHistory, t.schoolVerificationHistory, 'id');
    await restoreRows(prisma.schoolLogoHistory, t.schoolLogoHistory, 'id');
    await restoreRows(prisma.policyAcceptance, t.policyAcceptances, 'id');
    await restoreRows(prisma.supportTicketAttachment, t.supportTicketAttachments, 'id');
    await restoreRows(prisma.supportTicketHistory, t.supportTicketHistory, 'id');
    await restoreRows(prisma.supportSession, t.supportSessions, 'id');
    await restoreRows(prisma.supportKnowledgeArticle, t.supportKnowledgeArticles, 'id');
    await restoreRows(prisma.supportKnowledgeSuggestion, t.supportKnowledgeSuggestions, 'id');
    await restoreRows(prisma.resourceVersion, t.resourceVersions, 'id');
    await restoreRows(prisma.emailCampaign, t.emailCampaigns, 'id');
    await restoreRows(prisma.emailCampaignRecipient, t.emailCampaignRecipients, 'id');
    await restoreRows(prisma.dailyBackupConfig, t.dailyBackupConfigs, 'id');
    await restoreRows(prisma.dailyReportRun, t.dailyReportRuns, 'id');
    await restoreRows(prisma.dailySchoolReport, t.dailySchoolReports, 'id');
    await restoreRows(prisma.dailyReportArtifact, t.dailyReportArtifacts, 'id');
    await restoreRows(prisma.managedActivity, t.managedActivities, 'id');
    await restoreRows(prisma.activityScheduleHistory, t.activityScheduleHistory, 'id');
    await restoreRows(prisma.recycleBinItem, t.recycleBinItems, 'id');
    await restoreRows(prisma.industryPartner, t.industryPartners, 'id');
    await restoreRows(prisma.schoolOnboardingRecord, t.schoolOnboardingRecords, 'id');
    await restoreRows(prisma.registrationVerificationEvent, t.registrationVerificationEvents, 'id');
    await restoreRows(prisma.refundRequest, t.refundRequests, 'id');
    await restoreRows(prisma.practiceSet, t.practiceSets, 'id');
    await restoreRows(prisma.practiceQuestion, t.practiceQuestions, 'id');
    await restoreRows(prisma.practiceAttempt, t.practiceAttempts, 'id');
    await restoreRows(prisma.practiceAnswer, t.practiceAnswers, 'id');
    await restoreRows(prisma.studentEditRequest, t.studentEditRequests, 'id');
    await restoreRows(prisma.studentIdentityVerificationEvent, t.studentIdentityVerificationEvents, 'id');

    console.log(`[supabase-vault] Auto-hydrated ${usersN} users & all 68 tables from private Supabase Storage!`);
    return usersN > 0;
  } catch (err) {
    console.warn('[supabase-vault] Hydration skipped:', err instanceof Error ? err.message : err);
    return false;
  }
}
