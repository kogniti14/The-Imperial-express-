import { NextResponse } from 'next/server';
import { execSync } from 'child_process';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { getGitSyncStatus } from '@/lib/system-ops';
import { getFirebaseConfigStatus, testFirebaseConnection, syncPublicSnapshotToFirebase } from '@/lib/firebase-rtdb';
import { invalidatePublicWebsiteCache, classifyAdminChange } from '@/lib/cache-invalidate';
import { broadcastEvent, getRecentRealtimeEvents } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

async function probeLiveHostinger(targetUrl: string) {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`${targetUrl.replace(/\/+$/, '')}/api/health`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return {
      url: targetUrl,
      reachable: res.ok && json?.status === 'ok',
      httpStatus: res.status,
      latencyMs: Date.now() - start,
      health: json,
      error: res.ok ? null : `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      url: targetUrl,
      reachable: false,
      httpStatus: 0,
      latencyMs: Date.now() - start,
      health: null,
      error: err instanceof Error ? err.message : 'Hostinger endpoint unreachable',
    };
  }
}

export async function GET() {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const git = getGitSyncStatus();
  let remoteMainSha: string | null = null;
  let remoteCheckError: string | null = null;
  try {
    const out = execSync('git ls-remote origin refs/heads/main', {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 4500,
    }).toString('utf8').trim();
    remoteMainSha = out ? out.split(/\s+/)[0].slice(0, 7) : null;
  } catch (err) {
    remoteCheckError = err instanceof Error ? err.message.split('\n')[0] : 'Remote check unavailable';
  }

  const liveDomain =
    process.env.LIVE_SITE_URL ||
    (process.env.APP_URL && !process.env.APP_URL.includes('localhost') ? process.env.APP_URL : 'https://theimperialexpress.com');

  const dbStart = Date.now();
  const [hostinger, firebaseConfig, firebaseProbe, latestAudit, latestBackup, openIncidents, latestDeploy] = await Promise.all([
    probeLiveHostinger(liveDomain),
    Promise.resolve(getFirebaseConfigStatus()),
    testFirebaseConnection(),
    prisma.auditLog.findMany({
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
    prisma.backupRecord.findFirst({ orderBy: { createdAt: 'desc' } }),
    prisma.systemIncident.count({ where: { status: 'OPEN' } }),
    prisma.deploymentRecord.findFirst({ orderBy: { createdAt: 'desc' } }),
  ]);
  const dbLatencyMs = Date.now() - dbStart;

  return NextResponse.json({
    checkedAt: new Date().toISOString(),
    github: {
      connected: Boolean(remoteMainSha),
      branch: git.branch,
      headSha: git.headSha,
      headMsg: git.headMsg,
      headDate: git.headDate,
      remoteUrl: git.remoteUrl,
      remoteMainSha,
      inSync: Boolean(remoteMainSha && git.headSha.startsWith(remoteMainSha.slice(0, 7))),
      uncommittedCount: git.uncommittedCount,
      workflowReady: git.hasWorkflow,
      error: remoteCheckError,
    },
    hostinger: {
      ...hostinger,
      deploymentWebhookConfigured: Boolean(process.env.DEPLOY_WEBHOOK_SECRET),
      lastDeployment: latestDeploy,
    },
    database: {
      status: 'connected',
      latencyMs: dbLatencyMs,
      lastUpdateAt: latestAudit[0]?.createdAt || null,
      lastBackup: latestBackup,
      openIncidents,
      firebase: {
        databaseUrl: firebaseConfig.databaseUrl,
        authMode: firebaseConfig.authMode,
        connected: firebaseProbe.connected,
        httpStatus: firebaseProbe.status,
        error: firebaseProbe.error,
      },
    },
    liveWebsite: {
      domain: liveDomain,
      version: git.headSha,
      apiHealthy: hostinger.reachable,
      sseBufferedEvents: getRecentRealtimeEvents().length,
      cachePolicy: 'Auto-revalidated via Next.js revalidatePath() on every Super Admin update',
    },
    classifiedAudit: latestAudit.map((l) => ({
      id: l.id,
      action: l.action,
      entity: l.entity,
      category: classifyAdminChange(l.action, l.entity),
      status: l.status,
      actor: l.user?.email || 'system',
      targetEmail: l.targetEmail,
      previousValues: l.previousValues,
      newValues: l.newValues,
      createdAt: l.createdAt,
    })),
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

    if (action === 'purge_cache') {
      const ok = invalidatePublicWebsiteCache();
      await writeAuditLog({
        userId: session.userId,
        action: 'LIVE_CACHE_PURGED',
        entity: 'SystemSetting',
        details: { revalidated: ok },
        status: ok ? 'SUCCESS' : 'INFO',
        ipAddress: ip,
        userAgent: ua,
      });
      broadcastEvent({
        type: 'CACHE_PURGED',
        entity: 'LiveWebsite',
        summary: 'All public Next.js SSR caches revalidated by Super Admin',
        status: 'SUCCESS',
      });
      return NextResponse.json({ success: true, message: 'Live website cache invalidated across all public pages!' });
    }

    if (action === 'force_firebase_sync') {
      const res = await syncPublicSnapshotToFirebase();
      await writeAuditLog({
        userId: session.userId,
        action: 'FIREBASE_RTDB_SYNC',
        entity: 'FirebaseRTDB',
        details: { ok: res.ok, counts: res.counts, error: res.error },
        status: res.ok ? 'SUCCESS' : 'FAILED',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json(
        { success: res.ok, ...res, message: res.ok ? 'Full non-PII live snapshot pushed to Firebase RTDB!' : res.error },
        { status: res.ok ? 200 : 401 }
      );
    }

    return NextResponse.json({ error: 'Unsupported live-sync action.' }, { status: 400 });
  } catch (err) {
    console.error('Live sync POST error:', err);
    return NextResponse.json({ error: 'Unable to execute synchronization action.' }, { status: 500 });
  }
}
