import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { CATEGORY_MAP } from '@/lib/global-control-constants';
import { restoreUniversalRecycleItem } from '@/lib/universal-recycle';
import {
  computeRegistrationWindow,
  deriveExamDisplayStatus,
  parseIstDateTime,
  processScheduledActivityTransitions,
  validateDateRanges,
} from '@/lib/activity-scheduler';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `item-${Date.now()}`
  );
}

function serializeDates(act: {
  startDate?: Date | null;
  endDate?: Date | null;
  registrationOpenAt?: Date | null;
  registrationCloseAt?: Date | null;
  lateRegistrationCloseAt?: Date | null;
  publicationAt?: Date | null;
  unpublishAt?: Date | null;
}) {
  return JSON.stringify({
    startDate: act.startDate?.toISOString() || null,
    endDate: act.endDate?.toISOString() || null,
    registrationOpenAt: act.registrationOpenAt?.toISOString() || null,
    registrationCloseAt: act.registrationCloseAt?.toISOString() || null,
    lateRegistrationCloseAt: act.lateRegistrationCloseAt?.toISOString() || null,
    publicationAt: act.publicationAt?.toISOString() || null,
    unpublishAt: act.unpublishAt?.toISOString() || null,
  });
}

async function syncLinkedModule(
  act: { linkedEntityType: string | null; linkedEntityId: string | null; registrationOpenAt: Date | null; registrationCloseAt: Date | null; startDate: Date | null; title: string; description: string | null },
  action: 'PUBLISH' | 'UNPUBLISH' | 'ENABLE' | 'DISABLE' | 'ARCHIVE' | 'RESTORE' | 'DELETE' | 'DRAFT' | 'SCHEDULE' | 'UPDATE'
) {
  if (!act.linkedEntityType || !act.linkedEntityId) return;
  try {
    if (act.linkedEntityType === 'Announcement') {
      if (action === 'PUBLISH') await prisma.announcement.update({ where: { id: act.linkedEntityId }, data: { published: true, publishedAt: new Date() } });
      else if (action === 'UNPUBLISH' || action === 'DISABLE' || action === 'ARCHIVE' || action === 'DELETE' || action === 'DRAFT' || action === 'SCHEDULE') {
        await prisma.announcement.update({ where: { id: act.linkedEntityId }, data: { published: false } });
      } else if (action === 'ENABLE' || action === 'RESTORE') {
        await prisma.announcement.update({ where: { id: act.linkedEntityId }, data: { published: true } });
      } else if (action === 'UPDATE') {
        await prisma.announcement.update({ where: { id: act.linkedEntityId }, data: { title: act.title, summary: (act.description || act.title).slice(0, 220), content: act.description || act.title } });
      }
    } else if (act.linkedEntityType === 'Resource') {
      if (action === 'PUBLISH') await prisma.resource.update({ where: { id: act.linkedEntityId }, data: { published: true, status: 'PUBLISHED', publishedAt: new Date() } });
      else if (action === 'UNPUBLISH' || action === 'DISABLE' || action === 'DRAFT' || action === 'SCHEDULE') {
        await prisma.resource.update({ where: { id: act.linkedEntityId }, data: { published: false, status: 'UNDER_REVIEW' } });
      } else if (action === 'ARCHIVE' || action === 'DELETE') {
        await prisma.resource.update({ where: { id: act.linkedEntityId }, data: { published: false, status: 'ARCHIVED' } });
      } else if (action === 'RESTORE' || action === 'ENABLE') {
        await prisma.resource.update({ where: { id: act.linkedEntityId }, data: { published: false, status: 'DRAFT' } });
      }
    } else if (act.linkedEntityType === 'Examination') {
      if (action === 'PUBLISH') await prisma.examination.update({ where: { id: act.linkedEntityId }, data: { status: 'PUBLISHED' } });
      else if (action === 'UNPUBLISH' || action === 'DRAFT' || action === 'SCHEDULE') {
        await prisma.examination.update({ where: { id: act.linkedEntityId }, data: { status: 'DRAFT' } });
      } else if (action === 'ARCHIVE' || action === 'DELETE' || action === 'DISABLE') {
        await prisma.examination.update({ where: { id: act.linkedEntityId }, data: { status: 'ARCHIVED' } });
      } else if (action === 'RESTORE' || action === 'ENABLE') {
        await prisma.examination.update({ where: { id: act.linkedEntityId }, data: { status: 'DRAFT' } });
      } else if (action === 'UPDATE') {
        await prisma.examination.update({
          where: { id: act.linkedEntityId },
          data: {
            title: act.title,
            description: act.description || act.title,
            ...(act.registrationOpenAt ? { registrationOpenAt: act.registrationOpenAt } : {}),
            ...(act.registrationCloseAt ? { registrationCloseAt: act.registrationCloseAt } : {}),
            ...(act.startDate ? { examDate: act.startDate } : {}),
          },
        });
      }
    }
  } catch {
    // Non-fatal if linked entity was already removed externally
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  // Apply due scheduled publications/unpublications cleanly on load
  await processScheduledActivityTransitions();

  const sp = req.nextUrl.searchParams;
  const view = sp.get('view');
  const activityId = sp.get('activityId');

  if (view === 'recycle-bin') {
    const items = await prisma.recycleBinItem.findMany({
      where: { restoredAt: null },
      orderBy: { deletedAt: 'desc' },
      take: 200,
    });
    return NextResponse.json({ items });
  }

  if (activityId) {
    const activity = await prisma.managedActivity.findUnique({
      where: { id: activityId },
      include: { history: { orderBy: { createdAt: 'desc' }, take: 80 } },
    });
    if (!activity) return NextResponse.json({ error: 'Activity not found.' }, { status: 404 });
    return NextResponse.json({ activity });
  }

  const q = (sp.get('q') || '').trim().toLowerCase();
  const category = (sp.get('category') || '').trim();
  const moduleName = (sp.get('moduleName') || '').trim();
  const status = (sp.get('status') || '').trim();
  const sessionFilter = (sp.get('academicSession') || '').trim();
  const regStatus = (sp.get('regStatus') || '').trim();

  const [allActivities, exams, recycleBinCount, publishedAnnouncements] = await Promise.all([
    prisma.managedActivity.findMany({
      where: { status: { not: 'DELETED' } },
      orderBy: { createdAt: 'desc' },
      take: 400,
    }),
    prisma.examination.findMany({ orderBy: { examDate: 'asc' } }),
    prisma.recycleBinItem.count({ where: { restoredAt: null } }),
    prisma.announcement.count({ where: { published: true } }),
  ]);

  const now = new Date();
  const sevenDaysMs = 7 * 24 * 3600 * 1000;

  const enriched = allActivities.map((act) => {
    const regWindow =
      act.registrationOpenAt || act.registrationCloseAt
        ? computeRegistrationWindow({
            registrationOpenAt: act.registrationOpenAt,
            registrationCloseAt: act.registrationCloseAt,
            lateRegistrationCloseAt: act.lateRegistrationCloseAt,
            allowLateRegistration: act.allowLateRegistration,
            now,
          })
        : null;
    const closingSoon = Boolean(
      regWindow?.isOpen &&
        regWindow.closesAt &&
        regWindow.closesAt.getTime() - now.getTime() <= sevenDaysMs &&
        regWindow.closesAt.getTime() > now.getTime()
    );
    return {
      ...act,
      registrationState: regWindow?.state || 'N/A',
      registrationMessage: regWindow?.message || null,
      registrationClosingSoon: closingSoon,
    };
  });

  // Dashboard KPIs
  const kpis = {
    totalActivities: allActivities.length,
    draftActivities: allActivities.filter((a) => a.status === 'DRAFT').length,
    scheduledActivities: allActivities.filter((a) => a.status === 'SCHEDULED').length,
    activeActivities: allActivities.filter((a) => a.status === 'PUBLISHED' && a.enabled).length,
    regOpen: enriched.filter((a) => a.registrationState === 'OPEN' || a.registrationState === 'LATE_OPEN').length,
    regClosingSoon: enriched.filter((a) => a.registrationClosingSoon).length,
    regClosed: enriched.filter((a) => a.registrationState === 'CLOSED').length,
    upcomingExams: exams.filter((e) => e.examDate.getTime() >= now.getTime() && e.status !== 'ARCHIVED').length,
    publishedAnnouncements,
    scheduledPublications: allActivities.filter((a) => a.status === 'SCHEDULED' && a.publicationAt).length,
    archivedItems: allActivities.filter((a) => a.status === 'ARCHIVED').length,
    disabledModules: allActivities.filter((a) => !a.enabled || a.status === 'DISABLED').length,
    recycleBinCount,
  };

  let filtered = enriched;
  if (q) {
    filtered = filtered.filter((a) =>
      [a.title, a.refCode, a.description, a.category, a.moduleName].some((v) =>
        String(v || '').toLowerCase().includes(q)
      )
    );
  }
  if (category) filtered = filtered.filter((a) => a.category === category);
  if (moduleName) filtered = filtered.filter((a) => a.moduleName === moduleName);
  if (status) filtered = filtered.filter((a) => a.status === status);
  if (sessionFilter) filtered = filtered.filter((a) => a.academicSession === sessionFilter);
  if (regStatus) filtered = filtered.filter((a) => a.registrationState === regStatus);

  // Also return live examination windows so Super Admin sees ALL existing exams directly
  const examSchedules = exams.map((e) => {
    const win = computeRegistrationWindow({
      registrationOpenAt: e.registrationOpenAt,
      registrationCloseAt: e.registrationCloseAt,
      now,
    });
    return {
      id: e.id,
      code: e.code,
      title: e.title,
      academicSession: e.academicSession,
      registrationOpenAt: e.registrationOpenAt,
      registrationCloseAt: e.registrationCloseAt,
      examDate: e.examDate,
      examStatus: e.status,
      displayStatus: deriveExamDisplayStatus(e, now),
      registrationState: win.state,
    };
  });

  return NextResponse.json({
    kpis,
    activities: filtered,
    examSchedules,
  });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const op = String(body.op || '').toUpperCase();

    // 1. GUIDED WIZARD CREATE (connects directly to existing modules!)
    if (op === 'CREATE_WIZARD') {
      const catKey = String(body.category || 'OTHER_ACTIVITY');
      const catMeta = CATEGORY_MAP.get(catKey);
      if (!catMeta) {
        return NextResponse.json({ error: 'Invalid creation category.' }, { status: 400 });
      }

      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      if (title.length < 3) {
        return NextResponse.json({ error: 'Activity title is required (minimum 3 characters).' }, { status: 400 });
      }

      const publishMode: 'DRAFT' | 'PUBLISH' | 'SCHEDULE' =
        body.publishMode === 'PUBLISH' ? 'PUBLISH' : body.publishMode === 'SCHEDULE' ? 'SCHEDULE' : 'DRAFT';

      const startDate = parseIstDateTime(body.startDate);
      const endDate = parseIstDateTime(body.endDate);
      const registrationOpenAt = parseIstDateTime(body.registrationOpenAt);
      const registrationCloseAt = parseIstDateTime(body.registrationCloseAt);
      const lateRegistrationCloseAt = parseIstDateTime(body.lateRegistrationCloseAt);
      const publicationAt = parseIstDateTime(body.publicationAt);
      const unpublishAt = parseIstDateTime(body.unpublishAt);
      const admitCardGenDate = parseIstDateTime(body.admitCardGenDate);
      const admitCardReleaseDate = parseIstDateTime(body.admitCardReleaseDate);
      const resultPublishDate = parseIstDateTime(body.resultPublishDate);
      const reportCardAvailDate = parseIstDateTime(body.reportCardAvailDate);

      const dateCheck = validateDateRanges({
        startDate,
        endDate,
        registrationOpenAt,
        registrationCloseAt,
        lateRegistrationCloseAt,
        publicationAt,
        unpublishAt,
      });
      if (!dateCheck.ok) {
        return NextResponse.json({ error: dateCheck.error }, { status: 400 });
      }
      if (publishMode === 'SCHEDULE' && !publicationAt) {
        return NextResponse.json({ error: 'Select a Publication Date & Time when scheduling publication.' }, { status: 400 });
      }

      const academicSession = String(body.academicSession || '2026-27').trim() || '2026-27';
      const applicableClasses = Array.isArray(body.applicableClasses)
        ? JSON.stringify(body.applicableClasses)
        : String(body.applicableClasses || '["4","5","6","7","8","9"]');
      const targetAudience = String(body.targetAudience || 'PUBLIC');
      const refCode = `ACT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const isPublishedNow = publishMode === 'PUBLISH';

      let linkedEntityType: string | null = null;
      let linkedEntityId: string | null = null;

      // Connect directly to existing modules — zero parallel/disconnected systems!
      if (catKey === 'EXAMINATION') {
        const rawCode = String(body.referenceCode || `IE-EX-${crypto.randomBytes(2).toString('hex').toUpperCase()}`).trim().toUpperCase();
        if (rawCode.length > 40) {
          return NextResponse.json({ error: 'Exam Code must be 40 characters or fewer (e.g. IE-EX-2027).' }, { status: 400 });
        }
        if (title.length > 160) {
          return NextResponse.json({ error: 'Exam Title must be 160 characters or fewer.' }, { status: 400 });
        }
        const examCode = rawCode;
        const fee = Math.max(0, Number(body.fee ?? 600));
        const totalMarks = Math.max(10, Number(body.totalMarks ?? 100));
        const durationMinutes = Math.max(10, Number(body.durationMinutes ?? 60));
        const examMode = ['OFFLINE', 'ONLINE', 'HYBRID'].includes(body.examMode) ? body.examMode : 'HYBRID';
        const uniqueSlug = `${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
        const regOpen = registrationOpenAt || new Date();
        const regClose = registrationCloseAt || new Date(Date.now() + 30 * 24 * 3600 * 1000);
        const exDate = startDate || new Date(regClose.getTime() + 15 * 24 * 3600 * 1000);

        const createdExam = await prisma.examination.create({
          data: {
            code: examCode,
            slug: uniqueSlug,
            title,
            shortTitle: title.slice(0, 32),
            description: description || title,
            academicSession,
            subject: String(body.subject || 'Scholastic Aptitude'),
            eligibleClasses: applicableClasses,
            fee,
            registrationOpenAt: regOpen,
            registrationCloseAt: regClose,
            examDate: exDate,
            examTimeSlot: `${body.activityStartTime || '10:00 AM'} - ${body.activityEndTime || '11:00 AM'} IST`,
            durationMinutes,
            totalMarks,
            totalQuestions: Math.max(5, Number(body.totalQuestions ?? 50)),
            examMode,
            guidelinesText: String(body.instructions || '').trim() || null,
            status: isPublishedNow ? 'PUBLISHED' : 'DRAFT',
          },
        });
        linkedEntityType = 'Examination';
        linkedEntityId = createdExam.id;
      } else if (catKey === 'ANNOUNCEMENT') {
        const slug = `${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
        const ann = await prisma.announcement.create({
          data: {
            title,
            slug,
            category: String(body.subCategory || 'EXAM'),
            summary: (description || title).slice(0, 220),
            content: description || title,
            important: Boolean(body.important),
            pinned: Boolean(body.pinned),
            published: isPublishedNow,
            publishedAt: isPublishedNow ? new Date() : publicationAt || new Date(),
          },
        });
        linkedEntityType = 'Announcement';
        linkedEntityId = ann.id;
      } else if (catKey === 'CMS_PAGE') {
        const slug = `${slugify(title)}-${crypto.randomBytes(2).toString('hex')}`;
        const pg = await prisma.cmsPage.create({
          data: {
            slug,
            title,
            subtitle: description.slice(0, 140) || null,
            content: description || title,
          },
        });
        linkedEntityType = 'CmsPage';
        linkedEntityId = pg.id;
      } else if (['STUDY_MATERIAL', 'SYLLABUS', 'QUESTION_PAPER'].includes(catKey)) {
        const resCat = catKey === 'SYLLABUS' ? 'Official Syllabus' : catKey === 'QUESTION_PAPER' ? 'Sample Question Papers' : 'Preparation Materials';
        const resource = await prisma.resource.create({
          data: {
            docCode: `DOC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
            title,
            category: String(body.subCategory || resCat),
            classLevel: String(body.classLevel || 'All Classes'),
            subject: String(body.subject || 'General'),
            academicSession,
            description: description || null,
            fileUrl: String(body.attachmentUrl || '#pending-upload'),
            fileName: String(body.attachmentName || `${slugify(title)}.pdf`),
            accessLevel: targetAudience === 'ALL_SCHOOLS' ? 'SCHOOLS' : targetAudience === 'ALL_STUDENTS' ? 'STUDENTS' : targetAudience === 'BOTH' ? 'BOTH' : 'PUBLIC',
            status: isPublishedNow ? 'PUBLISHED' : 'DRAFT',
            published: isPublishedNow,
            publishedAt: isPublishedNow ? new Date() : null,
            uploadedById: session.userId,
            uploadedByName: session.name || session.email,
          },
        });
        linkedEntityType = 'Resource';
        linkedEntityId = resource.id;
      }

      const activity = await prisma.managedActivity.create({
        data: {
          refCode,
          category: catKey,
          moduleName: catMeta.moduleName,
          linkedEntityType,
          linkedEntityId,
          title,
          description: description || null,
          academicSession,
          applicableClasses,
          targetAudience,
          timezone: 'Asia/Kolkata',
          startDate,
          endDate,
          registrationOpenAt,
          registrationCloseAt,
          lateRegistrationCloseAt,
          allowLateRegistration: Boolean(body.allowLateRegistration),
          publicationAt,
          unpublishAt,
          activityStartTime: String(body.activityStartTime || '').trim() || null,
          activityEndTime: String(body.activityEndTime || '').trim() || null,
          reportingTime: String(body.reportingTime || '').trim() || null,
          admitCardGenDate,
          admitCardReleaseDate,
          resultPublishDate,
          reportCardAvailDate,
          venueOrLink: String(body.venueOrLink || '').trim() || null,
          attachmentUrl: String(body.attachmentUrl || '').trim() || null,
          metadataJson: body.metadata ? JSON.stringify(body.metadata) : null,
          status: publishMode === 'PUBLISH' ? 'PUBLISHED' : publishMode === 'SCHEDULE' ? 'SCHEDULED' : 'DRAFT',
          enabled: true,
          published: isPublishedNow,
          publishedAt: isPublishedNow ? new Date() : null,
          remindersEnabled: Boolean(body.remindersEnabled),
          createdById: session.userId,
          createdByName: session.name || session.email,
          updatedById: session.userId,
          updatedByName: session.name || session.email,
          publishedByName: isPublishedNow ? session.name || session.email : null,
        },
      });

      await prisma.activityScheduleHistory.create({
        data: {
          activityId: activity.id,
          action: 'CREATED',
          previousStatus: null,
          newStatus: activity.status,
          newDatesJson: serializeDates(activity),
          reason: `Created via Global Create & Manage wizard (${catMeta.label}).`,
          actorId: session.userId,
          actorName: session.name || session.email,
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'GLOBAL_ACTIVITY_CREATED',
        entity: 'ManagedActivity',
        entityId: activity.id,
        details: { refCode, category: catKey, status: activity.status, linkedEntityType, linkedEntityId },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: true, activity });
    }

    // 2. EDIT / EXTEND DATES (preserves previous dates in audit history!)
    if (op === 'UPDATE_ACTIVITY' || op === 'EXTEND_DATES') {
      const id = String(body.id || '');
      const existing = await prisma.managedActivity.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Activity not found.' }, { status: 404 });

      const startDate = body.startDate !== undefined ? parseIstDateTime(body.startDate) : existing.startDate;
      const endDate = body.endDate !== undefined ? parseIstDateTime(body.endDate) : existing.endDate;
      const registrationOpenAt = body.registrationOpenAt !== undefined ? parseIstDateTime(body.registrationOpenAt) : existing.registrationOpenAt;
      const registrationCloseAt = body.registrationCloseAt !== undefined ? parseIstDateTime(body.registrationCloseAt) : existing.registrationCloseAt;
      const lateRegistrationCloseAt = body.lateRegistrationCloseAt !== undefined ? parseIstDateTime(body.lateRegistrationCloseAt) : existing.lateRegistrationCloseAt;
      const publicationAt = body.publicationAt !== undefined ? parseIstDateTime(body.publicationAt) : existing.publicationAt;
      const unpublishAt = body.unpublishAt !== undefined ? parseIstDateTime(body.unpublishAt) : existing.unpublishAt;

      const check = validateDateRanges({
        startDate,
        endDate,
        registrationOpenAt,
        registrationCloseAt,
        lateRegistrationCloseAt,
        publicationAt,
        unpublishAt,
      });
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

      const reason = String(body.reason || '').trim();
      if (op === 'EXTEND_DATES' && !reason) {
        return NextResponse.json({ error: 'Please provide a reason for extending/changing dates.' }, { status: 400 });
      }

      const prevDates = serializeDates(existing);
      const updated = await prisma.managedActivity.update({
        where: { id },
        data: {
          title: body.title !== undefined ? String(body.title).trim() || existing.title : existing.title,
          description: body.description !== undefined ? String(body.description).trim() || null : existing.description,
          startDate,
          endDate,
          registrationOpenAt,
          registrationCloseAt,
          lateRegistrationCloseAt,
          allowLateRegistration: body.allowLateRegistration !== undefined ? Boolean(body.allowLateRegistration) : existing.allowLateRegistration,
          publicationAt,
          unpublishAt,
          statusReason: reason || existing.statusReason,
          version: { increment: 1 },
          updatedById: session.userId,
          updatedByName: session.name || session.email,
        },
      });

      await syncLinkedModule(updated, 'UPDATE');

      await prisma.activityScheduleHistory.create({
        data: {
          activityId: id,
          action: op === 'EXTEND_DATES' ? 'DATES_EXTENDED' : 'UPDATED',
          previousStatus: existing.status,
          newStatus: updated.status,
          previousDatesJson: prevDates,
          newDatesJson: serializeDates(updated),
          reason: reason || 'Updated via Global Control.',
          actorId: session.userId,
          actorName: session.name || session.email,
          notifyAffected: Boolean(body.notifyAffected),
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: op === 'EXTEND_DATES' ? 'GLOBAL_ACTIVITY_DATES_EXTENDED' : 'GLOBAL_ACTIVITY_UPDATED',
        entity: 'ManagedActivity',
        entityId: id,
        details: { refCode: updated.refCode, reason },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: true, activity: updated });
    }

    // 3. SINGLE OR BULK LIFECYCLE ACTION (strictly separates Disable vs Unpublish vs Delete!)
    if (op === 'ACTION' || op === 'BULK_ACTION') {
      const action = String(body.action || '').toUpperCase() as
        | 'PUBLISH' | 'UNPUBLISH' | 'ENABLE' | 'DISABLE' | 'ARCHIVE' | 'RESTORE' | 'DRAFT' | 'SCHEDULE' | 'DELETE';
      const ids: string[] = op === 'BULK_ACTION'
        ? (Array.isArray(body.ids) ? body.ids.map(String) : [])
        : body.id ? [String(body.id)] : [];

      if (ids.length === 0) return NextResponse.json({ error: 'Select at least one item.' }, { status: 400 });
      const reason = String(body.reason || '').trim() || null;
      const now = new Date();
      let processed = 0;

      for (const id of ids) {
        const act = await prisma.managedActivity.findUnique({ where: { id } });
        if (!act) continue;
        const catMeta = CATEGORY_MAP.get(act.category);

        if (action === 'DELETE') {
          await prisma.recycleBinItem.create({
            data: {
              moduleName: act.moduleName,
              entityType: 'ManagedActivity',
              entityId: act.id,
              recordTitle: act.title,
              snapshotJson: JSON.stringify(act),
              deletionReason: reason || 'Moved to Recycle Bin by Super Admin',
              deletedById: session.userId,
              deletedByName: session.name || session.email,
              isCritical: Boolean(catMeta?.criticalEntity),
            },
          });
          await prisma.managedActivity.update({
            where: { id },
            data: { status: 'DELETED', published: false, enabled: false, deletedAt: now, deletedByName: session.name || session.email, statusReason: reason },
          });
          await syncLinkedModule(act, 'DELETE');
        } else {
          const patch: Record<string, unknown> = {
            updatedById: session.userId,
            updatedByName: session.name || session.email,
            statusReason: reason || act.statusReason,
          };
          if (action === 'PUBLISH') {
            patch.status = 'PUBLISHED'; patch.published = true; patch.enabled = true; patch.publishedAt = now; patch.publishedByName = session.name || session.email;
          } else if (action === 'UNPUBLISH') {
            patch.status = 'UNPUBLISHED'; patch.published = false; patch.unpublishedAt = now;
          } else if (action === 'ENABLE') {
            patch.enabled = true;
            if (act.status === 'DISABLED') patch.status = act.published ? 'PUBLISHED' : 'DRAFT';
          } else if (action === 'DISABLE') {
            patch.enabled = false; patch.status = 'DISABLED'; patch.disabledAt = now;
          } else if (action === 'ARCHIVE') {
            patch.status = 'ARCHIVED'; patch.published = false; patch.archivedAt = now;
          } else if (action === 'RESTORE') {
            patch.status = 'DRAFT'; patch.enabled = true; patch.archivedAt = null; patch.deletedAt = null;
          } else if (action === 'DRAFT') {
            patch.status = 'DRAFT'; patch.published = false;
          } else if (action === 'SCHEDULE') {
            patch.status = 'SCHEDULED'; patch.published = false;
          }

          await prisma.managedActivity.update({ where: { id }, data: patch });
          await syncLinkedModule(act, action);
        }

        await prisma.activityScheduleHistory.create({
          data: {
            activityId: id,
            action,
            previousStatus: act.status,
            newStatus: action === 'DELETE' ? 'DELETED' : action === 'ENABLE' ? (act.published ? 'PUBLISHED' : 'DRAFT') : action === 'DISABLE' ? 'DISABLED' : action === 'ARCHIVE' ? 'ARCHIVED' : action === 'UNPUBLISH' ? 'UNPUBLISHED' : action === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT',
            reason,
            actorId: session.userId,
            actorName: session.name || session.email,
          },
        });
        processed += 1;
      }

      await writeAuditLog({
        userId: session.userId,
        action: `GLOBAL_${op}_${action}`,
        entity: 'ManagedActivity',
        details: { count: processed, reason },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: true, processed });
    }

    // 4. RECYCLE BIN RESTORE
    if (op === 'RECYCLE_RESTORE') {
      const binId = String(body.binId || '');
      const item = await prisma.recycleBinItem.findUnique({ where: { id: binId } });
      if (!item) return NextResponse.json({ error: 'Deleted item not found.' }, { status: 404 });

      if (item.entityType === 'ManagedActivity') {
        const act = await prisma.managedActivity.findUnique({ where: { id: item.entityId } });
        if (act) {
          await prisma.managedActivity.update({
            where: { id: act.id },
            data: { status: 'DRAFT', enabled: true, published: false, deletedAt: null, statusReason: 'Restored from Recycle Bin' },
          });
          await syncLinkedModule(act, 'RESTORE');
          await prisma.activityScheduleHistory.create({
            data: {
              activityId: act.id,
              action: 'RESTORED',
              previousStatus: 'DELETED',
              newStatus: 'DRAFT',
              reason: 'Restored from Recycle Bin.',
              actorId: session.userId,
              actorName: session.name || session.email,
            },
          });
        }
      } else {
        const restored = await restoreUniversalRecycleItem(item);
        if (!restored.ok) {
          return NextResponse.json({ error: restored.error || 'Could not restore record.' }, { status: 400 });
        }
      }
      await prisma.recycleBinItem.update({ where: { id: binId }, data: { restoredAt: new Date() } });
      return NextResponse.json({ success: true });
    }

    // 5. RECYCLE BIN PERMANENT DELETE (strictly blocked on critical records!)
    if (op === 'RECYCLE_PERMANENT_DELETE') {
      if (body.confirmation !== 'PERMANENT_DELETE') {
        return NextResponse.json({ error: 'Type PERMANENT_DELETE to confirm.' }, { status: 400 });
      }
      const binId = String(body.binId || '');
      const item = await prisma.recycleBinItem.findUnique({ where: { id: binId } });
      if (!item) return NextResponse.json({ error: 'Item not found.' }, { status: 404 });
      if (item.entityType === 'NotificationTemplate') {
        return NextResponse.json(
          { error: 'System notification templates cannot be permanently deleted. Use Disable instead.' },
          { status: 403 }
        );
      }
      if (item.entityType === 'Examination') {
        const [regs, results, certs, admits, attempts] = await Promise.all([
          prisma.registration.count({ where: { examinationId: item.entityId } }),
          prisma.result.count({ where: { examinationId: item.entityId } }),
          prisma.certificate.count({ where: { examinationId: item.entityId } }),
          prisma.admitCard.count({ where: { examinationId: item.entityId } }),
          prisma.examAttempt.count({ where: { examinationId: item.entityId } }),
        ]);
        if (regs + results + certs + admits + attempts > 0) {
          return NextResponse.json(
            { error: 'Cannot permanently delete an examination that has student registrations, attempts, admit cards, results, or certificates. Keep it archived.' },
            { status: 403 }
          );
        }
        await prisma.examination.delete({ where: { id: item.entityId } }).catch(() => {});
      } else if (item.isCritical) {
        return NextResponse.json(
          { error: 'Critical examination/institutional records cannot be permanently deleted. Use Archive instead.' },
          { status: 403 }
        );
      }
      if (item.entityType === 'ManagedActivity') {
        await prisma.managedActivity.delete({ where: { id: item.entityId } }).catch(() => {});
      }
      await prisma.recycleBinItem.delete({ where: { id: binId } });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown operation.' }, { status: 400 });
  } catch (err) {
    console.error('Global control error:', err);
    return NextResponse.json({ error: 'Unable to perform global control operation.' }, { status: 500 });
  }
}
