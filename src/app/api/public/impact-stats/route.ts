import { NextResponse } from 'next/server';
import { computeImpactStatistics } from '@/lib/impact-stats';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/impact-stats
 * Returns live database counts + Super Admin approved configuration (zero PII).
 */
export async function GET() {
  try {
    const data = await computeImpactStatistics();
    return NextResponse.json(
      {
        metrics: data.metrics.filter((m) => m.enabled).map((m) => ({
          key: m.key,
          label: m.label,
          displayValue: m.displayValue,
          showPlus: m.showPlus,
          isTarget: m.isTarget,
          displayMode: m.displayMode,
        })),
        updatedAt: data.updatedAt,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[public/impact-stats] Error:', err);
    return NextResponse.json({ metrics: [], updatedAt: new Date().toISOString() }, { status: 500 });
  }
}
