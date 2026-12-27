import fs from 'fs';
import path from 'path';
import prisma from './prisma';
import { getFirebaseConfigStatus } from './firebase-rtdb';
import { isUsingFallbackVaultKey } from './firebase-vault';

export interface IntegrityCounts {
  users: number;
  students: number;
  schools: number;
  teachers: number;
  examinations: number;
  registrations: number;
  payments: number;
  admitCards: number;
  questions: number;
  examAttempts: number;
  results: number;
  certificates: number;
  awards: number;
  resources: number;
  announcements: number;
  cmsPages: number;
  faqs: number;
  galleryItems: number;
  supportTickets: number;
  systemSettings: number;
  attendanceRecords: number;
}

export interface IntegrityBaseline {
  savedAt: string;
  savedBy: string;
  counts: IntegrityCounts;
}

export interface IntegrityAnomaly {
  module: keyof IntegrityCounts;
  label: string;
  previous: number;
  current: number;
  delta: number;
}

export const MODULE_LABELS: Array<{ key: keyof IntegrityCounts; label: string }> = [
  { key: 'users', label: 'Admin & User Accounts' },
  { key: 'students', label: 'Registered Students' },
  { key: 'schools', label: 'Participating Schools' },
  { key: 'teachers', label: 'School Teachers' },
  { key: 'examinations', label: 'Examinations' },
  { key: 'registrations', label: 'Exam Registrations' },
  { key: 'payments', label: 'Payment Transactions' },
  { key: 'admitCards', label: 'Admit Cards' },
  { key: 'questions', label: 'Question Bank' },
  { key: 'examAttempts', label: 'Exam Attempts' },
  { key: 'results', label: 'Marks & Results' },
  { key: 'certificates', label: 'Certificates Issued' },
  { key: 'awards', label: 'Awards & Honours' },
  { key: 'resources', label: 'Syllabus & Practice Papers' },
  { key: 'announcements', label: 'Announcements' },
  { key: 'cmsPages', label: 'CMS & Policy Pages' },
  { key: 'faqs', label: 'FAQs' },
  { key: 'galleryItems', label: 'Gallery / Uploaded Media' },
  { key: 'supportTickets', label: 'Support Tickets' },
  { key: 'systemSettings', label: 'System Settings' },
  { key: 'attendanceRecords', label: 'Attendance Records' },
];

const BASELINE_KEY = 'integrity_baseline_v1';

export async function collectIntegrityCounts(): Promise<IntegrityCounts> {
  const [
    users,
    students,
    schools,
    teachers,
    examinations,
    registrations,
    payments,
    admitCards,
    questions,
    examAttempts,
    results,
    certificates,
    awards,
    resources,
    announcements,
    cmsPages,
    faqs,
    galleryItems,
    supportTickets,
    systemSettings,
    attendanceRecords,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.studentProfile.count(),
    prisma.school.count(),
    prisma.schoolTeacher.count(),
    prisma.examination.count(),
    prisma.registration.count(),
    prisma.payment.count(),
    prisma.admitCard.count(),
    prisma.question.count(),
    prisma.examAttempt.count(),
    prisma.result.count(),
    prisma.certificate.count(),
    prisma.award.count(),
    prisma.resource.count(),
    prisma.announcement.count(),
    prisma.cmsPage.count(),
    prisma.faq.count(),
    prisma.galleryItem.count(),
    prisma.supportTicket.count(),
    prisma.systemSetting.count(),
    prisma.attendanceRecord.count(),
  ]);

  return {
    users,
    students,
    schools,
    teachers,
    examinations,
    registrations,
    payments,
    admitCards,
    questions,
    examAttempts,
    results,
    certificates,
    awards,
    resources,
    announcements,
    cmsPages,
    faqs,
    galleryItems,
    supportTickets,
    systemSettings,
    attendanceRecords,
  };
}

export async function getStoredIntegrityBaseline(): Promise<IntegrityBaseline | null> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: BASELINE_KEY } });
    if (!row?.value) return null;
    const parsed = JSON.parse(row.value);
    if (!parsed?.counts) return null;
    return parsed as IntegrityBaseline;
  } catch {
    return null;
  }
}

export async function saveIntegrityBaseline(counts: IntegrityCounts, savedBy = 'system'): Promise<IntegrityBaseline> {
  const baseline: IntegrityBaseline = {
    savedAt: new Date().toISOString(),
    savedBy,
    counts,
  };
  await prisma.systemSetting.upsert({
    where: { key: BASELINE_KEY },
    update: { value: JSON.stringify(baseline) },
    create: {
      key: BASELINE_KEY,
      value: JSON.stringify(baseline),
      group: 'SYSTEM',
      description: 'Last verified production record-count baseline for data-loss detection',
    },
  });
  return baseline;
}

export function getPersistenceRiskStatus() {
  const dbUrl = process.env.DATABASE_URL || 'file:./dev.db';
  const isSqlite = dbUrl.startsWith('file:');
  const fb = getFirebaseConfigStatus();
  const usingFallbackKey = isUsingFallbackVaultKey();
  const hasCloudVault = Boolean(fb.databaseUrl && fb.hasCredentials);
  const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  const backupDir = process.env.BACKUP_DIR || path.join(process.cwd(), 'backups');
  const isExternalUploadDir = path.isAbsolute(uploadDir) && !uploadDir.startsWith(process.cwd());
  const isExternalBackupDir = path.isAbsolute(backupDir) && !backupDir.startsWith(process.cwd());

  let riskLevel: 'SAFE' | 'PROTECTED_VAULT' | 'HIGH_RISK' = 'SAFE';
  let summary = 'External persistent database is configured — deployments will never reset records.';

  if (isSqlite && hasCloudVault && !usingFallbackKey) {
    riskLevel = 'PROTECTED_VAULT';
    summary = 'SQLite is protected by AES-256-GCM encrypted Firebase Cloud Vault auto-backup & runtime self-healing restore. For maximum scale, migrate to managed PostgreSQL or Hostinger MySQL.';
  } else if (isSqlite && hasCloudVault && usingFallbackKey) {
    riskLevel = 'HIGH_RISK';
    summary = 'SQLite + Firebase Vault are active, but JWT_SECRET / BACKUP_ENCRYPTION_KEY is missing in environment variables. Set a stable secret immediately so vault backups stay decryptable across redeploys.';
  } else if (isSqlite && !hasCloudVault) {
    riskLevel = 'HIGH_RISK';
    summary = 'CRITICAL: Ephemeral local SQLite is running WITHOUT an external persistent database or Firebase Cloud Vault credentials! Hostinger redeploys WILL reset records until you configure PostgreSQL/MySQL OR add FIREBASE_SERVICE_ACCOUNT_JSON + JWT_SECRET in hPanel.';
  }

  return {
    riskLevel,
    summary,
    dbEngine: isSqlite ? 'SQLite (file)' : dbUrl.startsWith('postgres') ? 'PostgreSQL' : dbUrl.startsWith('mysql') ? 'MySQL' : 'External DB',
    isSqlite,
    hasCloudVault,
    usingFallbackKey,
    firebaseAuthMode: fb.authMode,
    uploadDir,
    backupDir,
    isExternalUploadDir,
    isExternalBackupDir,
    migrationsPresent: fs.existsSync(path.join(process.cwd(), 'prisma', 'migrations')),
  };
}

export async function runDataIntegrityCheck() {
  const [current, baseline] = await Promise.all([
    collectIntegrityCounts(),
    getStoredIntegrityBaseline(),
  ]);

  const anomalies: IntegrityAnomaly[] = [];
  if (baseline?.counts) {
    for (const m of MODULE_LABELS) {
      const prev = Number(baseline.counts[m.key] ?? 0);
      const curr = Number(current[m.key] ?? 0);
      if (curr < prev) {
        anomalies.push({
          module: m.key,
          label: m.label,
          previous: prev,
          current: curr,
          delta: curr - prev,
        });
      }
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    status: anomalies.length > 0 ? 'ALERT' : 'HEALTHY',
    current,
    baseline,
    anomalies,
    modules: MODULE_LABELS,
    persistence: getPersistenceRiskStatus(),
  };
}
