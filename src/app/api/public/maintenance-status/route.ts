import { NextResponse } from 'next/server';
import { evaluateMaintenanceState } from '@/lib/maintenance';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const snap = await evaluateMaintenanceState();
    return NextResponse.json(snap, {
      headers: { 'Cache-Control': 'public, max-age=5, s-maxage=5, stale-while-revalidate=10' },
    });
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
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }
}
