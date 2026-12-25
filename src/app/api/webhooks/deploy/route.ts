import crypto from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { broadcastEvent } from '@/lib/realtime';
import { recordIncident } from '@/lib/system-ops';

export async function POST(req: Request) {
  const configuredSecret = process.env.DEPLOY_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) {
    return NextResponse.json({ error: 'DEPLOY_WEBHOOK_SECRET is not configured on this server.' }, { status: 503 });
  }

  const provided = req.headers.get('x-deploy-secret') || '';
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(configuredSecret, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized deploy webhook signature.' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const record = await prisma.deploymentRecord.create({
      data: {
        commitSha: String(body.commitSha || 'unknown').slice(0, 40),
        branch: String(body.branch || 'main'),
        message: body.message ? String(body.message).slice(0, 300) : null,
        environment: String(body.environment || 'production'),
        status: ['RUNNING', 'SUCCESS', 'FAILED', 'ROLLED_BACK'].includes(body.status) ? body.status : 'SUCCESS',
        durationMs: body.durationMs ? Number(body.durationMs) : null,
        triggeredBy: body.triggeredBy ? String(body.triggeredBy) : 'GitHub Actions',
        details: body.details ? String(body.details).slice(0, 1000) : null,
      },
    });

    broadcastEvent({
      type: 'DEPLOYMENT_EVENT',
      entity: 'DeploymentRecord',
      summary: `Deploy ${record.commitSha.slice(0, 7)} → ${record.status} (${record.environment})`,
      status: record.status === 'FAILED' ? 'FAILED' : 'SUCCESS',
    });

    if (record.status === 'FAILED' || record.status === 'ROLLED_BACK') {
      await recordIncident({
        severity: 'CRITICAL',
        source: 'ci-cd',
        title: `Deployment ${record.status}: ${record.commitSha.slice(0, 7)}`,
        message: record.details || record.message || 'Deployment failed health checks.',
      });
    }

    return NextResponse.json({ success: true, record });
  } catch (err) {
    console.error('Deploy webhook error:', err);
    return NextResponse.json({ error: 'Invalid webhook payload.' }, { status: 400 });
  }
}
