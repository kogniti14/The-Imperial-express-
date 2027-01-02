import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  sanitizeStudentFieldValue,
  SUPER_ADMIN_ONLY_STUDENT_FIELDS,
} from '@/lib/student-edit-policy';
import { getAuthorizedSchoolEditableFields } from '@/lib/student-edit-policy-server';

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

  const [requests, authorizedFields] = await Promise.all([
    prisma.studentEditRequest.findMany({
      where: { schoolId: school.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    getAuthorizedSchoolEditableFields(),
  ]);

  return NextResponse.json({
    school: { id: school.id, schoolCode: school.schoolCode, schoolName: school.schoolName },
    authorizedFields,
    requests: requests.map(({ supportingDocData, ...r }) => ({
      ...r,
      hasSupportingDoc: Boolean(supportingDocData),
      changes: JSON.parse(r.requestedChangesJson || '{}'),
    })),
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
  const dynamicAllowed = await getAuthorizedSchoolEditableFields();
  const allowedSchoolFields = new Set<string>(dynamicAllowed);
  const lockedFields = new Set<string>([...SUPER_ADMIN_ONLY_STUDENT_FIELDS, 'studentUid', 'userId', 'role']);

  // ===== 1. SCHOOL LIMITED DIRECT EDIT (Own Students ONLY; NEVER School Transfer!) =====
  if (action === 'DIRECT_EDIT') {
    const studentId = String(body.studentId || '');
    const updatesRaw = (body.updates && typeof body.updates === 'object') ? body.updates as Record<string, unknown> : {};
    const stu = await prisma.studentProfile.findUnique({ where: { id: studentId }, include: { user: { select: { email: true } } } });
    if (!stu) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    if (stu.schoolId !== school.id) {
      return NextResponse.json({ error: 'Forbidden: You can only edit students registered under your own school.' }, { status: 403 });
    }

    // Explicitly block ANY restricted or non-authorised field with exact required message!
    for (const k of Object.keys(updatesRaw)) {
      if (lockedFields.has(k) || !allowedSchoolFields.has(k)) {
        return NextResponse.json(
          { error: 'This information can only be modified by the Super Admin.' },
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

    if (stu.user?.email) {
      await sendEmailNotification({
        to: stu.user.email,
        eventType: 'SCHOOL_UPDATED_STUDENT_DETAILS',
        userType: 'STUDENT',
        relatedEntity: 'StudentProfile',
        relatedId: stu.studentUid,
        subject: `Profile Updated by Your School – ${stu.studentUid}`,
        message: `Dear ${stu.fullName},\n\nYour registered school (${school.schoolName}) updated the following permitted details: ${Object.keys(diff).join(', ')}.\n\nIf anything looks incorrect, submit an edit request from your Student Dashboard.`,
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, student: updated, message: 'Student details updated successfully.' });
  }

  // ===== 2. STRICT MATRIX: Edit Request Approval is SUPER ADMIN ONLY! =====
  if (action === 'APPROVE' || action === 'REJECT') {
    return NextResponse.json(
      { error: 'Edit request approval is exclusively restricted to Super Admin. This information can only be modified by the Super Admin.' },
      { status: 403 }
    );
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
