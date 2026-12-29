import prisma from '@/lib/prisma';

export const ARCHIVE_SETTING_KEY = 'universal_archived_records';
export const DISABLED_SETTING_KEY = 'universal_disabled_records';
export const PROTECTED_CMS_SLUGS = new Set([
  'terms',
  'privacy',
  'refund-policy',
  'data-protection',
  'about',
  'contact',
]);

export type UniversalModuleKey =
  | 'announcements'
  | 'awards'
  | 'gallery'
  | 'faqs'
  | 'cms'
  | 'resources'
  | 'examinations'
  | 'notifications';

export const UNIVERSAL_MODULES: {
  key: UniversalModuleKey;
  label: string;
  entityType: string;
  isCritical: boolean;
  supportsDelete: boolean;
  supportsPublish: boolean;
  supportsDisable: boolean;
  supportsArchive: boolean;
}[] = [
  { key: 'announcements', label: 'Announcements & News', entityType: 'Announcement', isCritical: false, supportsDelete: true, supportsPublish: true, supportsDisable: true, supportsArchive: true },
  { key: 'awards', label: 'Awards & Hall of Fame', entityType: 'Award', isCritical: false, supportsDelete: true, supportsPublish: true, supportsDisable: true, supportsArchive: true },
  { key: 'gallery', label: 'Gallery Items', entityType: 'GalleryItem', isCritical: false, supportsDelete: true, supportsPublish: true, supportsDisable: true, supportsArchive: true },
  { key: 'faqs', label: 'FAQs', entityType: 'Faq', isCritical: false, supportsDelete: true, supportsPublish: true, supportsDisable: true, supportsArchive: true },
  { key: 'cms', label: 'Website CMS Pages', entityType: 'CmsPage', isCritical: false, supportsDelete: true, supportsPublish: false, supportsDisable: false, supportsArchive: true },
  { key: 'resources', label: 'Study Materials & PDFs', entityType: 'Resource', isCritical: false, supportsDelete: true, supportsPublish: true, supportsDisable: true, supportsArchive: true },
  { key: 'examinations', label: 'Examinations', entityType: 'Examination', isCritical: true, supportsDelete: true, supportsPublish: true, supportsDisable: true, supportsArchive: true },
  { key: 'notifications', label: 'Email & SMS Templates', entityType: 'NotificationTemplate', isCritical: true, supportsDelete: false, supportsPublish: false, supportsDisable: true, supportsArchive: false },
];

export async function readFlagMap(settingKey: string): Promise<Record<string, { reason?: string | null; at: string; by?: string }>> {
  const row = await prisma.systemSetting.findUnique({ where: { key: settingKey } });
  if (!row?.value) return {};
  try {
    const parsed = JSON.parse(row.value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function writeFlagMap(
  settingKey: string,
  map: Record<string, { reason?: string | null; at: string; by?: string }>,
  description: string
) {
  await prisma.systemSetting.upsert({
    where: { key: settingKey },
    update: { value: JSON.stringify(map), group: 'SYSTEM' },
    create: { key: settingKey, value: JSON.stringify(map), group: 'SYSTEM', description },
  });
}

export function flagKey(moduleKey: UniversalModuleKey, id: string) {
  return `${moduleKey}:${id}`;
}

/**
 * Safely restore a standalone record from RecycleBinItem snapshotJson while
 * preserving its original primary key ID and relationships.
 */
export async function restoreUniversalRecycleItem(item: {
  id: string;
  entityType: string;
  entityId: string;
  snapshotJson: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const snap = JSON.parse(item.snapshotJson || '{}');
    const archiveMap = await readFlagMap(ARCHIVE_SETTING_KEY);
    const disabledMap = await readFlagMap(DISABLED_SETTING_KEY);

    if (item.entityType === 'Announcement') {
      await prisma.announcement.upsert({
        where: { id: item.entityId },
        update: { published: false },
        create: {
          id: item.entityId,
          title: snap.title || 'Restored Announcement',
          slug: snap.slug || `restored-${Date.now().toString(36)}`,
          category: snap.category || 'GENERAL',
          summary: snap.summary || snap.title || 'Restored',
          content: snap.content || snap.summary || '',
          important: Boolean(snap.important),
          pinned: Boolean(snap.pinned),
          imageUrl: snap.imageUrl || null,
          published: false, // Always restore safely as Draft!
          publishedAt: snap.publishedAt ? new Date(snap.publishedAt) : new Date(),
        },
      });
      delete archiveMap[flagKey('announcements', item.entityId)];
      delete disabledMap[flagKey('announcements', item.entityId)];
    } else if (item.entityType === 'Award') {
      await prisma.award.upsert({
        where: { id: item.entityId },
        update: { approved: false },
        create: {
          id: item.entityId,
          title: snap.title || 'Restored Award',
          studentName: snap.studentName || 'Student',
          studentId: snap.studentId || null,
          schoolName: snap.schoolName || 'School',
          schoolId: snap.schoolId || null,
          classLevel: String(snap.classLevel || '8'),
          examinationId: snap.examinationId || null,
          examinationName: snap.examinationName || 'IEMO',
          category: snap.category || 'NATIONAL_TOPPER',
          rank: snap.rank || 'Rank 1',
          medal: snap.medal || null,
          academicSession: snap.academicSession || '2026-27',
          photoUrl: snap.photoUrl || null,
          achievementText: snap.achievementText || null,
          approved: false,
          featured: Boolean(snap.featured),
        },
      });
      delete archiveMap[flagKey('awards', item.entityId)];
      delete disabledMap[flagKey('awards', item.entityId)];
    } else if (item.entityType === 'GalleryItem') {
      await prisma.galleryItem.upsert({
        where: { id: item.entityId },
        update: { published: false },
        create: {
          id: item.entityId,
          title: snap.title || 'Restored Gallery Item',
          category: snap.category || 'CEREMONY',
          imageUrl: snap.imageUrl || '/images/gallery-ceremony.svg',
          caption: snap.caption || null,
          eventDate: snap.eventDate || null,
          published: false,
          sortOrder: Number(snap.sortOrder || 0),
        },
      });
      delete archiveMap[flagKey('gallery', item.entityId)];
      delete disabledMap[flagKey('gallery', item.entityId)];
    } else if (item.entityType === 'Faq') {
      await prisma.faq.upsert({
        where: { id: item.entityId },
        update: { published: false },
        create: {
          id: item.entityId,
          category: snap.category || 'General',
          question: snap.question || 'Restored Question',
          answer: snap.answer || '',
          sortOrder: Number(snap.sortOrder || 0),
          published: false,
        },
      });
      delete archiveMap[flagKey('faqs', item.entityId)];
      delete disabledMap[flagKey('faqs', item.entityId)];
    } else if (item.entityType === 'CmsPage') {
      await prisma.cmsPage.upsert({
        where: { id: item.entityId },
        update: {
          title: snap.title || 'Restored Page',
          subtitle: snap.subtitle || null,
          heroBadge: snap.heroBadge || null,
          content: snap.content || '',
          metaTitle: snap.metaTitle || null,
          metaDescription: snap.metaDescription || null,
        },
        create: {
          id: item.entityId,
          slug: snap.slug || `restored-${Date.now().toString(36)}`,
          title: snap.title || 'Restored Page',
          subtitle: snap.subtitle || null,
          heroBadge: snap.heroBadge || null,
          content: snap.content || '',
          metaTitle: snap.metaTitle || null,
          metaDescription: snap.metaDescription || null,
        },
      });
      delete archiveMap[flagKey('cms', item.entityId)];
    } else if (item.entityType === 'Resource') {
      await prisma.resource.update({
        where: { id: item.entityId },
        data: { status: 'DRAFT', published: false },
      });
      delete archiveMap[flagKey('resources', item.entityId)];
      delete disabledMap[flagKey('resources', item.entityId)];
    } else if (item.entityType === 'Examination') {
      await prisma.examination.update({
        where: { id: item.entityId },
        data: { status: 'DRAFT' },
      });
      delete archiveMap[flagKey('examinations', item.entityId)];
      delete disabledMap[flagKey('examinations', item.entityId)];
    } else {
      return { ok: false, error: `Unsupported entity type: ${item.entityType}` };
    }

    await writeFlagMap(ARCHIVE_SETTING_KEY, archiveMap, 'Universal archived record flags');
    await writeFlagMap(DISABLED_SETTING_KEY, disabledMap, 'Universal disabled record flags');
    return { ok: true };
  } catch (err) {
    console.error('Universal restore error:', err);
    return { ok: false, error: 'Could not restore record snapshot.' };
  }
}
