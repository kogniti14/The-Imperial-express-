import crypto from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import {
  ALL_REQUESTABLE_STUDENT_FIELDS,
  hasSuperAdminOnlyField,
  sanitizeStudentFieldValue,
} from '@/lib/student-edit-policy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const stu = await prisma.studentProfile.findFirst({ where: { userId: session.userId }, select: { id: true } });
  if (!stu) return NextResponse.json({ requests: [] });

  const requests = await prisma.studentEditRequest.findMany({
    where: { studentId: stu.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return NextResponse.json({
    requests: requests.map((r) => ({
      ...r,
      changes: JSON.parse(r.requestedChangesJson || '{}'),
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const stu = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });
  if (!stu) return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const rawChanges = (body.changes && typeof body.changes === 'object') ? body.changes as Record<string, unknown> : {};
  const reason = String(body.reason || '').trim().slice(0, 500);
  if (reason.length < 5) {
    return NextResponse.json({ error: 'Please provide a clear reason for the requested update (min 5 characters).' }, { status: 400 });
  }

  const allowed = new Set<string>(ALL_REQUESTABLE_STUDENT_FIELDS);
  const diff: Record<string, { from: string; to: string }> = {};

  for (const [k, rawVal] of Object.entries(rawChanges)) {
    if (!allowed.has(k)) continue;
    const cleaned = sanitizeStudentFieldValue(k, rawVal);
    if (cleaned === undefined) continue;
    const toStr = cleaned instanceof Date ? cleaned.toISOString().slice(0, 10) : String(cleaned);
    const currentRaw = (stu as Record<string, any>)[k];
    const fromStr = currentRaw instanceof Date ? currentRaw.toISOString().slice(0, 10) : String(currentRaw ?? '');
    if (toStr && toStr !== fromStr) {
      diff[k] = { from: fromStr, to: toStr };
    }
  }

  if (Object.keys(diff).length === 0) {
    return NextResponse.json({ error: 'No valid changes detected compared to your current saved details.' }, { status: 400 });
  }

  const requiresSuperAdmin = hasSuperAdminOnlyField(diff);
  const requestCode = `IE-EDT-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const created = await prisma.studentEditRequest.create({
    data: {
      requestCode,
      studentId: stu.id,
      studentUid: stu.studentUid,
      studentName: stu.fullName,
      schoolId: stu.schoolId,
      userId: session.userId,
      requiresSuperAdmin,
      requestedChangesJson: JSON.stringify(diff),
      reason,
      status: 'PENDING',
    },
  });

  await writeAuditLog({
    userId: session.userId,
    action: 'STUDENT_EDIT_REQUEST_SUBMITTED',
    entity: 'StudentEditRequest',
    entityId: created.id,
    details: { requestCode, studentUid: stu.studentUid, fields: Object.keys(diff), requiresSuperAdmin },
  });

  return NextResponse.json({
    success: true,
    request: { ...created, changes: diff },
    message: requiresSuperAdmin
      ? `Edit request ${requestCode} submitted. Because this includes a School/Board/Session change, it has been routed exclusively to Super Admin for approval.`
      : `Edit request ${requestCode} submitted for review by your School / Super Admin.`,
  });
}
