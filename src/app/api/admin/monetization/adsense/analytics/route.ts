import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import {
  getOrCreateAdSenseConfig,
  getReportingApiEnvStatus,
  syncOfficialGoogleAdSenseReports,
} from '@/lib/adsense';

export async function GET(req: Request) {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const range = (searchParams.get('range') || 'daily').toLowerCase(); // daily | weekly | monthly | yearly
    const env = getReportingApiEnvStatus();
    const config = await getOrCreateAdSenseConfig();

    const rows = await prisma.adSenseReportSnapshot.findMany({
      where: { periodType: 'DAILY' },
      orderBy: { reportDate: 'asc' },
    });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfWeek = new Date(now.getTime() - 7 * 86_400_000);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const sum = (list: typeof rows) => {
      const estimatedEarnings = list.reduce((a, r) => a + r.estimatedEarnings, 0);
      const finalizedList = list.filter((r) => r.finalizedEarnings !== null);
      const finalizedEarnings = finalizedList.length
        ? finalizedList.reduce((a, r) => a + (r.finalizedEarnings || 0), 0)
        : null;
      const pageViews = list.reduce((a, r) => a + r.pageViews, 0);
      const adImpressions = list.reduce((a, r) => a + r.adImpressions, 0);
      const adClicks = list.reduce((a, r) => a + r.adClicks, 0);
      return {
        estimatedEarnings,
        finalizedEarnings,
        pageViews,
        adImpressions,
        adClicks,
        pageRpm: pageViews > 0 ? (estimatedEarnings / pageViews) * 1000 : 0,
        impressionRpm: adImpressions > 0 ? (estimatedEarnings / adImpressions) * 1000 : 0,
        ctr: adImpressions > 0 ? (adClicks / adImpressions) * 100 : 0,
      };
    };

    const dailyTotal = sum(rows.filter((r) => r.reportDate >= startOfToday));
    const monthlyTotal = sum(rows.filter((r) => r.reportDate >= startOfMonth));
    const lifetimeTotal = sum(rows);

    let filteredRows = rows;
    if (range === 'daily') filteredRows = rows.slice(-30);
    if (range === 'weekly') filteredRows = rows.filter((r) => r.reportDate >= startOfWeek);
    if (range === 'monthly') filteredRows = rows.filter((r) => r.reportDate >= startOfMonth);
    if (range === 'yearly') filteredRows = rows.filter((r) => r.reportDate >= startOfYear);

    const activeCurrency = rows[rows.length - 1]?.currency || 'INR';

    return NextResponse.json({
      hasData: rows.length > 0,
      reportingApi: env,
      approvalStatus: config.approvalStatus,
      currency: activeCurrency,
      range,
      summary: {
        dailyEarnings: dailyTotal.estimatedEarnings,
        monthlyEarnings: monthlyTotal.estimatedEarnings,
        lifetimeEarnings: lifetimeTotal.estimatedEarnings,
        lifetimeFinalizedEarnings: lifetimeTotal.finalizedEarnings,
        ...sum(filteredRows),
      },
      series: filteredRows.map((r) => ({
        date: r.reportDate.toISOString().slice(0, 10),
        estimatedEarnings: r.estimatedEarnings,
        finalizedEarnings: r.finalizedEarnings,
        pageViews: r.pageViews,
        adImpressions: r.adImpressions,
        adClicks: r.adClicks,
        pageRpm: r.pageRpm,
        impressionRpm: r.impressionRpm,
        ctr: r.ctr,
      })),
      note: rows.length
        ? 'Estimated earnings are reported directly by Google AdSense Management API v2. Finalized earnings & actual payouts are settled in your Google AdSense Payments console according to Google policies.'
        : 'No real AdSense reporting data has been synced yet. Connect an approved Google AdSense account and configure Google OAuth2 API credentials in .env to pull real earnings — no fake or estimated figures are generated.',
    });
  } catch (err) {
    console.error('AdSense analytics GET error:', err);
    return NextResponse.json({ error: 'Unable to load AdSense analytics.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  const config = await getOrCreateAdSenseConfig();
  if (!config.publisherId) {
    return NextResponse.json({ error: 'Save a valid Google AdSense Publisher ID first.' }, { status: 400 });
  }

  const res = await syncOfficialGoogleAdSenseReports(config.publisherId);
  await prisma.adSenseConfig.update({
    where: { id: 'default' },
    data: {
      reportingApiConnected: res.ok,
      lastCheckedAt: new Date(),
      lastError: res.ok ? null : res.error || null,
    },
  });

  await writeAuditLog({
    userId: session.userId,
    action: 'ADSENSE_REPORT_SYNC',
    entity: 'AdSenseReportSnapshot',
    details: { ok: res.ok, configured: res.configured, syncedRows: res.syncedRows, error: res.error || null },
    status: res.ok ? 'SUCCESS' : 'INFO',
    ipAddress: ip,
    userAgent: ua,
  });

  if (!res.ok) {
    return NextResponse.json({ success: false, configured: res.configured, error: res.error }, { status: res.configured ? 502 : 400 });
  }
  return NextResponse.json({ success: true, syncedRows: res.syncedRows, message: `Synced ${res.syncedRows} days from Google AdSense API v2.` });
}
