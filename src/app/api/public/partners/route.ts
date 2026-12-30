import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/public/partners
 * Publicly exposes ONLY Published + Enabled + Homepage-visible partners.
 * Draft, Unpublished, Disabled, and Archived records are strictly excluded.
 */
export async function GET() {
  try {
    const partners = await prisma.industryPartner.findMany({
      where: {
        status: 'PUBLISHED',
        enabled: true,
        showOnHomepage: true,
      },
      select: {
        id: true,
        partnerCode: true,
        name: true,
        category: true,
        logoVersion: true,
        logoDarkData: false,
        websiteUrl: true,
        description: true,
        displayOrder: true,
      },
      orderBy: [{ displayOrder: 'asc' }, { publishedAt: 'desc' }, { createdAt: 'asc' }],
    });

    return NextResponse.json({
      partners: partners.map((p) => ({
        ...p,
        logoUrl: `/api/partners/${p.id}/logo?v=${p.logoVersion}`,
      })),
    });
  } catch (err) {
    console.error('[public/partners] Error:', err);
    return NextResponse.json({ partners: [] });
  }
}
