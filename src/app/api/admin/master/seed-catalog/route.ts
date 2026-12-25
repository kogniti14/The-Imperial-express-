import { NextResponse } from 'next/server';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { seedProductionCatalog } from '@/lib/catalog-seed';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const counts = await seedProductionCatalog();
    await writeAuditLog({
      userId: session.userId,
      action: 'PLATFORM_CATALOG_SEEDED',
      entity: 'Examination',
      details: counts,
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });
    return NextResponse.json({
      success: true,
      counts,
      message: `Catalog initialized! (${counts.exams} Olympiads, ${counts.resources} Resources, ${counts.faqs} FAQs, ${counts.announcements} Announcements, ${counts.cmsPages} CMS Pages, ${counts.examCentres} Exam Centres)`,
    });
  } catch (err) {
    console.error('Seed catalog error:', err);
    return NextResponse.json({ error: 'Unable to initialize platform catalog.' }, { status: 500 });
  }
}
