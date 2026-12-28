import { revalidatePath } from 'next/cache';
import { invalidateSiteConfigCache } from './site-config';
import { invalidateMaintenanceCache } from './maintenance';
import { bumpContentRevision } from './release';

const PUBLIC_CACHE_ENTITIES = new Set([
  'Examination',
  'Announcement',
  'School',
  'Award',
  'Faq',
  'Resource',
  'GalleryItem',
  'CmsPage',
  'SystemSetting',
  'AdSenseConfig',
  'AdSenseUnit',
  'MaintenanceConfig',
]);

const KEY_PATHS = [
  '/',
  '/assessments',
  '/schedule',
  '/syllabus',
  '/sample-papers',
  '/practice-papers',
  '/news',
  '/awards',
  '/hall-of-fame',
  '/faq',
  '/gallery',
  '/about',
  '/vision-mission',
  '/results',
  '/rankings',
  '/verify',
  '/contact',
  '/register/school',
  '/register/student',
  '/login',
  '/terms',
  '/privacy',
  '/ads.txt',
];

export function invalidatePublicWebsiteCache(entity?: string) {
  if (!entity || entity === 'SystemSetting') invalidateSiteConfigCache();
  if (!entity || entity === 'MaintenanceConfig' || entity === 'MaintenanceHistory') invalidateMaintenanceCache();
  if (entity && !PUBLIC_CACHE_ENTITIES.has(entity)) return false;
  bumpContentRevision(entity || 'ALL');
  try {
    revalidatePath('/', 'layout');
    for (const p of KEY_PATHS) {
      revalidatePath(p);
    }
    return true;
  } catch {
    // Non-blocking when invoked outside a Next.js request context (e.g. CLI scripts)
    return false;
  }
}

export function classifyAdminChange(action: string, entity: string): 'IMMEDIATE_LIVE' | 'CODE_DEPLOY' | 'CRITICAL_SECURITY' {
  const act = action.toUpperCase();
  if (
    act.includes('PASSWORD') ||
    act.includes('MFA') ||
    act.includes('ROLE') ||
    act.includes('PERMISSION') ||
    act.includes('LOCKDOWN') ||
    act.includes('IMPERSONATION') ||
    act.includes('AUTH_SETTINGS') ||
    act.includes('PAYMENT') ||
    act.includes('REFUND') ||
    act.includes('BLOCKED') ||
    act.includes('SUSPENDED')
  ) {
    return 'CRITICAL_SECURITY';
  }
  if (
    entity === 'DeploymentRecord' ||
    entity === 'BackupRecord' ||
    act.includes('DEPLOY') ||
    act.includes('MIGRATION') ||
    act.includes('GIT')
  ) {
    return 'CODE_DEPLOY';
  }
  return 'IMMEDIATE_LIVE';
}
