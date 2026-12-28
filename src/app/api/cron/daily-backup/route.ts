import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { runDailyBackupWorkflow } from '@/lib/daily-backup/runner';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryKey = req.nextUrl.searchParams.get('secret') || '';
  const candidate = bearer || queryKey;
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handle(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized cron trigger.' }, { status: 401 });
  }
  const dateParam = req.nextUrl.searchParams.get('date') || undefined;
  const result = await runDailyBackupWorkflow({
    reportDate: dateParam,
    trigger: 'SCHEDULED',
    actorName: 'External Cron (9 PM IST)',
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
