import prisma from './prisma';

export const PROHIBITED_AD_PATH_PREFIXES = [
  '/admin',
  '/school',
  '/student',
  '/exam',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/change-password',
  '/setup',
  '/verify',
];

export const ELIGIBLE_AD_PAGES = [
  { key: 'home', label: 'Homepage', path: '/' },
  { key: 'assessments', label: 'Assessments Listing', path: '/assessments' },
  { key: 'schedule', label: 'Examination Schedule', path: '/schedule' },
  { key: 'syllabus', label: 'Syllabus & Guides', path: '/syllabus' },
  { key: 'sample-papers', label: 'Sample Papers', path: '/sample-papers' },
  { key: 'practice-papers', label: 'Practice Papers', path: '/practice-papers' },
  { key: 'news', label: 'News & Announcements', path: '/news' },
  { key: 'article', label: 'News / Article Details', path: '/news/*' },
  { key: 'awards', label: 'Awards & Recognition', path: '/awards' },
  { key: 'hall-of-fame', label: 'Hall of Fame', path: '/hall-of-fame' },
  { key: 'about', label: 'About & Vision', path: '/about' },
  { key: 'faq', label: 'FAQs', path: '/faq' },
  { key: 'gallery', label: 'Gallery', path: '/gallery' },
  { key: 'results', label: 'Public Results Lookup', path: '/results' },
  { key: 'rankings', label: 'Rankings', path: '/rankings' },
] as const;

export const AD_PLACEMENTS = [
  { key: 'HEADER', label: 'Header Banner (Below Navigation)' },
  { key: 'BETWEEN_SECTIONS', label: 'Between Homepage Sections' },
  { key: 'LISTING', label: 'Assessments / Listings Page' },
  { key: 'ARTICLE', label: 'Article / Blog In-Content' },
  { key: 'IN_CONTENT', label: 'General In-Content' },
  { key: 'SIDEBAR', label: 'Sidebar Responsive Unit' },
  { key: 'FOOTER', label: 'Footer Banner (Above Footer)' },
] as const;

export const DEFAULT_PAGE_CONTROLS: Record<string, boolean> = Object.fromEntries(
  ELIGIBLE_AD_PAGES.map((p) => [p.key, true])
);

export function isValidPublisherId(val?: string | null): boolean {
  if (!val) return false;
  return /^pub-\d{16}$/.test(val.trim());
}

export function isValidAdClientId(val?: string | null): boolean {
  if (!val) return false;
  return /^ca-pub-\d{16}$/.test(val.trim());
}

export function isValidSlotId(val?: string | null): boolean {
  if (!val) return false;
  return /^\d{8,14}$/.test(val.trim());
}

export function normalizePublisherId(input?: string | null): string | null {
  if (!input) return null;
  const cleaned = input.trim().replace(/^ca-/, '');
  return cleaned || null;
}

export function normalizeAdClientId(input?: string | null, publisherId?: string | null): string | null {
  const raw = (input || '').trim();
  if (raw) return raw.startsWith('ca-') ? raw : raw.startsWith('pub-') ? `ca-${raw}` : raw;
  const pub = normalizePublisherId(publisherId);
  return pub ? `ca-${pub}` : null;
}

export function formatAdsTxtLine(publisherId?: string | null): string {
  const pub = normalizePublisherId(publisherId);
  if (!pub || !isValidPublisherId(pub)) return '';
  return `google.com, ${pub}, DIRECT, f08c47fec0942fa0`;
}

export function parsePageControls(raw?: string | null): Record<string, boolean> {
  if (!raw) return { ...DEFAULT_PAGE_CONTROLS };
  try {
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PAGE_CONTROLS, ...(typeof parsed === 'object' && parsed ? parsed : {}) };
  } catch {
    return { ...DEFAULT_PAGE_CONTROLS };
  }
}

export function isPathProhibited(pathname: string): boolean {
  return PROHIBITED_AD_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function getPageKeyFromPath(pathname: string): string | null {
  if (pathname === '/') return 'home';
  if (pathname.startsWith('/news/')) return 'article';
  if (pathname === '/news') return 'news';
  if (pathname.startsWith('/assessments')) return 'assessments';
  if (pathname.startsWith('/schedule')) return 'schedule';
  if (pathname.startsWith('/syllabus')) return 'syllabus';
  if (pathname.startsWith('/sample-papers')) return 'sample-papers';
  if (pathname.startsWith('/practice-papers')) return 'practice-papers';
  if (pathname.startsWith('/awards')) return 'awards';
  if (pathname.startsWith('/hall-of-fame')) return 'hall-of-fame';
  if (pathname.startsWith('/about') || pathname.startsWith('/vision-mission')) return 'about';
  if (pathname.startsWith('/faq')) return 'faq';
  if (pathname.startsWith('/gallery')) return 'gallery';
  if (pathname.startsWith('/results')) return 'results';
  if (pathname.startsWith('/rankings')) return 'rankings';
  return null;
}

export async function getOrCreateAdSenseConfig() {
  const existing = await prisma.adSenseConfig.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return prisma.adSenseConfig.create({
    data: {
      id: 'default',
      approvalStatus: 'NOT_CONNECTED',
      adsEnabled: false,
      autoAdsEnabled: false,
      manualAdsEnabled: false,
      childDirectedMode: true,
      requireConsent: true,
      previewMode: false,
      adFrequency: 'BALANCED',
      pageControls: JSON.stringify(DEFAULT_PAGE_CONTROLS),
    },
  });
}

export async function getPublicAdSenseState(isSuperAdmin = false) {
  try {
    const config = await prisma.adSenseConfig.findUnique({ where: { id: 'default' } });
    if (!config) {
      return {
        adClientId: null,
        verificationMetaTag: null,
        approvalStatus: 'NOT_CONNECTED',
        adsEnabled: false,
        autoAdsEnabled: false,
        manualAdsEnabled: false,
        childDirectedMode: true,
        requireConsent: true,
        previewMode: false,
        adFrequency: 'BALANCED',
        pageControls: DEFAULT_PAGE_CONTROLS,
        units: [],
      };
    }

    const units = await prisma.adSenseUnit.findMany({
      where: { enabled: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        slotId: true,
        placement: true,
        format: true,
        fullWidthResponsive: true,
        pageScope: true,
        deviceTarget: true,
      },
    });

    const isApprovedActive =
      config.approvalStatus === 'APPROVED' &&
      config.adsEnabled &&
      Boolean(config.adClientId && isValidAdClientId(config.adClientId));

    return {
      adClientId: config.adClientId && isValidAdClientId(config.adClientId) ? config.adClientId : null,
      verificationMetaTag: config.verificationMetaTag || (config.adClientId && isValidAdClientId(config.adClientId) ? config.adClientId : null),
      approvalStatus: config.approvalStatus,
      adsEnabled: isApprovedActive,
      autoAdsEnabled: isApprovedActive && config.autoAdsEnabled,
      manualAdsEnabled: isApprovedActive && config.manualAdsEnabled,
      childDirectedMode: config.childDirectedMode,
      requireConsent: config.requireConsent,
      // Placement preview outlines are strictly visible only to authenticated Super Admin
      previewMode: isSuperAdmin && config.previewMode,
      adFrequency: config.adFrequency,
      pageControls: parsePageControls(config.pageControls),
      units: isApprovedActive || (isSuperAdmin && config.previewMode) ? units : [],
    };
  } catch {
    return {
      adClientId: null,
      verificationMetaTag: null,
      approvalStatus: 'NOT_CONNECTED',
      adsEnabled: false,
      autoAdsEnabled: false,
      manualAdsEnabled: false,
      childDirectedMode: true,
      requireConsent: true,
      previewMode: false,
      adFrequency: 'BALANCED',
      pageControls: DEFAULT_PAGE_CONTROLS,
      units: [],
    };
  }
}

export function getReportingApiEnvStatus() {
  const clientId = Boolean(process.env.GOOGLE_ADSENSE_CLIENT_ID);
  const clientSecret = Boolean(process.env.GOOGLE_ADSENSE_CLIENT_SECRET);
  const refreshToken = Boolean(process.env.GOOGLE_ADSENSE_REFRESH_TOKEN);
  return {
    configured: clientId && clientSecret && refreshToken,
    missingKeys: [
      !clientId ? 'GOOGLE_ADSENSE_CLIENT_ID' : null,
      !clientSecret ? 'GOOGLE_ADSENSE_CLIENT_SECRET' : null,
      !refreshToken ? 'GOOGLE_ADSENSE_REFRESH_TOKEN' : null,
    ].filter(Boolean) as string[],
  };
}

export async function syncOfficialGoogleAdSenseReports(publisherId: string): Promise<{
  ok: boolean;
  configured: boolean;
  syncedRows: number;
  error?: string;
}> {
  const env = getReportingApiEnvStatus();
  if (!env.configured) {
    return {
      ok: false,
      configured: false,
      syncedRows: 0,
      error: `Google AdSense Management API v2 credentials are not configured in .env (${env.missingKeys.join(', ')}).`,
    };
  }
  if (!isValidPublisherId(publisherId)) {
    return {
      ok: false,
      configured: true,
      syncedRows: 0,
      error: 'Valid AdSense Publisher ID (pub-XXXXXXXXXXXXXXXX) is required before syncing reports.',
    };
  }

  try {
    // 1. Exchange refresh token for OAuth2 access token
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_ADSENSE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_ADSENSE_CLIENT_SECRET!,
        refresh_token: process.env.GOOGLE_ADSENSE_REFRESH_TOKEN!,
        grant_type: 'refresh_token',
      }),
    });
    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || !tokenJson.access_token) {
      return {
        ok: false,
        configured: true,
        syncedRows: 0,
        error: tokenJson.error_description || 'Failed to authenticate with Google OAuth2.',
      };
    }

    // 2. Fetch last 30 days daily metrics from official AdSense Management API v2
    const accountName = `accounts/${publisherId}`;
    const url = new URL(`https://adsense.googleapis.com/v2/${accountName}/reports:generate`);
    url.searchParams.set('dateRange', 'LAST_30_DAYS');
    url.searchParams.append('dimensions', 'DATE');
    ['ESTIMATED_EARNINGS', 'PAGE_VIEWS', 'IMPRESSIONS', 'CLICKS', 'PAGE_VIEWS_RPM', 'IMPRESSIONS_RPM', 'CLICKS_CTR'].forEach((m) =>
      url.searchParams.append('metrics', m)
    );

    const repRes = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const repJson = await repRes.json();
    if (!repRes.ok) {
      return {
        ok: false,
        configured: true,
        syncedRows: 0,
        error: repJson?.error?.message || 'Google AdSense API returned an error.',
      };
    }

    const rows: any[] = repJson.rows || [];
    let count = 0;
    for (const r of rows) {
      const cells = r.cells || [];
      const dateStr = cells[0]?.value;
      if (!dateStr) continue;
      const dt = new Date(dateStr);
      await prisma.adSenseReportSnapshot.upsert({
        where: { reportDate_periodType: { reportDate: dt, periodType: 'DAILY' } },
        update: {
          estimatedEarnings: Number(cells[1]?.value || 0),
          pageViews: Number(cells[2]?.value || 0),
          adImpressions: Number(cells[3]?.value || 0),
          adClicks: Number(cells[4]?.value || 0),
          pageRpm: Number(cells[5]?.value || 0),
          impressionRpm: Number(cells[6]?.value || 0),
          ctr: Number(cells[7]?.value || 0) * 100,
          currency: repJson.currencyCode || 'INR',
          syncedAt: new Date(),
        },
        create: {
          reportDate: dt,
          periodType: 'DAILY',
          estimatedEarnings: Number(cells[1]?.value || 0),
          pageViews: Number(cells[2]?.value || 0),
          adImpressions: Number(cells[3]?.value || 0),
          adClicks: Number(cells[4]?.value || 0),
          pageRpm: Number(cells[5]?.value || 0),
          impressionRpm: Number(cells[6]?.value || 0),
          ctr: Number(cells[7]?.value || 0) * 100,
          currency: repJson.currencyCode || 'INR',
          source: 'ADSENSE_API',
        },
      });
      count += 1;
    }

    return { ok: true, configured: true, syncedRows: count };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      syncedRows: 0,
      error: err instanceof Error ? err.message : 'Unable to reach Google AdSense API.',
    };
  }
}
