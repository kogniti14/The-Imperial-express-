import { NextResponse } from 'next/server';
import { evaluateMaintenanceState } from '@/lib/maintenance';

export const dynamic = 'force-dynamic';

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
};

export async function GET() {
  try {
    const snap = await evaluateMaintenanceState();
    return NextResponse.json(snap, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json(
      {
        state: 'ONLINE',
        isLocked: false,
        emergencyLockdown: false,
        enabled: false,
        heading: 'We Are Currently Under Maintenance',
        message: 'Our website is temporarily undergoing scheduled maintenance.',
        reason: null,
        supportEmail: 'info@theimperialexpress.com',
        supportPhone: '+91-9217106881',
        scheduledStartAt: null,
        scheduledEndAt: null,
        autoDeactivate: true,
        timezone: 'Asia/Kolkata',
      },
      { headers: NO_CACHE_HEADERS }
    );
  }
}
