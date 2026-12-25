import { NextResponse } from 'next/server';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import {
  getFirebaseConfigStatus,
  testFirebaseConnection,
  syncPublicSnapshotToFirebase,
  firebaseRequest,
} from '@/lib/firebase-rtdb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const status = getFirebaseConfigStatus();
  const probe = status.databaseUrl ? await testFirebaseConnection() : null;
  return NextResponse.json({
    config: status,
    probe,
    safeSyncedNodes: [
      '/public/platform_stats',
      '/public/examinations',
      '/public/announcements',
      '/public/partner_schools',
      '/public/adsense_status',
      '/admin_metrics/summary',
    ],
    privacyNotice:
      'Only non-PII public catalog records and aggregate counts are synced to Firebase RTDB. Passwords, hashes, OTPs, student emails, mobile numbers, and payment credentials remain strictly inside your primary relational database.',
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'test') {
      const probe = await testFirebaseConnection();
      await writeAuditLog({
        userId: session.userId,
        action: 'FIREBASE_RTDB_TEST',
        entity: 'FirebaseRTDB',
        details: { connected: probe.connected, status: probe.status, authMode: probe.authMode, error: probe.error },
        status: probe.connected ? 'SUCCESS' : 'INFO',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: probe.connected, probe });
    }

    if (action === 'sync') {
      const res = await syncPublicSnapshotToFirebase();
      await writeAuditLog({
        userId: session.userId,
        action: 'FIREBASE_RTDB_SYNC',
        entity: 'FirebaseRTDB',
        details: { ok: res.ok, status: res.status, counts: res.counts, error: res.error },
        status: res.ok ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { success: res.ok, ...res },
        { status: res.ok ? 200 : res.status === 401 ? 401 : 502 }
      );
    }

    if (action === 'inspect') {
      const nodePath = String(body.path || 'public/platform_stats').trim();
      if (!/^[a-zA-Z0-9_/-]+$/.test(nodePath)) {
        return NextResponse.json({ error: 'Invalid Firebase node path.' }, { status: 400 });
      }
      const res = await firebaseRequest('GET', nodePath);
      return NextResponse.json(res, { status: res.ok ? 200 : res.status || 502 });
    }

    return NextResponse.json({ error: 'Unsupported Firebase action.' }, { status: 400 });
  } catch (err) {
    console.error('Firebase RTDB API error:', err);
    return NextResponse.json({ error: 'Unable to process Firebase RTDB request.' }, { status: 500 });
  }
}
