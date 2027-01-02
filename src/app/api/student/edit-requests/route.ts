import crypto from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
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
    requests: requests.map(({ supportingDocData, ...r }) => ({
      ...r,
      hasSupportingDoc: Boolean(supportingDocData),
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

  // Optional supporting document validation (PDF / JPG / PNG, max 3 MB)
  let supportingDocData: string | null = null;
  let supportingDocName: string | null = null;
  let supportingDocMime: string | null = null;
  if (typeof body.supportingDocDataUri === 'string' && body.supportingDocDataUri.trim()) {
    const m = /^data:(application\/pdf|image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=\s]+)$/i.exec(body.supportingDocDataUri.trim());
    if (!m) {
      return NextResponse.json({ error: 'Supporting document must be PDF, JPG, JPEG, or PNG.' }, { status: 400 });
    }
    const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    if (buf.length > 3 * 1024 * 1024) {
      return NextResponse.json({ error: 'Supporting document must be under 3 MB.' }, { status: 400 });
    }
    supportingDocMime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
    supportingDocData = `data:${supportingDocMime};base64,${buf.toString('base64')}`;
    supportingDocName = String(body.supportingDocName || 'supporting-document').slice(0, 120);
  }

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
      supportingDocData,
      supportingDocName,
      supportingDocMime,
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

  await sendEmailNotification({
    to: session.email,
    eventType: requiresSuperAdmin ? 'SCHOOL_CHANGE_REQUEST_SUBMITTED' : 'STUDENT_EDIT_REQUEST_SUBMITTED',
    userType: 'STUDENT',
    relatedEntity: 'StudentEditRequest',
    relatedId: requestCode,
    subject: `Edit Request Submitted: ${requestCode} | THE IMPERIAL EXPRESS`,
    message: `Dear ${stu.fullName},\n\nYour profile edit request (${requestCode}) has been submitted and is Pending Review by the Super Admin.\nYour existing profile details remain unchanged until approved.\n\nReason: ${reason}\nPortal: https://theimperialexpress.com/login/student`,
  }).catch(() => {});

  await sendEmailNotification({
    to: process.env.ADMIN_NOTIFICATION_EMAIL || 'info@theimperialexpress.com',
    eventType: 'ADMIN_STUDENT_EDIT_REQUEST_ALERT',
    userType: 'ADMIN',
    relatedEntity: 'StudentEditRequest',
    relatedId: requestCode,
    subject: `[Review Required] Student Edit Request ${requestCode} (${requiresSuperAdmin ? 'School Change' : 'Profile Update'})`,
    message: `Student: ${stu.fullName} (${stu.studentUid})\nRequest ID: ${requestCode}\nFields: ${Object.keys(diff).join(', ')}\nReason: ${reason}`,
  }).catch(() => {});

  return NextResponse.json({
    success: true,
    request: { ...created, supportingDocData: undefined, hasSupportingDoc: Boolean(supportingDocData), changes: diff },
    message: `Edit request ${requestCode} submitted (Pending Review). Original details stay unchanged until approved by Super Admin.`,
  });
}
