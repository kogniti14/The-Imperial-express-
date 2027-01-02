import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import {
  sanitizeStudentFieldValue,
  SCHOOL_EDITABLE_STUDENT_FIELDS,
  SUPER_ADMIN_ONLY_STUDENT_FIELDS,
} from '@/lib/student-edit-policy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function resolveOwnSchool(session: { userId: string; schoolId?: string | null }) {
  return session.schoolId
    ? prisma.school.findUnique({ where: { id: session.schoolId } })
    : prisma.school.findFirst({ where: { userId: session.userId } });
}

export async function GET() {
  const auth = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const school = await resolveOwnSchool(auth.session);
  if (!school) return NextResponse.json({ error: 'No school linked.' }, { status: 404 });

  const requests = await prisma.studentEditRequest.findMany({
    where: { schoolId: school.id },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  return NextResponse.json({
    school: { id: school.id, schoolCode: school.schoolCode, schoolName: school.schoolName },
    requests: requests.map((r) => ({ ...r, changes: JSON.parse(r.requestedChangesJson || '{}') })),
  });
}

export async function POST(req: Request) {
  const auth = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const school = await resolveOwnSchool(session);
  if (!school) return NextResponse.json({ error: 'No school linked.' }, { status: 404 });
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'School is not approved yet.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '').toUpperCase();
  const allowedSchoolFields = new Set<string>(SCHOOL_EDITABLE_STUDENT_FIELDS);
  const lockedFields = new Set<string>([...SUPER_ADMIN_ONLY_STUDENT_FIELDS, 'studentUid', 'userId', 'role']);

  // ===== 1. SCHOOL LIMITED DIRECT EDIT (Own Students ONLY; NEVER School Transfer!) =====
  if (action === 'DIRECT_EDIT') {
    const studentId = String(body.studentId || '');
    const updatesRaw = (body.updates && typeof body.updates === 'object') ? body.updates as Record<string, unknown> : {};
    const stu = await prisma.studentProfile.findUnique({ where: { id: studentId } });
    if (!stu) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    if (stu.schoolId !== school.id) {
      return NextResponse.json({ error: 'Forbidden: You can only edit students registered under your own school.' }, { status: 403 });
    }

    // Explicitly block any attempt to alter schoolId, schoolName, board, academicSession, or studentUid
    for (const k of Object.keys(updatesRaw)) {
      if (lockedFields.has(k)) {
        return NextResponse.json(
          { error: `Field "${k}" can only be modified by Super Admin. Schools cannot change a student's assigned school or locked identifiers.` },
          { status: 403 }
        );
      }
    }

    const data: Record<string, any> = {};
    const diff: Record<string, { from: string; to: string }> = {};
    for (const [k, rawVal] of Object.entries(updatesRaw)) {
      if (!allowedSchoolFields.has(k)) continue;
      const cleaned = sanitizeStudentFieldValue(k, rawVal);
      if (cleaned === undefined) continue;
      const curVal = (stu as Record<string, any>)[k];
      const fromStr = curVal instanceof Date ? curVal.toISOString().slice(0, 10) : String(curVal ?? '');
      const toStr = cleaned instanceof Date ? cleaned.toISOString().slice(0, 10) : String(cleaned ?? '');
      if (toStr !== fromStr) {
        data[k] = cleaned;
        diff[k] = { from: fromStr, to: toStr };
      }
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'No valid editable changes provided.' }, { status: 400 });
    }

    const updated = await prisma.studentProfile.update({ where: { id: stu.id }, data });
    if (data.fullName) {
      await prisma.user.update({ where: { id: stu.userId }, data: { name: String(data.fullName) } }).catch(() => {});
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_STUDENT_LIMITED_EDIT',
      entity: 'StudentProfile',
      entityId: stu.id,
      details: { studentUid: stu.studentUid, schoolCode: school.schoolCode, changes: diff },
    });

    return NextResponse.json({ success: true, student: updated, message: 'Student details updated successfully.' });
  }

  // ===== 2. SCHOOL APPROVE / REJECT NON-SCHOOL EDIT REQUEST =====
  if (action === 'APPROVE' || action === 'REJECT') {
    const requestId = String(body.requestId || '');
    const remarks = String(body.remarks || '').trim().slice(0, 400) || null;
    const reqRow = await prisma.studentEditRequest.findUnique({ where: { id: requestId } });
    if (!reqRow) return NextResponse.json({ error: 'Request not found.' }, { status: 404 });
    if (reqRow.schoolId !== school.id) {
      return NextResponse.json({ error: 'Forbidden: This request belongs to another school.' }, { status: 403 });
    }
    if (reqRow.requiresSuperAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: This request includes a School/Board/Session change and can ONLY be reviewed by Super Admin.' },
        { status: 403 }
      );
    }
    if (reqRow.status !== 'PENDING') {
      return NextResponse.json({ error: 'This request has already been processed.' }, { status: 409 });
    }

    const now = new Date();
    if (action === 'REJECT') {
      await prisma.studentEditRequest.update({
        where: { id: reqRow.id },
        data: { status: 'REJECTED', reviewerId: session.userId, reviewerName: session.name, reviewerRole: session.role, reviewerRemarks: remarks, reviewedAt: now },
      });
      return NextResponse.json({ success: true, message: `Request ${reqRow.requestCode} rejected.` });
    }

    const changes = JSON.parse(reqRow.requestedChangesJson || '{}') as Record<string, { from: string; to: string }>;
    const data: Record<string, any> = {};
    for (const [k, v] of Object.entries(changes)) {
      if (!allowedSchoolFields.has(k)) continue;
      const cleaned = sanitizeStudentFieldValue(k, v.to);
      if (cleaned !== undefined) data[k] = cleaned;
    }

    await prisma.$transaction([
      ...(Object.keys(data).length > 0 ? [prisma.studentProfile.update({ where: { id: reqRow.studentId }, data })] : []),
      prisma.studentEditRequest.update({
        where: { id: reqRow.id },
        data: { status: 'APPROVED', reviewerId: session.userId, reviewerName: session.name, reviewerRole: session.role, reviewerRemarks: remarks, reviewedAt: now },
      }),
    ]);

    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_APPROVED_STUDENT_EDIT_REQUEST',
      entity: 'StudentEditRequest',
      entityId: reqRow.id,
      details: { requestCode: reqRow.requestCode, studentUid: reqRow.studentUid, changes },
    });

    return NextResponse.json({ success: true, message: `Request ${reqRow.requestCode} approved and applied!` });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
