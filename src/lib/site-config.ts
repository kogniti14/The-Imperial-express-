import prisma from './prisma';

export const SITE_CONTENT_DEFAULTS: Record<string, { value: string; group: string; description: string }> = {
  // Header & Footer
  site_name: { value: 'THE IMPERIAL EXPRESS', group: 'CONTENT', description: 'Official website brand name' },
  site_tagline: { value: 'Olympiad & Scholastic Council', group: 'CONTENT', description: 'Brand subtitle' },
  header_session_badge: { value: 'Session 2026–27 Open', group: 'CONTENT', description: 'Top bar session pill text' },
  header_banner_text: { value: 'National Olympiad Registrations for Classes 4 to 9', group: 'CONTENT', description: 'Top bar announcement text' },
  contact_email: { value: 'info@theimperialexpress.com', group: 'CONTENT', description: 'Official helpdesk email' },
  contact_phone: { value: '+91 9217106881 (Mon–Sat, 9:00 AM – 6:00 PM IST)', group: 'CONTENT', description: 'Official helpline phone' },
  office_address: { value: 'Imperial Academic Bhawan, Plot 14, Institutional Area, Vasant Kunj, New Delhi – 110070', group: 'CONTENT', description: 'Registered office address' },
  footer_tagline: { value: 'Advancing national scholastic excellence through rigorous, transparent, and globally benchmarked Olympiad assessments for Classes 4 to 9.', group: 'CONTENT', description: 'Footer organisation summary' },

  // Hero Banner
  hero_badge: { value: 'Academic Session 2026–27 • Classes 4 to 9', group: 'CONTENT', description: 'Homepage hero eyebrow badge' },
  hero_title_line1: { value: 'Where Young Minds Rise to', group: 'CONTENT', description: 'Homepage hero main headline' },
  hero_title_highlight: { value: 'National Distinction', group: 'CONTENT', description: 'Homepage hero gold highlighted words' },
  hero_subtitle: { value: 'THE IMPERIAL EXPRESS conducts India’s premier Olympiad and scholastic assessments across Mathematics, Science, English, Computing, General Knowledge, and Social Studies — powered by transparent evaluation, multi-tier rankings, and QR-verified credentials.', group: 'CONTENT', description: 'Homepage hero description paragraph' },
  hero_cta_primary: { value: 'Register Now', group: 'CONTENT', description: 'Primary hero CTA button text' },
  hero_cta_secondary: { value: 'Register Your School', group: 'CONTENT', description: 'Secondary hero CTA button text' },
  hero_card_title: { value: 'IMPERIAL EXCELLENCE', group: 'CONTENT', description: 'Hero emblem card heading' },
  hero_card_subtitle: { value: '2026–27 Scholastic Assessment Cycle', group: 'CONTENT', description: 'Hero emblem card subtitle' },

  // Hero Highlight Metrics (defaults show live database counts; Super Admin can enter verified cumulative totals in Website CMS)
  hero_stat_1_value: { value: '', group: 'CONTENT', description: 'Stat 1 value (leave blank for live Olympiad count)' },
  hero_stat_1_label: { value: 'Active Olympiads', group: 'CONTENT', description: 'Stat 1 label' },
  hero_stat_2_value: { value: '', group: 'CONTENT', description: 'Stat 2 value (leave blank for live approved Partner Schools count)' },
  hero_stat_2_label: { value: 'Partner Schools', group: 'CONTENT', description: 'Stat 2 label' },
  hero_stat_3_value: { value: '', group: 'CONTENT', description: 'Stat 3 value (leave blank for live Enrolled Scholars count)' },
  hero_stat_3_label: { value: 'Enrolled Scholars', group: 'CONTENT', description: 'Stat 3 label' },
  hero_stat_4_value: { value: '', group: 'CONTENT', description: 'Stat 4 value (leave blank for live Verified Certificates count)' },
  hero_stat_4_label: { value: 'Verified Certificates', group: 'CONTENT', description: 'Stat 4 label' },

  // Homepage Section Headings
  sec_announcements_title: { value: 'Current Announcements', group: 'CONTENT', description: 'Announcements marquee section heading' },
  sec_assessments_badge: { value: 'Flagship Examination Suite', group: 'CONTENT', description: 'Assessments section eyebrow' },
  sec_assessments_title: { value: 'Our Assessments & Upcoming Olympiads', group: 'CONTENT', description: 'Assessments section heading' },
  sec_assessments_subtitle: { value: 'Scientifically crafted assessments benchmarking conceptual depth, logical reasoning, and scholastic excellence across Classes 4 through 9.', group: 'CONTENT', description: 'Assessments section subtitle' },
  sec_participate_badge: { value: 'Seamless Onboarding', group: 'CONTENT', description: 'How to Participate eyebrow' },
  sec_participate_title: { value: 'How to Participate', group: 'CONTENT', description: 'How to Participate heading' },
  sec_schedule_title: { value: 'Examination Schedule', group: 'CONTENT', description: 'Schedule section heading' },
  sec_resources_title: { value: 'Syllabus & Sample Papers', group: 'CONTENT', description: 'Resources section heading' },
  sec_awards_title: { value: 'Awards & Recognition', group: 'CONTENT', description: 'Awards section heading' },
  sec_hall_title: { value: 'Hall of Fame', group: 'CONTENT', description: 'Hall of Fame heading' },
  sec_schools_title: { value: 'Featured Partner Schools', group: 'CONTENT', description: 'Partner schools marquee heading' },
  sec_faq_title: { value: 'Frequently Asked Questions', group: 'CONTENT', description: 'FAQ section heading' },
  sec_contact_title: { value: 'Ready to Partner or Have Questions About Enrolment?', group: 'CONTENT', description: 'Bottom contact CTA heading' },
  sec_contact_subtitle: { value: 'Speak with our Examination Council coordinators for bulk school onboarding, syllabus inquiries, examination centres, or technical support.', group: 'CONTENT', description: 'Bottom contact CTA subtitle' },
};

export type SiteConfig = { [K in keyof typeof SITE_CONTENT_DEFAULTS]: string };

const gSiteCfg = globalThis as unknown as {
  __ieSiteCfgCache?: { data: SiteConfig; expiresAt: number };
};
const SITE_CFG_TTL_MS = 15_000;

export function invalidateSiteConfigCache() {
  gSiteCfg.__ieSiteCfgCache = undefined;
}

export async function getSiteConfig(): Promise<SiteConfig> {
  const now = Date.now();
  if (gSiteCfg.__ieSiteCfgCache && gSiteCfg.__ieSiteCfgCache.expiresAt > now) {
    return gSiteCfg.__ieSiteCfgCache.data;
  }

  const keys = Object.keys(SITE_CONTENT_DEFAULTS);
  const map: Record<string, string> = {};
  for (const [k, def] of Object.entries(SITE_CONTENT_DEFAULTS)) {
    map[k] = def.value;
  }
  try {
    const rows = await prisma.systemSetting.findMany({ where: { key: { in: keys } } });
    for (const r of rows) {
      if (r.value) map[r.key] = r.value;
    }
    const cfg = map as SiteConfig;
    gSiteCfg.__ieSiteCfgCache = { data: cfg, expiresAt: now + SITE_CFG_TTL_MS };
    return cfg;
  } catch (err) {
    console.error('getSiteConfig fallback to defaults:', err instanceof Error ? err.message : err);
  }
  return map as SiteConfig;
}
