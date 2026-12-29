import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import { parseIstDateTime } from '@/lib/activity-scheduler';
import {
  ARCHIVE_SETTING_KEY,
  DISABLED_SETTING_KEY,
  PROTECTED_CMS_SLUGS,
  UNIVERSAL_MODULES,
  flagKey,
  readFlagMap,
  restoreUniversalRecycleItem,
  writeFlagMap,
  type UniversalModuleKey,
} from '@/lib/universal-recycle';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface NormalizedRecord {
  id: string;
  module: UniversalModuleKey;
  entityType: string;
  title: string;
  subtitle: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'UNPUBLISHED' | 'DISABLED' | 'ARCHIVED';
  published: boolean;
  enabled: boolean;
  archived: boolean;
  isCritical: boolean;
  isProtected?: boolean;
  previewPath?: string | null;
  scheduledFor?: string | null;
  updatedAt: string;
  raw: Record<string, unknown>;
}

function getModuleMeta(mod: string) {
  return UNIVERSAL_MODULES.find((m) => m.key === mod);
}

function safeSlug(base: string) {
  const s = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'item';
  return `${s}-${crypto.randomBytes(2).toString('hex')}`;
}

function computeStatus(opts: {
  published: boolean;
  enabled: boolean;
  archived: boolean;
  scheduledFor?: Date | null;
  nativeStatus?: string | null;
}): NormalizedRecord['status'] {
  if (opts.archived || opts.nativeStatus === 'ARCHIVED') return 'ARCHIVED';
  if (!opts.enabled) return 'DISABLED';
  if (!opts.published && opts.scheduledFor && opts.scheduledFor.getTime() > Date.now()) return 'SCHEDULED';
  if (opts.nativeStatus === 'DRAFT') return 'DRAFT';
  if (opts.published) return 'PUBLISHED';
  return 'UNPUBLISHED';
}

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const view = sp.get('view') || 'list';
  const modParam = (sp.get('module') || 'announcements') as UniversalModuleKey;
  const entityId = sp.get('id') || '';

  // Cross-module Central Lifecycle Dashboard Summary
  if (view === 'overview') {
    const [
      archiveMap,
      disabledMap,
      annCount, annPub,
      awardCount, awardPub,
      galCount, galPub,
      faqCount, faqPub,
      cmsCount,
      resCount, resPub, resDraft, resArch,
      exCount, exPub, exDraft, exArch,
      kbCount, kbPub,
      qCount, qActive,
      tplCount, tplActive,
      scheduledActs,
      recycleCount,
      recentAudits,
    ] = await Promise.all([
      readFlagMap(ARCHIVE_SETTING_KEY),
      readFlagMap(DISABLED_SETTING_KEY),
      prisma.announcement.count(), prisma.announcement.count({ where: { published: true } }),
      prisma.award.count(), prisma.award.count({ where: { approved: true } }),
      prisma.galleryItem.count(), prisma.galleryItem.count({ where: { published: true } }),
      prisma.faq.count(), prisma.faq.count({ where: { published: true } }),
      prisma.cmsPage.count(),
      prisma.resource.count(), prisma.resource.count({ where: { published: true } }), prisma.resource.count({ where: { status: 'DRAFT' } }), prisma.resource.count({ where: { status: 'ARCHIVED' } }),
      prisma.examination.count(), prisma.examination.count({ where: { status: 'PUBLISHED' } }), prisma.examination.count({ where: { status: 'DRAFT' } }), prisma.examination.count({ where: { status: 'ARCHIVED' } }),
      prisma.supportKnowledgeArticle.count(), prisma.supportKnowledgeArticle.count({ where: { approved: true } }),
      prisma.question.count(), prisma.question.count({ where: { isActive: true } }),
      prisma.notificationTemplate.count(), prisma.notificationTemplate.count({ where: { isActive: true } }),
      prisma.managedActivity.count({ where: { status: 'SCHEDULED' } }),
      prisma.recycleBinItem.count({ where: { restoredAt: null } }),
      prisma.auditLog.findMany({
        where: { action: { startsWith: 'UNIVERSAL_' } },
        include: { user: { select: { name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const total = annCount + awardCount + galCount + faqCount + cmsCount + resCount + exCount + kbCount + qCount + tplCount;
    const published = annPub + awardPub + galPub + faqPub + cmsCount + resPub + exPub + kbPub + qActive + tplActive;
    const draft = resDraft + exDraft;
    const archived = Object.keys(archiveMap).length + Math.max(0, resArch + exArch);
    const disabled = Object.keys(disabledMap).length + (qCount - qActive) + (tplCount - tplActive);
    const unpublished = Math.max(0, total - published - draft - scheduledActs);

    return NextResponse.json({
      overview: {
        total,
        published,
        draft,
        scheduled: scheduledActs,
        unpublished,
        disabled,
        archived,
        recentlyDeleted: recycleCount,
      },
      recentAudits,
    });
  }

  // Audit history for a specific record
  if (view === 'history' && entityId) {
    const meta = getModuleMeta(modParam);
    if (!meta) return NextResponse.json({ error: 'Invalid module.' }, { status: 400 });
    const logs = await prisma.auditLog.findMany({
      where: { entity: meta.entityType, entityId },
      include: { user: { select: { name: true, email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return NextResponse.json({ history: logs });
  }

  const meta = getModuleMeta(modParam);
  if (!meta) return NextResponse.json({ error: 'Invalid module.' }, { status: 400 });

  const q = (sp.get('q') || '').trim().toLowerCase();
  const statusFilter = (sp.get('status') || '').trim().toUpperCase();
  const page = Math.max(1, Number(sp.get('page') || 1));
  const limit = Math.min(100, Math.max(10, Number(sp.get('limit') || 30)));

  const [archiveMap, disabledMap, scheduledRows] = await Promise.all([
    readFlagMap(ARCHIVE_SETTING_KEY),
    readFlagMap(DISABLED_SETTING_KEY),
    prisma.managedActivity.findMany({
      where: { linkedEntityType: meta.entityType, status: 'SCHEDULED', publicationAt: { not: null } },
      select: { linkedEntityId: true, publicationAt: true },
    }),
  ]);
  const scheduledById = new Map<string, Date>();
  for (const s of scheduledRows) {
    if (s.linkedEntityId && s.publicationAt) scheduledById.set(s.linkedEntityId, s.publicationAt);
  }

  let records: NormalizedRecord[] = [];

  switch (modParam) {
    case 'announcements': {
      const rows = await prisma.announcement.findMany({ orderBy: [{ pinned: 'desc' }, { updatedAt: 'desc' }], take: 500 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('announcements', r.id)]);
        const enabled = !disabledMap[flagKey('announcements', r.id)];
        const sched = scheduledById.get(r.id) || null;
        return {
          id: r.id,
          module: 'announcements',
          entityType: 'Announcement',
          title: r.title,
          subtitle: `${r.category}${r.important ? ' • Important' : ''}${r.pinned ? ' • Pinned' : ''}`,
          status: computeStatus({ published: r.published, enabled, archived, scheduledFor: sched }),
          published: r.published,
          enabled,
          archived,
          isCritical: false,
          previewPath: `/news/${r.slug}`,
          scheduledFor: sched?.toISOString() || null,
          updatedAt: r.updatedAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'awards': {
      const rows = await prisma.award.findMany({ orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }], take: 500 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('awards', r.id)]);
        const enabled = !disabledMap[flagKey('awards', r.id)];
        return {
          id: r.id,
          module: 'awards',
          entityType: 'Award',
          title: `${r.studentName} — ${r.title}`,
          subtitle: `${r.rank} • ${r.schoolName} • Class ${r.classLevel}`,
          status: computeStatus({ published: r.approved, enabled, archived }),
          published: r.approved,
          enabled,
          archived,
          isCritical: false,
          previewPath: '/hall-of-fame',
          updatedAt: r.createdAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'gallery': {
      const rows = await prisma.galleryItem.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 500 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('gallery', r.id)]);
        const enabled = !disabledMap[flagKey('gallery', r.id)];
        return {
          id: r.id,
          module: 'gallery',
          entityType: 'GalleryItem',
          title: r.title,
          subtitle: `${r.category}${r.eventDate ? ` • ${r.eventDate}` : ''}`,
          status: computeStatus({ published: r.published, enabled, archived }),
          published: r.published,
          enabled,
          archived,
          isCritical: false,
          previewPath: '/gallery',
          updatedAt: r.createdAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'faqs': {
      const rows = await prisma.faq.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 500 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('faqs', r.id)]);
        const enabled = !disabledMap[flagKey('faqs', r.id)];
        return {
          id: r.id,
          module: 'faqs',
          entityType: 'Faq',
          title: r.question,
          subtitle: `${r.category} • Order ${r.sortOrder}`,
          status: computeStatus({ published: r.published, enabled, archived }),
          published: r.published,
          enabled,
          archived,
          isCritical: false,
          previewPath: '/faq',
          updatedAt: r.createdAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'cms': {
      const rows = await prisma.cmsPage.findMany({ orderBy: { slug: 'asc' }, take: 200 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('cms', r.id)]);
        const isProtected = PROTECTED_CMS_SLUGS.has(r.slug);
        return {
          id: r.id,
          module: 'cms',
          entityType: 'CmsPage',
          title: r.title,
          subtitle: `/${r.slug}${isProtected ? ' • Protected System/Policy Page' : ''}`,
          status: archived ? 'ARCHIVED' : 'PUBLISHED',
          published: !archived,
          enabled: !archived,
          archived,
          isCritical: isProtected,
          isProtected,
          previewPath: `/${r.slug}`,
          updatedAt: r.updatedAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'resources': {
      const rows = await prisma.resource.findMany({
        select: {
          id: true, docCode: true, title: true, category: true, classLevel: true, subject: true,
          academicSession: true, language: true, description: true, accessLevel: true, status: true, published: true,
          fileName: true, fileUrl: true, version: true, updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 400,
      });
      records = rows.map((r) => {
        const archived = r.status === 'ARCHIVED' || Boolean(archiveMap[flagKey('resources', r.id)]);
        const enabled = !disabledMap[flagKey('resources', r.id)];
        const sched = scheduledById.get(r.id) || null;
        return {
          id: r.id,
          module: 'resources',
          entityType: 'Resource',
          title: r.title,
          subtitle: `${r.category} • ${r.classLevel || 'All Classes'} • ${r.accessLevel} • v${r.version}`,
          status: computeStatus({ published: r.published, enabled, archived, scheduledFor: sched, nativeStatus: r.status }),
          published: r.published,
          enabled,
          archived,
          isCritical: false,
          previewPath: `/api/resources/${r.id}/file?inline=1`,
          scheduledFor: sched?.toISOString() || null,
          updatedAt: r.updatedAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'examinations': {
      const rows = await prisma.examination.findMany({
        select: {
          id: true, code: true, slug: true, title: true, shortTitle: true, description: true, academicSession: true, subject: true,
          fee: true, examMode: true, durationMinutes: true, totalMarks: true, totalQuestions: true,
          examDate: true, registrationOpenAt: true, registrationCloseAt: true, examTimeSlot: true,
          guidelinesText: true, status: true, updatedAt: true,
          _count: { select: { registrations: true, results: true, certificates: true } },
        },
        orderBy: { examDate: 'asc' },
        take: 200,
      });
      records = rows.map((r) => {
        const archived = r.status === 'ARCHIVED' || Boolean(archiveMap[flagKey('examinations', r.id)]);
        const enabled = !disabledMap[flagKey('examinations', r.id)];
        const sched = scheduledById.get(r.id) || null;
        return {
          id: r.id,
          module: 'examinations',
          entityType: 'Examination',
          title: r.title.length > 100 ? `${r.title.slice(0, 100)}…` : r.title,
          subtitle: `${r.code.length > 40 ? `${r.code.slice(0, 40)}…` : r.code} • ${r.academicSession} • ${r._count.registrations} regs, ${r._count.results} results`,
          status: computeStatus({ published: r.status === 'PUBLISHED', enabled, archived, scheduledFor: sched, nativeStatus: r.status }),
          published: r.status === 'PUBLISHED',
          enabled,
          archived,
          isCritical: true,
          previewPath: `/assessments/${r.slug}`,
          scheduledFor: sched?.toISOString() || null,
          updatedAt: r.updatedAt.toISOString(),
          raw: {
            ...r,
            examDate: r.examDate.toISOString().slice(0, 10),
            registrationOpenAt: r.registrationOpenAt.toISOString().slice(0, 10),
            registrationCloseAt: r.registrationCloseAt.toISOString().slice(0, 10),
          },
        };
      });
      break;
    }
    case 'knowledge': {
      const rows = await prisma.supportKnowledgeArticle.findMany({ orderBy: { updatedAt: 'desc' }, take: 300 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('knowledge', r.id)]);
        const enabled = !disabledMap[flagKey('knowledge', r.id)];
        return {
          id: r.id,
          module: 'knowledge',
          entityType: 'SupportKnowledgeArticle',
          title: r.title,
          subtitle: `${r.category} • ${r.language.toUpperCase()} • v${r.version}`,
          status: computeStatus({ published: r.approved, enabled, archived }),
          published: r.approved,
          enabled,
          archived,
          isCritical: false,
          updatedAt: r.updatedAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'questions': {
      const rows = await prisma.question.findMany({ orderBy: { updatedAt: 'desc' }, take: 400 });
      records = rows.map((r) => {
        const archived = Boolean(archiveMap[flagKey('questions', r.id)]);
        const enabled = r.isActive && !disabledMap[flagKey('questions', r.id)];
        return {
          id: r.id,
          module: 'questions',
          entityType: 'Question',
          title: r.questionText.length > 90 ? `${r.questionText.slice(0, 90)}…` : r.questionText,
          subtitle: `${r.subject} • Class ${r.classLevel} • ${r.topic} • ${r.difficulty}`,
          status: computeStatus({ published: enabled, enabled, archived }),
          published: enabled,
          enabled,
          archived,
          isCritical: false,
          updatedAt: r.updatedAt.toISOString(),
          raw: { ...r },
        };
      });
      break;
    }
    case 'notifications': {
      const rows = await prisma.notificationTemplate.findMany({ orderBy: { code: 'asc' }, take: 200 });
      records = rows.map((r) => ({
        id: r.id,
        module: 'notifications',
        entityType: 'NotificationTemplate',
        title: r.name,
        subtitle: `${r.code} • ${r.channel}`,
        status: r.isActive ? 'PUBLISHED' : 'DISABLED',
        published: r.isActive,
        enabled: r.isActive,
        archived: false,
        isCritical: true,
        updatedAt: r.updatedAt.toISOString(),
        raw: { ...r },
      }));
      break;
    }
  }

  const summary = {
    total: records.length,
    published: records.filter((r) => r.status === 'PUBLISHED').length,
    draft: records.filter((r) => r.status === 'DRAFT').length,
    scheduled: records.filter((r) => r.status === 'SCHEDULED').length,
    unpublished: records.filter((r) => r.status === 'UNPUBLISHED').length,
    disabled: records.filter((r) => r.status === 'DISABLED').length,
    archived: records.filter((r) => r.status === 'ARCHIVED').length,
  };

  if (q) {
    records = records.filter((r) => `${r.title} ${r.subtitle} ${r.id}`.toLowerCase().includes(q));
  }
  if (statusFilter) {
    records = records.filter((r) => r.status === statusFilter);
  }

  const totalFiltered = records.length;
  const start = (page - 1) * limit;
  const items = records.slice(start, start + limit);

  return NextResponse.json({
    module: meta,
    modules: UNIVERSAL_MODULES,
    summary,
    items,
    pagination: { page, limit, total: totalFiltered, pages: Math.max(1, Math.ceil(totalFiltered / limit)) },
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

    if (op === 'RECYCLE_RESTORE') {
      const binId = String(body.binId || '');
      const bin = await prisma.recycleBinItem.findUnique({ where: { id: binId } });
      if (!bin) return NextResponse.json({ error: 'Deleted item not found.' }, { status: 404 });
      const res = await restoreUniversalRecycleItem(bin);
      if (!res.ok) return NextResponse.json({ error: res.error || 'Restore failed.' }, { status: 400 });
      await prisma.recycleBinItem.update({ where: { id: binId }, data: { restoredAt: new Date() } });
      await writeAuditLog({
        userId: session.userId,
        action: 'UNIVERSAL_RECYCLE_RESTORED',
        entity: bin.entityType,
        entityId: bin.entityId,
        details: { recordTitle: bin.recordTitle, moduleName: bin.moduleName },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true });
    }

    const modKey = String(body.module || '') as UniversalModuleKey;
    const meta = getModuleMeta(modKey);
    if (!meta) return NextResponse.json({ error: 'Invalid module.' }, { status: 400 });

    const reason = String(body.reason || '').trim() || null;
    const ids: string[] = Array.isArray(body.ids)
      ? body.ids.map(String).filter(Boolean)
      : body.id
        ? [String(body.id)]
        : [];
    if (ids.length === 0) return NextResponse.json({ error: 'Select at least one record.' }, { status: 400 });

    const action = op.replace(/^BULK_/, '') as
      | 'EDIT' | 'DRAFT' | 'PUBLISH' | 'UNPUBLISH' | 'ENABLE' | 'DISABLE' | 'ARCHIVE' | 'RESTORE' | 'DELETE' | 'DUPLICATE' | 'SCHEDULE';

    const allowed = new Set(['EDIT', 'DRAFT', 'PUBLISH', 'UNPUBLISH', 'ENABLE', 'DISABLE', 'ARCHIVE', 'RESTORE', 'DELETE', 'DUPLICATE', 'SCHEDULE']);
    if (!allowed.has(action)) return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });

    if (action === 'DELETE' && !meta.supportsDelete) {
      return NextResponse.json({ error: `Deletion is restricted for ${meta.label}. Use Disable instead.` }, { status: 403 });
    }
    if (action === 'DUPLICATE' && !meta.supportsDuplicate) {
      return NextResponse.json({ error: `Duplicate is not supported for ${meta.label}.` }, { status: 400 });
    }
    if (action === 'SCHEDULE') {
      const pubDate = parseIstDateTime(body.publicationAt);
      if (!pubDate || pubDate.getTime() <= Date.now()) {
        return NextResponse.json({ error: 'Select a valid future Publication Date & Time (IST).' }, { status: 400 });
      }
    }

    const [archiveMap, disabledMap] = await Promise.all([
      readFlagMap(ARCHIVE_SETTING_KEY),
      readFlagMap(DISABLED_SETTING_KEY),
    ]);

    const nowIso = new Date().toISOString();
    const actor = session.name || session.email;
    let processed = 0;
    const skipped: string[] = [];
    const failed: { id: string; error: string }[] = [];

    for (const id of ids) {
      try {
        const fk = flagKey(modKey, id);

        if (action === 'SCHEDULE') {
          const pubDate = parseIstDateTime(body.publicationAt)!;
          let title = `${meta.label} item`;
          if (modKey === 'announcements') {
            const r = await prisma.announcement.findUnique({ where: { id } });
            if (!r) continue;
            title = r.title;
            await prisma.announcement.update({ where: { id }, data: { published: false } });
          } else if (modKey === 'resources') {
            const r = await prisma.resource.findUnique({ where: { id }, select: { title: true } });
            if (!r) continue;
            title = r.title;
            await prisma.resource.update({ where: { id }, data: { status: 'DRAFT', published: false } });
          } else if (modKey === 'examinations') {
            const r = await prisma.examination.findUnique({ where: { id }, select: { title: true } });
            if (!r) continue;
            title = r.title;
            await prisma.examination.update({ where: { id }, data: { status: 'DRAFT' } });
          } else {
            skipped.push(id);
            continue;
          }

          const existingAct = await prisma.managedActivity.findFirst({
            where: { linkedEntityType: meta.entityType, linkedEntityId: id },
          });
          if (existingAct) {
            await prisma.managedActivity.update({
              where: { id: existingAct.id },
              data: { status: 'SCHEDULED', published: false, publicationAt: pubDate, updatedById: session.userId, updatedByName: actor, statusReason: reason },
            });
          } else {
            await prisma.managedActivity.create({
              data: {
                refCode: `SCH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
                category: modKey === 'examinations' ? 'EXAMINATION' : modKey === 'resources' ? 'STUDY_MATERIAL' : 'ANNOUNCEMENT',
                moduleName: meta.entityType,
                linkedEntityType: meta.entityType,
                linkedEntityId: id,
                title: title.slice(0, 140),
                publicationAt: pubDate,
                timezone: 'Asia/Kolkata',
                status: 'SCHEDULED',
                enabled: true,
                published: false,
                createdById: session.userId,
                createdByName: actor,
                updatedById: session.userId,
                updatedByName: actor,
              },
            });
          }
          await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_SCHEDULED', entity: meta.entityType, entityId: id, newValues: { publicationAt: pubDate.toISOString(), reason }, ipAddress: ip, userAgent: ua });
          processed += 1;
          continue;
        }

        if (modKey === 'announcements') {
          const rec = await prisma.announcement.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.announcement.create({ data: { title: `${rec.title} (Copy)`, slug: safeSlug(rec.slug), category: rec.category, summary: rec.summary, content: rec.content, important: rec.important, pinned: false, imageUrl: rec.imageUrl, published: false } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.announcement.update({ where: { id }, data: { title: String(d.title ?? rec.title).trim() || rec.title, category: String(d.category ?? rec.category), summary: String(d.summary ?? rec.summary).trim() || rec.summary, content: String(d.content ?? rec.content), important: d.important !== undefined ? Boolean(d.important) : rec.important, pinned: d.pinned !== undefined ? Boolean(d.pinned) : rec.pinned, imageUrl: d.imageUrl !== undefined ? (String(d.imageUrl).trim() || null) : rec.imageUrl } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title, summary: rec.summary }, newValues: { title: updated.title, summary: updated.summary }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: rec.title, snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.announcement.delete({ where: { id } });
            delete archiveMap[fk]; delete disabledMap[fk];
          } else if (action === 'PUBLISH') { await prisma.announcement.update({ where: { id }, data: { published: true, publishedAt: new Date() } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.announcement.update({ where: { id }, data: { published: false } }); }
          else if (action === 'DISABLE') { await prisma.announcement.update({ where: { id }, data: { published: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.announcement.update({ where: { id }, data: { published: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { delete archiveMap[fk]; delete disabledMap[fk]; await prisma.announcement.update({ where: { id }, data: { published: false } }); }
        } else if (modKey === 'awards') {
          const rec = await prisma.award.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.award.create({ data: { title: `${rec.title} (Copy)`, studentName: rec.studentName, schoolName: rec.schoolName, classLevel: rec.classLevel, examinationName: rec.examinationName, category: rec.category, rank: rec.rank, medal: rec.medal, academicSession: rec.academicSession, achievementText: rec.achievementText, approved: false, featured: false } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.award.update({ where: { id }, data: { title: String(d.title ?? rec.title).trim() || rec.title, studentName: String(d.studentName ?? rec.studentName).trim() || rec.studentName, schoolName: String(d.schoolName ?? rec.schoolName).trim() || rec.schoolName, rank: String(d.rank ?? rec.rank), classLevel: String(d.classLevel ?? rec.classLevel), examinationName: String(d.examinationName ?? rec.examinationName), medal: d.medal !== undefined ? (String(d.medal) || null) : rec.medal, achievementText: d.achievementText !== undefined ? (String(d.achievementText) || null) : rec.achievementText, featured: d.featured !== undefined ? Boolean(d.featured) : rec.featured } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title, studentName: rec.studentName }, newValues: { title: updated.title, studentName: updated.studentName }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: `${rec.studentName} — ${rec.title}`, snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.award.delete({ where: { id } });
            delete archiveMap[fk]; delete disabledMap[fk];
          } else if (action === 'PUBLISH') { await prisma.award.update({ where: { id }, data: { approved: true } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.award.update({ where: { id }, data: { approved: false } }); }
          else if (action === 'DISABLE') { await prisma.award.update({ where: { id }, data: { approved: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.award.update({ where: { id }, data: { approved: false, featured: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { delete archiveMap[fk]; delete disabledMap[fk]; await prisma.award.update({ where: { id }, data: { approved: false } }); }
        } else if (modKey === 'gallery') {
          const rec = await prisma.galleryItem.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.galleryItem.create({ data: { title: `${rec.title} (Copy)`, category: rec.category, imageUrl: rec.imageUrl, caption: rec.caption, eventDate: rec.eventDate, sortOrder: rec.sortOrder + 1, published: false } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.galleryItem.update({ where: { id }, data: { title: String(d.title ?? rec.title).trim() || rec.title, category: String(d.category ?? rec.category), imageUrl: String(d.imageUrl ?? rec.imageUrl).trim() || rec.imageUrl, caption: d.caption !== undefined ? (String(d.caption) || null) : rec.caption, eventDate: d.eventDate !== undefined ? (String(d.eventDate) || null) : rec.eventDate, sortOrder: d.sortOrder !== undefined ? Number(d.sortOrder || 0) : rec.sortOrder } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title }, newValues: { title: updated.title }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: rec.title, snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.galleryItem.delete({ where: { id } });
            delete archiveMap[fk]; delete disabledMap[fk];
          } else if (action === 'PUBLISH') { await prisma.galleryItem.update({ where: { id }, data: { published: true } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.galleryItem.update({ where: { id }, data: { published: false } }); }
          else if (action === 'DISABLE') { await prisma.galleryItem.update({ where: { id }, data: { published: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.galleryItem.update({ where: { id }, data: { published: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { delete archiveMap[fk]; delete disabledMap[fk]; await prisma.galleryItem.update({ where: { id }, data: { published: false } }); }
        } else if (modKey === 'faqs') {
          const rec = await prisma.faq.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.faq.create({ data: { category: rec.category, question: `${rec.question} (Copy)`, answer: rec.answer, sortOrder: rec.sortOrder + 1, published: false } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.faq.update({ where: { id }, data: { category: String(d.category ?? rec.category).trim() || rec.category, question: String(d.question ?? rec.question).trim() || rec.question, answer: String(d.answer ?? rec.answer).trim() || rec.answer, sortOrder: d.sortOrder !== undefined ? Number(d.sortOrder || 0) : rec.sortOrder } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { question: rec.question }, newValues: { question: updated.question }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: rec.question, snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.faq.delete({ where: { id } });
            delete archiveMap[fk]; delete disabledMap[fk];
          } else if (action === 'PUBLISH') { await prisma.faq.update({ where: { id }, data: { published: true } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.faq.update({ where: { id }, data: { published: false } }); }
          else if (action === 'DISABLE') { await prisma.faq.update({ where: { id }, data: { published: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.faq.update({ where: { id }, data: { published: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { delete archiveMap[fk]; delete disabledMap[fk]; await prisma.faq.update({ where: { id }, data: { published: false } }); }
        } else if (modKey === 'cms') {
          const rec = await prisma.cmsPage.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.cmsPage.create({ data: { slug: safeSlug(rec.slug), title: `${rec.title} (Copy)`, subtitle: rec.subtitle, heroBadge: rec.heroBadge, content: rec.content, metaTitle: rec.metaTitle, metaDescription: rec.metaDescription } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.cmsPage.update({ where: { id }, data: { title: String(d.title ?? rec.title).trim() || rec.title, subtitle: d.subtitle !== undefined ? (String(d.subtitle) || null) : rec.subtitle, content: String(d.content ?? rec.content), metaTitle: d.metaTitle !== undefined ? (String(d.metaTitle) || null) : rec.metaTitle, metaDescription: d.metaDescription !== undefined ? (String(d.metaDescription) || null) : rec.metaDescription } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title }, newValues: { title: updated.title }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            if (PROTECTED_CMS_SLUGS.has(rec.slug)) { skipped.push(`${rec.title} (protected legal/core page)`); continue; }
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: `${rec.title} (/${rec.slug})`, snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.cmsPage.delete({ where: { id } });
            delete archiveMap[fk];
          } else if (action === 'ARCHIVE') { archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { delete archiveMap[fk]; }
        } else if (modKey === 'resources') {
          const rec = await prisma.resource.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            const copy = await prisma.resource.create({ data: { docCode: `DOC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, title: `${rec.title} (Copy)`, category: rec.category, classLevel: rec.classLevel, subject: rec.subject, academicSession: rec.academicSession, language: rec.language, fileUrl: rec.fileUrl, fileData: rec.fileData, fileName: rec.fileName, fileSize: rec.fileSize, mimeType: rec.mimeType, description: rec.description, accessLevel: rec.accessLevel, status: 'DRAFT', published: false, version: 1, uploadedById: session.userId, uploadedByName: actor } });
            await prisma.resource.update({ where: { id: copy.id }, data: { fileUrl: `/api/resources/${copy.id}/file` } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.resource.update({ where: { id }, data: { title: String(d.title ?? rec.title).trim().slice(0, 200) || rec.title, category: String(d.category ?? rec.category), classLevel: d.classLevel !== undefined ? String(d.classLevel) : rec.classLevel, subject: d.subject !== undefined ? String(d.subject) : rec.subject, description: d.description !== undefined ? (String(d.description) || null) : rec.description, accessLevel: String(d.accessLevel ?? rec.accessLevel) } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title, accessLevel: rec.accessLevel }, newValues: { title: updated.title, accessLevel: updated.accessLevel }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            const { fileData: _fd, ...safeSnap } = rec;
            void _fd;
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: rec.title, snapshotJson: JSON.stringify(safeSnap), deletionReason: reason || 'Soft-deleted to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.resource.update({ where: { id }, data: { status: 'ARCHIVED', published: false } });
            archiveMap[fk] = { reason, at: nowIso, by: actor };
          } else if (action === 'PUBLISH') { await prisma.resource.update({ where: { id }, data: { status: 'PUBLISHED', published: true, publishedAt: new Date() } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.resource.update({ where: { id }, data: { status: 'DRAFT', published: false } }); }
          else if (action === 'DISABLE') { await prisma.resource.update({ where: { id }, data: { published: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.resource.update({ where: { id }, data: { status: 'ARCHIVED', published: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { await prisma.resource.update({ where: { id }, data: { status: 'DRAFT', published: false } }); delete archiveMap[fk]; delete disabledMap[fk]; }
        } else if (modKey === 'examinations') {
          const rec = await prisma.examination.findUnique({
            where: { id },
            select: {
              id: true, code: true, slug: true, title: true, shortTitle: true, description: true, status: true, academicSession: true,
              fee: true, subject: true, eligibleClasses: true, examMode: true, durationMinutes: true, totalMarks: true, totalQuestions: true,
              examDate: true, registrationOpenAt: true, registrationCloseAt: true, examTimeSlot: true, guidelinesText: true,
              _count: { select: { registrations: true, results: true, certificates: true, admitCards: true, attempts: true } },
            },
          });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            const newCode = `IE-EX-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
            await prisma.examination.create({ data: { code: newCode, slug: safeSlug(rec.title), title: `${rec.title.slice(0, 140)} (Copy)`, shortTitle: newCode, description: rec.description, academicSession: rec.academicSession, subject: rec.subject, eligibleClasses: rec.eligibleClasses, fee: rec.fee, examMode: rec.examMode, durationMinutes: rec.durationMinutes, totalMarks: rec.totalMarks, totalQuestions: rec.totalQuestions, examDate: rec.examDate, registrationOpenAt: rec.registrationOpenAt, registrationCloseAt: rec.registrationCloseAt, examTimeSlot: rec.examTimeSlot, guidelinesText: rec.guidelinesText, status: 'DRAFT' } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const nextCode = d.code !== undefined ? String(d.code).trim().toUpperCase().slice(0, 40) : rec.code;
            const updated = await prisma.examination.update({
              where: { id },
              data: {
                code: nextCode || rec.code,
                title: String(d.title ?? rec.title).trim().slice(0, 160) || rec.title,
                shortTitle: String(d.shortTitle ?? rec.shortTitle).trim().toUpperCase().slice(0, 40) || rec.shortTitle,
                subject: String(d.subject ?? rec.subject),
                description: d.description !== undefined ? String(d.description) : rec.description,
                fee: d.fee !== undefined ? Math.max(0, Number(d.fee)) : rec.fee,
                examMode: d.examMode ? String(d.examMode) : rec.examMode,
                durationMinutes: d.durationMinutes !== undefined ? Math.max(5, Number(d.durationMinutes)) : rec.durationMinutes,
                totalMarks: d.totalMarks !== undefined ? Math.max(1, Number(d.totalMarks)) : rec.totalMarks,
                totalQuestions: d.totalQuestions !== undefined ? Math.max(1, Number(d.totalQuestions)) : rec.totalQuestions,
                examDate: d.examDate ? (parseIstDateTime(d.examDate) || rec.examDate) : rec.examDate,
                registrationOpenAt: d.registrationOpenAt ? (parseIstDateTime(d.registrationOpenAt) || rec.registrationOpenAt) : rec.registrationOpenAt,
                registrationCloseAt: d.registrationCloseAt ? (parseIstDateTime(d.registrationCloseAt) || rec.registrationCloseAt) : rec.registrationCloseAt,
                examTimeSlot: d.examTimeSlot !== undefined ? String(d.examTimeSlot) : rec.examTimeSlot,
                guidelinesText: d.guidelinesText !== undefined ? (String(d.guidelinesText) || null) : rec.guidelinesText,
              },
            });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title, fee: rec.fee, status: rec.status }, newValues: { title: updated.title, fee: updated.fee, status: updated.status }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            const linkedCount = rec._count.registrations + rec._count.results + rec._count.certificates + rec._count.admitCards + rec._count.attempts;
            const hasLinkedData = linkedCount > 0;
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: `${rec.title.slice(0, 80)} (${rec.code.slice(0, 32)})`, snapshotJson: JSON.stringify(rec), deletionReason: reason || (hasLinkedData ? 'Archived via Recycle Bin (has student/exam data)' : 'Empty exam moved to Recycle Bin (safe to permanently delete)'), deletedById: session.userId, deletedByName: actor, isCritical: hasLinkedData } });
            await prisma.examination.update({ where: { id }, data: { status: 'ARCHIVED' } });
            archiveMap[fk] = { reason, at: nowIso, by: actor };
          } else if (action === 'PUBLISH') { await prisma.examination.update({ where: { id }, data: { status: 'PUBLISHED' } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.examination.update({ where: { id }, data: { status: 'DRAFT' } }); }
          else if (action === 'DISABLE') { disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.examination.update({ where: { id }, data: { status: 'ARCHIVED' } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { await prisma.examination.update({ where: { id }, data: { status: 'DRAFT' } }); delete archiveMap[fk]; delete disabledMap[fk]; }
        } else if (modKey === 'knowledge') {
          const rec = await prisma.supportKnowledgeArticle.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.supportKnowledgeArticle.create({ data: { slug: safeSlug(rec.slug), category: rec.category, title: `${rec.title} (Copy)`, content: rec.content, keywords: rec.keywords, language: rec.language, approved: false, sourceType: 'ADMIN', createdBy: actor } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.supportKnowledgeArticle.update({ where: { id }, data: { category: String(d.category ?? rec.category), title: String(d.title ?? rec.title).trim() || rec.title, content: String(d.content ?? rec.content), keywords: String(d.keywords ?? rec.keywords), language: String(d.language ?? rec.language), version: { increment: 1 }, updatedBy: actor } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { title: rec.title }, newValues: { title: updated.title }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: rec.title, snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.supportKnowledgeArticle.delete({ where: { id } });
            delete archiveMap[fk]; delete disabledMap[fk];
          } else if (action === 'PUBLISH') { await prisma.supportKnowledgeArticle.update({ where: { id }, data: { approved: true } }); delete archiveMap[fk]; delete disabledMap[fk]; }
          else if (action === 'UNPUBLISH' || action === 'DRAFT') { await prisma.supportKnowledgeArticle.update({ where: { id }, data: { approved: false } }); }
          else if (action === 'DISABLE') { await prisma.supportKnowledgeArticle.update({ where: { id }, data: { approved: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.supportKnowledgeArticle.update({ where: { id }, data: { approved: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { delete archiveMap[fk]; delete disabledMap[fk]; await prisma.supportKnowledgeArticle.update({ where: { id }, data: { approved: false } }); }
        } else if (modKey === 'questions') {
          const rec = await prisma.question.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'DUPLICATE') {
            await prisma.question.create({ data: { subject: rec.subject, classLevel: rec.classLevel, topic: rec.topic, difficulty: rec.difficulty, questionText: `${rec.questionText} (Copy)`, options: rec.options, correctOption: rec.correctOption, explanation: rec.explanation, marks: rec.marks, negativeMarks: rec.negativeMarks, isActive: false, createdById: session.userId } });
          } else if (action === 'EDIT') {
            const d = body.data || {};
            const opts = Array.isArray(d.options) ? JSON.stringify(d.options) : (typeof d.options === 'string' ? d.options : rec.options);
            const updated = await prisma.question.update({ where: { id }, data: { subject: String(d.subject ?? rec.subject), classLevel: String(d.classLevel ?? rec.classLevel), topic: String(d.topic ?? rec.topic), difficulty: String(d.difficulty ?? rec.difficulty), questionText: String(d.questionText ?? rec.questionText), options: opts, correctOption: d.correctOption !== undefined ? Number(d.correctOption) : rec.correctOption, explanation: d.explanation !== undefined ? (String(d.explanation) || null) : rec.explanation, marks: d.marks !== undefined ? Number(d.marks) : rec.marks } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { topic: rec.topic }, newValues: { topic: updated.topic }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'DELETE') {
            await prisma.recycleBinItem.create({ data: { moduleName: meta.label, entityType: meta.entityType, entityId: id, recordTitle: rec.questionText.slice(0, 80), snapshotJson: JSON.stringify(rec), deletionReason: reason || 'Moved to Recycle Bin', deletedById: session.userId, deletedByName: actor, isCritical: false } });
            await prisma.question.delete({ where: { id } });
            delete archiveMap[fk]; delete disabledMap[fk];
          } else if (action === 'DISABLE') { await prisma.question.update({ where: { id }, data: { isActive: false } }); disabledMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'ENABLE') { await prisma.question.update({ where: { id }, data: { isActive: true } }); delete disabledMap[fk]; }
          else if (action === 'ARCHIVE') { await prisma.question.update({ where: { id }, data: { isActive: false } }); archiveMap[fk] = { reason, at: nowIso, by: actor }; }
          else if (action === 'RESTORE') { await prisma.question.update({ where: { id }, data: { isActive: true } }); delete archiveMap[fk]; delete disabledMap[fk]; }
        } else if (modKey === 'notifications') {
          const rec = await prisma.notificationTemplate.findUnique({ where: { id } });
          if (!rec) continue;
          if (action === 'EDIT') {
            const d = body.data || {};
            const updated = await prisma.notificationTemplate.update({ where: { id }, data: { name: String(d.name ?? rec.name).trim() || rec.name, subject: d.subject !== undefined ? (String(d.subject) || null) : rec.subject, body: String(d.body ?? rec.body) } });
            await writeAuditLog({ userId: session.userId, action: 'UNIVERSAL_EDIT', entity: meta.entityType, entityId: id, previousValues: { name: rec.name }, newValues: { name: updated.name }, details: { reason }, ipAddress: ip, userAgent: ua });
          } else if (action === 'ENABLE') { await prisma.notificationTemplate.update({ where: { id }, data: { isActive: true } }); }
          else if (action === 'DISABLE') { await prisma.notificationTemplate.update({ where: { id }, data: { isActive: false } }); }
        }

        if (action !== 'EDIT') {
          await writeAuditLog({ userId: session.userId, action: `UNIVERSAL_${action}`, entity: meta.entityType, entityId: id, details: { module: modKey, reason }, status: 'SUCCESS', ipAddress: ip, userAgent: ua });
        }
        processed += 1;
      } catch (rowErr) {
        failed.push({ id, error: rowErr instanceof Error ? rowErr.message : 'Operation failed' });
      }
    }

    await writeFlagMap(ARCHIVE_SETTING_KEY, archiveMap, 'Universal archived record flags');
    await writeFlagMap(DISABLED_SETTING_KEY, disabledMap, 'Universal disabled record flags');

    return NextResponse.json({
      success: true,
      processed,
      skipped,
      failed,
      ...(skipped.length > 0 ? { warning: `Skipped protected item(s): ${skipped.join(', ')}` } : {}),
    });
  } catch (err) {
    console.error('Universal control error:', err);
    return NextResponse.json({ error: 'Unable to execute management action.' }, { status: 500 });
  }
}
