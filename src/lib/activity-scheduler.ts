import prisma from './prisma';

export interface RegistrationWindowResult {
  state: 'NOT_OPEN' | 'OPEN' | 'LATE_OPEN' | 'CLOSED';
  isOpen: boolean;
  message: string;
  opensAt: Date | null;
  closesAt: Date | null;
  lateClosesAt: Date | null;
}

/**
 * Parses an HTML date/datetime-local string interpreted in Asia/Kolkata (UTC+05:30)
 * when no explicit timezone offset is provided.
 */
export function parseIstDateTime(raw?: string | Date | null): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const s = String(raw).trim();
  if (!s) return null;
  // Already has Z or explicit +/-HH:MM offset
  if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // YYYY-MM-DDTHH:mm(:ss) -> interpret in IST (+05:30)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
    const withSec = s.length === 16 ? `${s}:00` : s.slice(0, 19);
    const d = new Date(`${withSec}+05:30`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // YYYY-MM-DD -> start of day IST
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(`${s}T00:00:00+05:30`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const fallback = new Date(s);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function validateDateRanges(dates: {
  startDate?: Date | null;
  endDate?: Date | null;
  registrationOpenAt?: Date | null;
  registrationCloseAt?: Date | null;
  lateRegistrationCloseAt?: Date | null;
  publicationAt?: Date | null;
  unpublishAt?: Date | null;
}): { ok: boolean; error?: string } {
  if (dates.startDate && dates.endDate && dates.endDate.getTime() < dates.startDate.getTime()) {
    return { ok: false, error: 'Activity End Date cannot be earlier than Activity Start Date.' };
  }
  if (
    dates.registrationOpenAt &&
    dates.registrationCloseAt &&
    dates.registrationCloseAt.getTime() <= dates.registrationOpenAt.getTime()
  ) {
    return { ok: false, error: 'Registration Closing Date/Time must be after Registration Opening Date/Time.' };
  }
  if (
    dates.lateRegistrationCloseAt &&
    dates.registrationCloseAt &&
    dates.lateRegistrationCloseAt.getTime() <= dates.registrationCloseAt.getTime()
  ) {
    return { ok: false, error: 'Late Registration Closing Date must be after standard Registration Closing Date.' };
  }
  if (
    dates.publicationAt &&
    dates.unpublishAt &&
    dates.unpublishAt.getTime() <= dates.publicationAt.getTime()
  ) {
    return { ok: false, error: 'Unpublish / Expiry Date must be after Publication Date.' };
  }
  return { ok: true };
}

export function computeRegistrationWindow(params: {
  registrationOpenAt: Date | null;
  registrationCloseAt: Date | null;
  lateRegistrationCloseAt?: Date | null;
  allowLateRegistration?: boolean;
  now?: Date;
}): RegistrationWindowResult {
  const now = params.now || new Date();
  const opensAt = params.registrationOpenAt;
  const closesAt = params.registrationCloseAt;
  const lateClosesAt = params.allowLateRegistration ? params.lateRegistrationCloseAt || null : null;

  if (opensAt && now.getTime() < opensAt.getTime()) {
    return {
      state: 'NOT_OPEN',
      isOpen: false,
      message: `Registration has not opened yet. It will open on ${opensAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`,
      opensAt,
      closesAt,
      lateClosesAt,
    };
  }
  if (closesAt && now.getTime() > closesAt.getTime()) {
    if (lateClosesAt && now.getTime() <= lateClosesAt.getTime()) {
      return {
        state: 'LATE_OPEN',
        isOpen: true,
        message: `Late registration is open until ${lateClosesAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`,
        opensAt,
        closesAt,
        lateClosesAt,
      };
    }
    return {
      state: 'CLOSED',
      isOpen: false,
      message: `Registration closed on ${closesAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`,
      opensAt,
      closesAt,
      lateClosesAt,
    };
  }
  return {
    state: 'OPEN',
    isOpen: true,
    message: closesAt
      ? `Registration is open until ${closesAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`
      : 'Registration is open.',
    opensAt,
    closesAt,
    lateClosesAt,
  };
}

/**
 * Authoritative server-side registration check for any Examination (reused by BOTH
 * individual student registration & school bulk registration APIs!).
 * Also respects any active linked ManagedActivity late-registration extension!
 */
export async function checkExaminationRegistrationOpen(examinationId: string): Promise<RegistrationWindowResult & { examFound: boolean; examPublished: boolean }> {
  const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
  if (!exam) {
    return {
      examFound: false,
      examPublished: false,
      state: 'CLOSED',
      isOpen: false,
      message: 'Selected examination was not found.',
      opensAt: null,
      closesAt: null,
      lateClosesAt: null,
    };
  }
  if (exam.status !== 'PUBLISHED') {
    return {
      examFound: true,
      examPublished: false,
      state: 'CLOSED',
      isOpen: false,
      message: 'Selected examination is not currently open for registration.',
      opensAt: exam.registrationOpenAt,
      closesAt: exam.registrationCloseAt,
      lateClosesAt: null,
    };
  }

  const linked = await prisma.managedActivity.findFirst({
    where: { linkedEntityType: 'Examination', linkedEntityId: exam.id },
    orderBy: { updatedAt: 'desc' },
  });

  if (linked && (!linked.enabled || linked.status === 'DISABLED' || linked.status === 'CANCELLED' || linked.status === 'DELETED' || linked.status === 'ARCHIVED')) {
    return {
      examFound: true,
      examPublished: false,
      state: 'CLOSED',
      isOpen: false,
      message: 'Registration for this examination has been temporarily disabled or closed by the Super Admin.',
      opensAt: exam.registrationOpenAt,
      closesAt: exam.registrationCloseAt,
      lateClosesAt: null,
    };
  }

  const win = computeRegistrationWindow({
    registrationOpenAt: linked?.registrationOpenAt || exam.registrationOpenAt,
    registrationCloseAt: linked?.registrationCloseAt || exam.registrationCloseAt,
    lateRegistrationCloseAt: linked?.lateRegistrationCloseAt || null,
    allowLateRegistration: Boolean(linked?.allowLateRegistration),
  });

  return { examFound: true, examPublished: true, ...win };
}

export function deriveExamDisplayStatus(exam: {
  status: string;
  registrationOpenAt: Date;
  registrationCloseAt: Date;
  examDate: Date;
  resultsPublished: boolean;
}, now = new Date()): string {
  if (exam.status === 'DRAFT') return 'DRAFT';
  if (exam.status === 'ARCHIVED') return 'ARCHIVED';
  if (exam.resultsPublished) return 'RESULTS_PUBLISHED';
  if (now.getTime() < exam.registrationOpenAt.getTime()) return 'REGISTRATION_NOT_OPEN';
  if (now.getTime() <= exam.registrationCloseAt.getTime()) return 'REGISTRATION_OPEN';
  if (now.getTime() < exam.examDate.getTime()) return 'REGISTRATION_CLOSED';
  const dayAfterExam = exam.examDate.getTime() + 24 * 3600 * 1000;
  if (now.getTime() <= dayAfterExam) return 'EXAM_IN_PROGRESS';
  return 'RESULTS_PENDING';
}

/**
 * Automatic background transition processor (idempotent & safe):
 * - Publishes SCHEDULED ManagedActivities once publicationAt <= now (NEVER bypasses
 *   Result/AdmitCard/Certificate verification workflows!).
 * - Unpublishes PUBLISHED ManagedActivities once unpublishAt <= now.
 */
export async function processScheduledActivityTransitions() {
  const now = new Date();
  let autoPublished = 0;
  let autoUnpublished = 0;

  try {
    const dueToPublish = await prisma.managedActivity.findMany({
      where: {
        status: 'SCHEDULED',
        enabled: true,
        publicationAt: { lte: now },
      },
      take: 30,
    });

    for (const act of dueToPublish) {
      // Never auto-publish exam documents — only container/announcement/resource/exam listings!
      if (['ADMIT_CARD_SCHEDULE', 'RESULT_SCHEDULE', 'CERTIFICATE_SCHEDULE'].includes(act.category)) {
        continue;
      }
      await prisma.managedActivity.update({
        where: { id: act.id },
        data: { status: 'PUBLISHED', published: true, publishedAt: now },
      });

      if (act.linkedEntityType === 'Announcement' && act.linkedEntityId) {
        await prisma.announcement.update({
          where: { id: act.linkedEntityId },
          data: { published: true, publishedAt: now },
        }).catch(() => {});
      } else if (act.linkedEntityType === 'Resource' && act.linkedEntityId) {
        await prisma.resource.update({
          where: { id: act.linkedEntityId },
          data: { published: true, status: 'PUBLISHED', publishedAt: now },
        }).catch(() => {});
      } else if (act.linkedEntityType === 'Examination' && act.linkedEntityId) {
        await prisma.examination.update({
          where: { id: act.linkedEntityId },
          data: { status: 'PUBLISHED' },
        }).catch(() => {});
      }

      await prisma.activityScheduleHistory.create({
        data: {
          activityId: act.id,
          action: 'AUTO_PUBLISHED',
          previousStatus: 'SCHEDULED',
          newStatus: 'PUBLISHED',
          reason: 'Scheduled publication time reached (Asia/Kolkata).',
          actorName: 'Automated Scheduler',
        },
      });
      autoPublished += 1;
    }

    const dueToUnpublish = await prisma.managedActivity.findMany({
      where: {
        status: 'PUBLISHED',
        unpublishAt: { lte: now },
      },
      take: 30,
    });

    for (const act of dueToUnpublish) {
      await prisma.managedActivity.update({
        where: { id: act.id },
        data: { status: 'UNPUBLISHED', published: false, unpublishedAt: now },
      });

      if (act.linkedEntityType === 'Announcement' && act.linkedEntityId) {
        await prisma.announcement.update({
          where: { id: act.linkedEntityId },
          data: { published: false },
        }).catch(() => {});
      } else if (act.linkedEntityType === 'Resource' && act.linkedEntityId) {
        await prisma.resource.update({
          where: { id: act.linkedEntityId },
          data: { published: false, status: 'UNDER_REVIEW' },
        }).catch(() => {});
      }

      await prisma.activityScheduleHistory.create({
        data: {
          activityId: act.id,
          action: 'AUTO_UNPUBLISHED',
          previousStatus: 'PUBLISHED',
          newStatus: 'UNPUBLISHED',
          reason: 'Configured unpublish/expiry date reached (Asia/Kolkata).',
          actorName: 'Automated Scheduler',
        },
      });
      autoUnpublished += 1;
    }
  } catch {
    // Non-fatal
  }

  return { autoPublished, autoUnpublished };
}
