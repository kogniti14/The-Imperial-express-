import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import {
  computeImpactStatistics,
  IMPACT_STATS_SETTING_KEY,
  type ImpactDisplayMode,
  type ImpactMetricConfig,
} from '@/lib/impact-stats';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const [stats, history] = await Promise.all([
    computeImpactStatistics(),
    prisma.auditLog.findMany({
      where: { action: 'IMPACT_STATS_UPDATED' },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ]);

  return NextResponse.json({
    ...stats,
    history,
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
    const prev = await computeImpactStatistics();
    const nowIso = new Date().toISOString();

    const buildNext = (key: 'schools' | 'scholars' | 'certificates'): { ok: true; cfg: ImpactMetricConfig } | { ok: false; error: string } => {
      const existing = prev.config[key];
      const raw = body?.[key] || {};
      const displayMode: ImpactDisplayMode =
        raw.displayMode === 'LIVE_PLUS_BASELINE' || raw.displayMode === 'TARGET' || raw.displayMode === 'LIVE'
          ? raw.displayMode
          : existing.displayMode;
      const baseline = Math.max(0, Math.floor(Number(raw.baseline ?? existing.baseline) || 0));
      const baselineApproved = Boolean(raw.baselineApproved);
      const baselineSource = String(raw.baselineSource ?? existing.baselineSource ?? '').trim().slice(0, 240);
      const targetValue = Math.max(0, Math.floor(Number(raw.targetValue ?? existing.targetValue) || 0));

      if (displayMode === 'LIVE_PLUS_BASELINE') {
        if (!baselineApproved) {
          return {
            ok: false,
            error: `To display a baseline for "${raw.label || existing.label}", you must explicitly confirm Baseline Approval.`,
          };
        }
        if (baseline > 0 && baselineSource.length < 5) {
          return {
            ok: false,
            error: `Provide a documented source/reason for the approved historical baseline on "${raw.label || existing.label}".`,
          };
        }
      }

      const newlyApproved = baselineApproved && (!existing.baselineApproved || baseline !== existing.baseline);
      return {
        ok: true,
        cfg: {
          enabled: raw.enabled !== false,
          label: String(raw.label || existing.label).trim().slice(0, 60) || existing.label,
          showPlus: raw.showPlus !== false,
          displayMode,
          baseline,
          baselineApproved,
          baselineSource,
          baselineApprovedBy: baselineApproved
            ? newlyApproved
              ? `${session.name || session.email}`
              : existing.baselineApprovedBy || `${session.name || session.email}`
            : null,
          baselineApprovedAt: baselineApproved
            ? newlyApproved
              ? nowIso
              : existing.baselineApprovedAt || nowIso
            : null,
          targetValue,
        },
      };
    };

    const s = buildNext('schools');
    if (!s.ok) return NextResponse.json({ error: s.error }, { status: 400 });
    const st = buildNext('scholars');
    if (!st.ok) return NextResponse.json({ error: st.error }, { status: 400 });
    const c = buildNext('certificates');
    if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });

    const nextConfig = { schools: s.cfg, scholars: st.cfg, certificates: c.cfg, updatedAt: nowIso };

    await prisma.systemSetting.upsert({
      where: { key: IMPACT_STATS_SETTING_KEY },
      create: {
        key: IMPACT_STATS_SETTING_KEY,
        value: JSON.stringify(nextConfig),
        group: 'CONTENT',
        description: 'Homepage Impact Statistics counter configuration (live counts, approved baselines, and labelled targets)',
      },
      update: {
        value: JSON.stringify(nextConfig),
      },
    });

    await writeAuditLog({
      userId: session.userId,
      action: 'IMPACT_STATS_UPDATED',
      entity: 'SystemSetting',
      entityId: IMPACT_STATS_SETTING_KEY,
      previousValues: JSON.stringify(prev.config),
      newValues: JSON.stringify(nextConfig),
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    const refreshed = await computeImpactStatistics();
    return NextResponse.json({ success: true, ...refreshed });
  } catch (err) {
    console.error('[admin/impact-stats] Error:', err);
    return NextResponse.json({ error: 'Unable to save statistics configuration.' }, { status: 500 });
  }
}
