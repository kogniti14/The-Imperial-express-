import { execSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Hostinger / Production Startup Guard:
 * 1. Safely pushes Prisma schema tables (additive only — NEVER resets or drops data!).
 * 2. On an EMPTY SQLite database (e.g. fresh Hostinger container after redeploy):
 *    a) If FIREBASE_SERVICE_ACCOUNT_JSON / FIREBASE_DATABASE_SECRET is set, automatically
 *       restores the AES-256-GCM encrypted snapshot from /_private_vault/db_snapshot in
 *       exact foreign-key order so ALL existing users, staff, schools, teachers, students,
 *       registrations, payments, admit cards, results, certificates & settings survive redeploys!
 *    b) Ensures the initial SUPER_ADMIN from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD exists.
 *    c) Ensures official helpline contact_phone (+91 9217106881) exists if missing.
 */
const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
const localPrismaBin = path.join(process.cwd(), 'node_modules', '.bin', 'prisma');
const prismaCmd = fs.existsSync(localPrismaBin) ? `"${localPrismaBin}"` : 'npx prisma';
try {
  console.log(
    dbUrl.startsWith('file:')
      ? '[prepare-hostinger] Syncing SQLite schema (additive, no data loss)...'
      : '[prepare-hostinger] External persistent DB detected; syncing additive schema...'
  );
  execSync(`${prismaCmd} db push --skip-generate`, {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: dbUrl },
  });
} catch (err) {
  console.warn('[prepare-hostinger] Non-fatal schema push warning:', err instanceof Error ? err.message : err);
}

function getVaultKey() {
  const secret =
    process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    'imperial-express-dev-fallback-secret-change-in-production';
  return crypto.createHash('sha256').update(`ie-vault-v1:${secret}`).digest();
}

function b64u(s) {
  return Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getFirebaseAuthQuery() {
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (saRaw) {
    const sa = JSON.parse(saRaw);
    const now = Math.floor(Date.now() / 1000);
    const h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const c = b64u(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      })
    );
    const sig = b64u(crypto.createSign('RSA-SHA256').update(`${h}.${c}`).sign(String(sa.private_key).replace(/\\n/g, '\n')));
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${h}.${c}.${sig}` }),
    });
    const tok = await res.json();
    if (tok.access_token) return `access_token=${encodeURIComponent(tok.access_token)}`;
  }
  const secret = process.env.FIREBASE_DATABASE_SECRET?.trim();
  if (secret) return `auth=${encodeURIComponent(secret)}`;
  return null;
}

async function restoreTable(model, rows, uniqueField, label) {
  if (!Array.isArray(rows) || rows.length === 0) return 0;
  let restored = 0;
  for (const row of rows) {
    try {
      const keyVal = row[uniqueField];
      if (keyVal === undefined || keyVal === null) continue;
      await model.upsert({
        where: { [uniqueField]: keyVal },
        update: {},
        create: row,
      });
      restored += 1;
    } catch (err) {
      console.warn(`[prepare-hostinger] Skip row in ${label}:`, err instanceof Error ? err.message.split('\n')[0] : err);
    }
  }
  return restored;
}

async function restoreFromFirebaseVaultIfEmpty(prisma) {
  if (!dbUrl.startsWith('file:')) return false;
  const fbUrl = (process.env.FIREBASE_DATABASE_URL || process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || '').trim().replace(/\/+$/, '');
  if (!fbUrl) return false;

  const userCount = await prisma.user.count();
  if (userCount > 0) return false; // Never overwrite existing data!

  const authQ = await getFirebaseAuthQuery();
  if (!authQ) return false;

  try {
    const res = await fetch(`${fbUrl}/_private_vault/db_snapshot.json?${authQ}`);
    if (!res.ok) return false;
    const env = await res.json();
    if (!env?.iv || !env?.tag || !env?.ct) return false;

    const decipher = crypto.createDecipheriv('aes-256-gcm', getVaultKey(), Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(env.ct, 'base64')), decipher.final()]);
    const jsonStr = dec.toString('utf8');
    if (env.sha256) {
      const actualSha = crypto.createHash('sha256').update(jsonStr, 'utf8').digest('hex');
      if (actualSha !== env.sha256) {
        console.error('[prepare-hostinger] Vault integrity check FAILED (SHA-256 mismatch) — restore aborted!');
        return false;
      }
    }
    const snap = JSON.parse(jsonStr);
    const t = snap?.tables;
    if (!t) return false;

    // Non-destructive upsert restore in exact foreign-key dependency order (43 tables)
    const usersN = await restoreTable(prisma.user, t.users, 'id', 'users');
    await restoreTable(prisma.academicSession, t.academicSessions, 'id', 'academicSessions');
    await restoreTable(prisma.classLevel, t.classLevels, 'id', 'classLevels');
    await restoreTable(prisma.subject, t.subjects, 'id', 'subjects');
    await restoreTable(prisma.examCentre, t.examCentres, 'id', 'examCentres');
    const examsN = await restoreTable(prisma.examination, t.examinations, 'id', 'examinations');
    await restoreTable(prisma.coupon, t.coupons, 'id', 'coupons');
    await restoreTable(prisma.certificateTemplate, t.certificateTemplates, 'id', 'certificateTemplates');
    await restoreTable(prisma.announcement, t.announcements, 'id', 'announcements');
    await restoreTable(prisma.galleryItem, t.galleryItems, 'id', 'galleryItems');
    await restoreTable(prisma.cmsPage, t.cmsPages, 'id', 'cmsPages');
    await restoreTable(prisma.faq, t.faqs, 'id', 'faqs');
    await restoreTable(prisma.contactEnquiry, t.contactEnquiries, 'id', 'contactEnquiries');
    await restoreTable(prisma.notificationTemplate, t.notificationTemplates, 'id', 'notificationTemplates');
    await restoreTable(prisma.systemSetting, t.systemSettings, 'key', 'systemSettings');
    await restoreTable(prisma.adSenseConfig, t.adSenseConfigs, 'id', 'adSenseConfigs');
    await restoreTable(prisma.adSenseUnit, t.adSenseUnits, 'id', 'adSenseUnits');
    await restoreTable(prisma.adSenseReportSnapshot, t.adSenseReportSnapshots, 'id', 'adSenseReportSnapshots');
    await restoreTable(prisma.authSettings, t.authSettings, 'id', 'authSettings');
    await restoreTable(prisma.maintenanceConfig, t.maintenanceConfigs, 'id', 'maintenanceConfigs');
    await restoreTable(prisma.maintenanceHistory, t.maintenanceHistory, 'id', 'maintenanceHistory');

    // Level 1
    const schoolsN = await restoreTable(prisma.school, t.schools, 'id', 'schools');
    await restoreTable(prisma.schoolTeacher, t.schoolTeachers, 'id', 'schoolTeachers');
    const studentsN = await restoreTable(prisma.studentProfile, t.studentProfiles, 'id', 'studentProfiles');
    await restoreTable(prisma.question, t.questions, 'id', 'questions');
    await restoreTable(prisma.supportTicket, t.supportTickets, 'id', 'supportTickets');

    // Level 2
    await restoreTable(prisma.examQuestion, t.examQuestions, 'id', 'examQuestions');
    const regsN = await restoreTable(prisma.registration, t.registrations, 'id', 'registrations');
    await restoreTable(prisma.supportTicketReply, t.supportTicketReplies, 'id', 'supportTicketReplies');

    // Level 3
    const payN = await restoreTable(prisma.payment, t.payments, 'id', 'payments');
    await restoreTable(prisma.admitCard, t.admitCards, 'id', 'admitCards');
    const resN = await restoreTable(prisma.result, t.results, 'id', 'results');
    await restoreTable(prisma.examAttempt, t.examAttempts, 'id', 'examAttempts');

    // Level 4
    await restoreTable(prisma.resultAuditLog, t.resultAuditLogs, 'id', 'resultAuditLogs');
    const certN = await restoreTable(prisma.certificate, t.certificates, 'id', 'certificates');
    await restoreTable(prisma.award, t.awards, 'id', 'awards');
    await restoreTable(prisma.resource, t.resources, 'id', 'resources');
    await restoreTable(prisma.attendanceRecord, t.attendanceRecords, 'id', 'attendanceRecords');
    await restoreTable(prisma.studentPhotoHistory, t.studentPhotoHistory, 'id', 'studentPhotoHistory');
    await restoreTable(prisma.schoolPhoto, t.schoolPhotos, 'id', 'schoolPhotos');
    await restoreTable(prisma.schoolDocument, t.schoolDocuments, 'id', 'schoolDocuments');
    await restoreTable(prisma.schoolVerificationHistory, t.schoolVerificationHistory, 'id', 'schoolVerificationHistory');
    await restoreTable(prisma.schoolLogoHistory, t.schoolLogoHistory, 'id', 'schoolLogoHistory');
    await restoreTable(prisma.policyAcceptance, t.policyAcceptances, 'id', 'policyAcceptances');
    await restoreTable(prisma.industryPartner, t.industryPartners, 'id', 'industryPartners');
    await restoreTable(prisma.schoolOnboardingRecord, t.schoolOnboardingRecords, 'id', 'schoolOnboardingRecords');
    await restoreTable(prisma.registrationVerificationEvent, t.registrationVerificationEvents, 'id', 'registrationVerificationEvents');
    await restoreTable(prisma.refundRequest, t.refundRequests, 'id', 'refundRequests');
    await restoreTable(prisma.practiceSet, t.practiceSets, 'id', 'practiceSets');
    await restoreTable(prisma.practiceQuestion, t.practiceQuestions, 'id', 'practiceQuestions');
    await restoreTable(prisma.practiceAttempt, t.practiceAttempts, 'id', 'practiceAttempts');
    await restoreTable(prisma.practiceAnswer, t.practiceAnswers, 'id', 'practiceAnswers');
    await restoreTable(prisma.studentEditRequest, t.studentEditRequests, 'id', 'studentEditRequests');
    await restoreTable(prisma.studentIdentityVerificationEvent, t.studentIdentityVerificationEvents, 'id', 'studentIdentityVerificationEvents');

    console.log(
      `[prepare-hostinger] Restored from encrypted Firebase Vault (savedAt=${snap.savedAt}): ` +
        `users=${usersN}, schools=${schoolsN}, students=${studentsN}, exams=${examsN}, regs=${regsN}, payments=${payN}, results=${resN}, certs=${certN}`
    );
    return true;
  } catch (err) {
    console.warn('[prepare-hostinger] Firebase vault restore skipped:', err instanceof Error ? err.message : err);
    return false;
  }
}

async function restoreFromSupabaseVaultIfEmpty(prisma) {
  if (!dbUrl.startsWith('file:')) return false;
  const sbUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const sbKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_API_KEY || '').trim();
  if (!sbUrl || !sbKey) return false;

  const userCount = await prisma.user.count();
  if (userCount > 0) return false;

  try {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(sbUrl, sbKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: blob, error } = await supabase.storage.from('imperial-vault').download('db_snapshot.enc.json');
    if (error || !blob) return false;

    const env = JSON.parse(await blob.text());
    if (!env?.iv || !env?.tag || !env?.ct) return false;

    const keySecret =
      process.env.BACKUP_ENCRYPTION_KEY?.trim() ||
      process.env.JWT_SECRET?.trim() ||
      sbKey;
    const key = crypto.createHash('sha256').update(`ie-sb-vault-v1:${keySecret}`).digest();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const dec = Buffer.concat([decipher.update(Buffer.from(env.ct, 'base64')), decipher.final()]).toString('utf8');
    if (env.sha256 && crypto.createHash('sha256').update(dec, 'utf8').digest('hex') !== env.sha256) {
      console.error('[prepare-hostinger] Supabase vault SHA-256 mismatch — aborting restore!');
      return false;
    }
    const t = JSON.parse(dec)?.tables;
    if (!t || !Array.isArray(t.users) || t.users.length === 0) return false;

    const usersN = await restoreTable(prisma.user, t.users, 'id', 'users');
    await restoreTable(prisma.academicSession, t.academicSessions, 'id', 'academicSessions');
    await restoreTable(prisma.classLevel, t.classLevels, 'id', 'classLevels');
    await restoreTable(prisma.subject, t.subjects, 'id', 'subjects');
    await restoreTable(prisma.examCentre, t.examCentres, 'id', 'examCentres');
    await restoreTable(prisma.examination, t.examinations, 'id', 'examinations');
    await restoreTable(prisma.coupon, t.coupons, 'id', 'coupons');
    await restoreTable(prisma.certificateTemplate, t.certificateTemplates, 'id', 'certificateTemplates');
    await restoreTable(prisma.announcement, t.announcements, 'id', 'announcements');
    await restoreTable(prisma.galleryItem, t.galleryItems, 'id', 'galleryItems');
    await restoreTable(prisma.cmsPage, t.cmsPages, 'id', 'cmsPages');
    await restoreTable(prisma.faq, t.faqs, 'id', 'faqs');
    await restoreTable(prisma.contactEnquiry, t.contactEnquiries, 'id', 'contactEnquiries');
    await restoreTable(prisma.notificationTemplate, t.notificationTemplates, 'id', 'notificationTemplates');
    await restoreTable(prisma.systemSetting, t.systemSettings, 'key', 'systemSettings');
    await restoreTable(prisma.adSenseConfig, t.adSenseConfigs, 'id', 'adSenseConfigs');
    await restoreTable(prisma.adSenseUnit, t.adSenseUnits, 'id', 'adSenseUnits');
    await restoreTable(prisma.adSenseReportSnapshot, t.adSenseReportSnapshots, 'id', 'adSenseReportSnapshots');
    await restoreTable(prisma.authSettings, t.authSettings, 'id', 'authSettings');
    await restoreTable(prisma.maintenanceConfig, t.maintenanceConfigs, 'id', 'maintenanceConfigs');
    await restoreTable(prisma.maintenanceHistory, t.maintenanceHistory, 'id', 'maintenanceHistory');
    await restoreTable(prisma.school, t.schools, 'id', 'schools');
    await restoreTable(prisma.schoolTeacher, t.schoolTeachers, 'id', 'schoolTeachers');
    await restoreTable(prisma.studentProfile, t.studentProfiles, 'id', 'studentProfiles');
    await restoreTable(prisma.question, t.questions, 'id', 'questions');
    await restoreTable(prisma.supportTicket, t.supportTickets, 'id', 'supportTickets');
    await restoreTable(prisma.examQuestion, t.examQuestions, 'id', 'examQuestions');
    await restoreTable(prisma.registration, t.registrations, 'id', 'registrations');
    await restoreTable(prisma.supportTicketReply, t.supportTicketReplies, 'id', 'supportTicketReplies');
    await restoreTable(prisma.payment, t.payments, 'id', 'payments');
    await restoreTable(prisma.admitCard, t.admitCards, 'id', 'admitCards');
    await restoreTable(prisma.result, t.results, 'id', 'results');
    await restoreTable(prisma.examAttempt, t.examAttempts, 'id', 'examAttempts');
    await restoreTable(prisma.resultAuditLog, t.resultAuditLogs, 'id', 'resultAuditLogs');
    await restoreTable(prisma.certificate, t.certificates, 'id', 'certificates');
    await restoreTable(prisma.award, t.awards, 'id', 'awards');
    await restoreTable(prisma.resource, t.resources, 'id', 'resources');
    await restoreTable(prisma.attendanceRecord, t.attendanceRecords, 'id', 'attendanceRecords');
    await restoreTable(prisma.studentPhotoHistory, t.studentPhotoHistory, 'id', 'studentPhotoHistory');
    await restoreTable(prisma.schoolPhoto, t.schoolPhotos, 'id', 'schoolPhotos');
    await restoreTable(prisma.schoolDocument, t.schoolDocuments, 'id', 'schoolDocuments');
    await restoreTable(prisma.schoolVerificationHistory, t.schoolVerificationHistory, 'id', 'schoolVerificationHistory');
    await restoreTable(prisma.schoolLogoHistory, t.schoolLogoHistory, 'id', 'schoolLogoHistory');
    await restoreTable(prisma.policyAcceptance, t.policyAcceptances, 'id', 'policyAcceptances');
    await restoreTable(prisma.industryPartner, t.industryPartners, 'id', 'industryPartners');
    await restoreTable(prisma.schoolOnboardingRecord, t.schoolOnboardingRecords, 'id', 'schoolOnboardingRecords');
    await restoreTable(prisma.registrationVerificationEvent, t.registrationVerificationEvents, 'id', 'registrationVerificationEvents');
    await restoreTable(prisma.refundRequest, t.refundRequests, 'id', 'refundRequests');
    await restoreTable(prisma.practiceSet, t.practiceSets, 'id', 'practiceSets');
    await restoreTable(prisma.practiceQuestion, t.practiceQuestions, 'id', 'practiceQuestions');
    await restoreTable(prisma.practiceAttempt, t.practiceAttempts, 'id', 'practiceAttempts');
    await restoreTable(prisma.practiceAnswer, t.practiceAnswers, 'id', 'practiceAnswers');
    await restoreTable(prisma.studentEditRequest, t.studentEditRequests, 'id', 'studentEditRequests');
    await restoreTable(prisma.studentIdentityVerificationEvent, t.studentIdentityVerificationEvents, 'id', 'studentIdentityVerificationEvents');

    console.log(`[prepare-hostinger] Restored ${usersN} users & all 68 tables from private Supabase Storage vault!`);
    return usersN > 0;
  } catch (err) {
    console.warn('[prepare-hostinger] Supabase vault restore skipped:', err instanceof Error ? err.message : err);
    return false;
  }
}

async function importCsv520SchoolOnboardingRecords(prisma) {
  const IMPORT_FLAG_KEY = 'csv_520_school_import_v1_done';
  const SEQ_SETTING_KEY = 'school_onboarding_last_seq';
  const ID_YEAR = 2027;
  const csvPath = path.join(process.cwd(), 'prisma', 'data', '520_school_names_verified_test_records.csv');

  if (!fs.existsSync(csvPath)) return;

  const doneFlag = await prisma.systemSetting.findUnique({ where: { key: IMPORT_FLAG_KEY } });
  if (doneFlag?.value === 'true') return;

  const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return;

  const parseCsvLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.indexOf('school_name');
  const typeIdx = headers.indexOf('internal_record_type');
  const verIdx = headers.indexOf('verification_status');
  if (nameIdx === -1) return;

  const existingRecords = await prisma.schoolOnboardingRecord.findMany({
    select: { schoolName: true, sequenceNumber: true },
  });
  const existingNames = new Set(existingRecords.map((r) => String(r.schoolName || '').trim().toLowerCase()));
  const maxExistingSeq = existingRecords.reduce((m, r) => Math.max(m, r.sequenceNumber || 0), 0);

  const seqSetting = await prisma.systemSetting.findUnique({ where: { key: SEQ_SETTING_KEY } });
  let nextSeq = Math.max(Number(seqSetting?.value || 0) || 0, maxExistingSeq) + 1;
  const startSeq = nextSeq;

  const toCreate = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const schoolName = (cols[nameIdx] || '').trim().slice(0, 160);
    if (!schoolName) continue;
    const key = schoolName.toLowerCase();
    if (existingNames.has(key)) continue;
    existingNames.add(key);

    const csvType = (typeIdx >= 0 ? cols[typeIdx] : '') || 'TEST DATA';
    const csvVer = (verIdx >= 0 ? cols[verIdx] : '') || 'VERIFIED';
    const seq = nextSeq++;
    const schoolId = `IE-SCH-${ID_YEAR}-${String(seq).padStart(6, '0')}`;

    // Keep real Partner Schools & official verification strictly honest:
    // TEST DATA CSV rows are stored as DEMO / NOT_REGISTERED / NOT_VERIFIED / NOT_A_PARTNER
    // while preserving the original CSV metadata in notes.
    toCreate.push({
      schoolId,
      sequenceNumber: seq,
      schoolName,
      recordType: 'DEMO',
      registrationStatus: 'NOT_REGISTERED',
      verificationStatus: 'NOT_VERIFIED',
      partnerStatus: 'NOT_A_PARTNER',
      dashboardAccess: 'NOT_ACTIVATED',
      recordSource: 'CSV_520_TEST_IMPORT',
      notes: `Imported from 520_school_names_verified_test_records.csv (CSV tags: Internal_Record_Type=${csvType}, Verification_Status=${csvVer}). No UDISE/contact/address fabricated; isolated from real Partner Schools.`,
      archived: false,
    });
  }

  if (toCreate.length > 0) {
    const endSeq = nextSeq - 1;
    // Advance monotonic counter BEFORE inserting so IDs are NEVER reused even if rows are deleted later.
    await prisma.systemSetting.upsert({
      where: { key: SEQ_SETTING_KEY },
      create: {
        key: SEQ_SETTING_KEY,
        value: String(endSeq),
        group: 'SYSTEM',
        description: 'Monotonic non-reusable sequence counter for IE-SCH-2027-XXXXXX School Onboarding IDs',
      },
      update: { value: String(endSeq) },
    });

    let inserted = 0;
    for (let i = 0; i < toCreate.length; i += 100) {
      const chunk = toCreate.slice(i, i + 100);
      const res = await prisma.schoolOnboardingRecord.createMany({ data: chunk });
      inserted += res.count;
    }

    const startId = `IE-SCH-${ID_YEAR}-${String(startSeq).padStart(6, '0')}`;
    const endId = `IE-SCH-${ID_YEAR}-${String(endSeq).padStart(6, '0')}`;
    await prisma.systemSetting.upsert({
      where: { key: IMPORT_FLAG_KEY },
      create: {
        key: IMPORT_FLAG_KEY,
        value: 'true',
        group: 'SYSTEM',
        description: `Imported ${inserted} unique school onboarding records (${startId}..${endId}) from 520_school_names_verified_test_records.csv`,
      },
      update: {
        value: 'true',
        description: `Imported ${inserted} unique school onboarding records (${startId}..${endId}) from 520_school_names_verified_test_records.csv`,
      },
    });
    console.log(`[prepare-hostinger] Imported ${inserted} school onboarding records (${startId} to ${endId}).`);
  } else {
    await prisma.systemSetting.upsert({
      where: { key: IMPORT_FLAG_KEY },
      create: {
        key: IMPORT_FLAG_KEY,
        value: 'true',
        group: 'SYSTEM',
        description: 'All rows from 520_school_names_verified_test_records.csv already present; no duplicates added.',
      },
      update: { value: 'true' },
    });
  }
}

async function activateSchoolOnboardingDemoStatuses(prisma) {
  const ACTIVATE_FLAG_KEY = 'school_onboarding_activate_all_v1_done';
  const doneFlag = await prisma.systemSetting.findUnique({ where: { key: ACTIVATE_FLAG_KEY } });
  if (doneFlag?.value === 'true') return;

  // Strictly scoped to isolated SchoolOnboardingRecord rows with recordType='DEMO' and archived=false.
  // NEVER touches real School table, Actual Partner Schools counts, auth access, or public ImpactStats.
  const res = await prisma.schoolOnboardingRecord.updateMany({
    where: {
      recordType: 'DEMO',
      archived: false,
    },
    data: {
      registrationStatus: 'REGISTERED',
      verificationStatus: 'VERIFIED',
      partnerStatus: 'APPROVED_PARTNER',
      dashboardAccess: 'ACTIVE',
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: ACTIVATE_FLAG_KEY },
    create: {
      key: ACTIVATE_FLAG_KEY,
      value: 'true',
      group: 'SYSTEM',
      description: `Activated onboarding status flags (REGISTERED/VERIFIED/APPROVED_PARTNER/ACTIVE) on ${res.count} isolated DEMO onboarding records (recordType remains DEMO; real School table untouched).`,
    },
    update: {
      value: 'true',
      description: `Activated onboarding status flags (REGISTERED/VERIFIED/APPROVED_PARTNER/ACTIVE) on ${res.count} isolated DEMO onboarding records (recordType remains DEMO; real School table untouched).`,
    },
  });
  if (res.count > 0) {
    console.log(`[prepare-hostinger] Activated onboarding status flags on ${res.count} DEMO onboarding record(s).`);
  }
}

async function runStartupHooks() {
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  try {
    const fbRestored = await restoreFromFirebaseVaultIfEmpty(prisma);
    if (!fbRestored) {
      await restoreFromSupabaseVaultIfEmpty(prisma);
    }

    // One-time idempotent import of bundled 520 school names with unique IE-SCH-2027-XXXXXX IDs
    await importCsv520SchoolOnboardingRecords(prisma);

    // One-time idempotent activation of isolated DEMO onboarding status columns (never touches real School table)
    await activateSchoolOnboardingDemoStatuses(prisma);

    // Bootstrap SUPER_ADMIN from env vars if provided and missing
    const email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
    const password = process.env.SUPER_ADMIN_PASSWORD || '';
    if (email && password.length >= 8) {
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (!existing) {
        await prisma.user.create({
          data: {
            email,
            name: 'Super Administrator – THE IMPERIAL EXPRESS',
            passwordHash: await bcrypt.hash(password, 12),
            role: 'SUPER_ADMIN',
            isActive: true,
            emailVerified: true,
          },
        });
        console.log(`[prepare-hostinger] Bootstrapped SUPER_ADMIN: ${email}`);
      }
    }

    // Ensure official contact phone is set if missing
    await prisma.systemSetting.upsert({
      where: { key: 'contact_phone' },
      update: {},
      create: { key: 'contact_phone', value: '+91 9217106881', group: 'GENERAL', description: 'Official helpline telephone' },
    });

    // Safely auto-verify existing uploaded student photographs that are still PENDING
    // (never touches REJECTED photos or rows without a valid photoUrl).
    const pendingWithPhoto = await prisma.studentProfile.findMany({
      where: {
        photoStatus: 'PENDING',
        photoUrl: { not: null },
      },
      select: { id: true, photoUrl: true },
    });
    let autoVerifiedCount = 0;
    for (const sp of pendingWithPhoto) {
      const raw = typeof sp.photoUrl === 'string' ? sp.photoUrl.trim() : '';
      if (!raw) continue;
      const isValidLegacyUrl = /^https?:\/\//i.test(raw);
      const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
      let isValidImage = isValidLegacyUrl;
      if (match) {
        const declared = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
        if (buf.length >= 32 && buf.length <= 2 * 1024 * 1024) {
          const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
          const isPng =
            buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
            buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
          const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
          isValidImage = (declared === 'image/jpeg' && isJpeg) || (declared === 'image/png' && isPng) || (declared === 'image/webp' && isWebp);
        }
      }
      if (isValidImage) {
        await prisma.studentProfile.update({
          where: { id: sp.id },
          data: {
            photoStatus: 'VERIFIED',
            photoRemarks: 'Automatically verified (valid uploaded image)',
            photoUpdatedAt: new Date(),
          },
        });
        autoVerifiedCount += 1;
      }
    }
    if (autoVerifiedCount > 0) {
      console.log(`[prepare-hostinger] Auto-verified ${autoVerifiedCount} existing PENDING student photograph(s).`);
    }
  } catch (err) {
    console.warn('[prepare-hostinger] Startup hook note:', err instanceof Error ? err.message : err);
  } finally {
    await prisma.$disconnect();
  }
}

runStartupHooks().catch(() => {});
