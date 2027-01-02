import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  ALL_REQUESTABLE_STUDENT_FIELDS,
  sanitizeStudentFieldValue,
  SCHOOL_EDITABLE_STUDENT_FIELDS,
} from '@/lib/student-edit-policy';
import {
  getAuthorizedSchoolEditableFields,
  SCHOOL_EDITABLE_FIELDS_SETTING_KEY,
} from '@/lib/student-edit-policy-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const statusFilter = (req.nextUrl.searchParams.get('status') || 'ALL').toUpperCase();
  const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();

  const [requests, schools, students, authorizedSchoolFields] = await Promise.all([
    prisma.studentEditRequest.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    }),
    prisma.school.findMany({
      where: { status: 'APPROVED' },
      select: { id: true, schoolCode: true, schoolName: true, city: true, state: true },
      orderBy: { schoolName: 'asc' },
    }),
    prisma.studentProfile.findMany({
      select: {
        id: true,
        studentUid: true,
        fullName: true,
        currentClass: true,
        section: true,
        schoolId: true,
        schoolName: true,
        board: true,
        academicSession: true,
        parentName: true,
        parentMobile: true,
        dateOfBirth: true,
        gender: true,
        schoolAddress: true,
        city: true,
        district: true,
        state: true,
        pinCode: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    }),
    getAuthorizedSchoolEditableFields(),
  ]);

  let filtered = requests;
  if (statusFilter !== 'ALL') filtered = filtered.filter((r) => r.status === statusFilter);
  if (q) {
    filtered = filtered.filter(
      (r) =>
        r.requestCode.toLowerCase().includes(q) ||
        r.studentName.toLowerCase().includes(q) ||
        r.studentUid.toLowerCase().includes(q)
    );
  }

  return NextResponse.json({
    summary: {
      total: requests.length,
      pending: requests.filter((r) => r.status === 'PENDING').length,
      underReview: requests.filter((r) => r.status === 'UNDER_REVIEW').length,
      additionalInfo: requests.filter((r) => r.status === 'ADDITIONAL_INFO_REQUIRED').length,
      schoolChangePending: requests.filter((r) => r.status === 'PENDING' && r.requiresSuperAdmin).length,
      approved: requests.filter((r) => r.status === 'APPROVED').length,
      rejected: requests.filter((r) => r.status === 'REJECTED').length,
    },
    authorizedSchoolFields,
    requests: filtered.map(({ supportingDocData, ...r }) => ({
      ...r,
      hasSupportingDoc: Boolean(supportingDocData),
      changes: JSON.parse(r.requestedChangesJson || '{}'),
    })),
    schools,
    students,
  });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || '').toUpperCase();
  const allowedFields = new Set<string>(ALL_REQUESTABLE_STUDENT_FIELDS);

  // ===== 0. CONFIGURE SCHOOL-EDITABLE STUDENT FIELDS (Super Admin Exclusive) =====
  if (action === 'SAVE_SCHOOL_FIELDS') {
    const pool = new Set<string>(SCHOOL_EDITABLE_STUDENT_FIELDS);
    const nextFields = Array.isArray(body.fields)
      ? body.fields.map(String).filter((f: string) => pool.has(f))
      : [];
    await prisma.systemSetting.upsert({
      where: { key: SCHOOL_EDITABLE_FIELDS_SETTING_KEY },
      create: {
        key: SCHOOL_EDITABLE_FIELDS_SETTING_KEY,
        value: JSON.stringify(nextFields),
        group: 'PERMISSIONS',
        description: 'Student profile fields authorised by Super Admin for direct School Portal editing.',
      },
      update: { value: JSON.stringify(nextFields) },
    });
    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_EDITABLE_FIELDS_UPDATED',
      entity: 'SystemSetting',
      entityId: SCHOOL_EDITABLE_FIELDS_SETTING_KEY,
      details: { fields: nextFields },
    });
    return NextResponse.json({ success: true, authorizedSchoolFields: nextFields, message: 'School-editable field permissions saved.' });
  }

  // ===== 0B. STATUS TRANSITIONS: UNDER_REVIEW / ADDITIONAL_INFO_REQUIRED =====
  if (action === 'UNDER_REVIEW' || action === 'REQUEST_INFO') {
    const requestId = String(body.requestId || '');
    const remarks = String(body.remarks || '').trim().slice(0, 400) || null;
    const reqRow = await prisma.studentEditRequest.findUnique({ where: { id: requestId } });
    if (!reqRow) return NextResponse.json({ error: 'Request not found.' }, { status: 404 });
    const nextStatus = action === 'UNDER_REVIEW' ? 'UNDER_REVIEW' : 'ADDITIONAL_INFO_REQUIRED';
    await prisma.studentEditRequest.update({
      where: { id: reqRow.id },
      data: {
        status: nextStatus,
        reviewerId: session.userId,
        reviewerName: session.name,
        reviewerRole: session.role,
        reviewerRemarks: remarks,
        reviewedAt: new Date(),
      },
    });
    const stuUser = await prisma.user.findUnique({ where: { id: reqRow.userId }, select: { email: true } });
    if (stuUser?.email) {
      await sendEmailNotification({
        to: stuUser.email,
        eventType: `STUDENT_EDIT_${nextStatus}`,
        userType: 'STUDENT',
        relatedEntity: 'StudentEditRequest',
        relatedId: reqRow.requestCode,
        subject: `Edit Request ${reqRow.requestCode} — ${nextStatus.replace(/_/g, ' ')}`,
        message: `Dear ${reqRow.studentName},\n\nYour edit request ${reqRow.requestCode} status is now: ${nextStatus.replace(/_/g, ' ')}.\n${remarks ? `Notes: ${remarks}\n` : ''}\nOriginal details remain unchanged until approved.`,
      }).catch(() => {});
    }
    return NextResponse.json({ success: true, message: `Request ${reqRow.requestCode} marked ${nextStatus}.` });
  }

  // ===== 1. SUPER ADMIN FULL DIRECT EDIT (Including School Transfer!) =====
  if (action === 'FULL_EDIT') {
    const studentId = String(body.studentId || '');
    const updatesRaw = (body.updates && typeof body.updates === 'object') ? body.updates as Record<string, unknown> : {};
    const reason = String(body.reason || 'Super Admin full profile update').trim().slice(0, 400);
    const syncRegistrations = body.syncRegistrations !== false;

    const stu = await prisma.studentProfile.findUnique({ where: { id: studentId } });
    if (!stu) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

    const data: Record<string, any> = {};
    const diff: Record<string, { from: string; to: string }> = {};

    for (const [k, rawVal] of Object.entries(updatesRaw)) {
      if (!allowedFields.has(k)) continue;
      if (k === 'schoolId') {
        const nextSchoolId = String(rawVal || '').trim() || null;
        if (nextSchoolId !== (stu.schoolId || null)) {
          if (nextSchoolId) {
            const targetSch = await prisma.school.findUnique({ where: { id: nextSchoolId } });
            if (!targetSch) return NextResponse.json({ error: 'Selected target school not found.' }, { status: 404 });
            data.schoolId = targetSch.id;
            data.schoolName = targetSch.schoolName;
            diff.schoolId = { from: stu.schoolId || 'Unlinked', to: `${targetSch.schoolCode} (${targetSch.schoolName})` };
          } else {
            data.schoolId = null;
            diff.schoolId = { from: stu.schoolId || 'Unlinked', to: 'Unlinked' };
          }
        }
        continue;
      }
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
      return NextResponse.json({ error: 'No changes detected.' }, { status: 400 });
    }

    const updated = await prisma.studentProfile.update({ where: { id: stu.id }, data });
    if (data.fullName) {
      await prisma.user.update({ where: { id: stu.userId }, data: { name: String(data.fullName) } }).catch(() => {});
    }
    if (syncRegistrations && Object.prototype.hasOwnProperty.call(data, 'schoolId')) {
      await prisma.registration.updateMany({
        where: { studentId: stu.id },
        data: { schoolId: data.schoolId },
      });
    }

    // Notify student + old school + new school on school transfer!
    if (Object.prototype.hasOwnProperty.call(data, 'schoolId')) {
      const [stuUser, oldSch, newSch] = await Promise.all([
        prisma.user.findUnique({ where: { id: stu.userId }, select: { email: true } }),
        stu.schoolId ? prisma.school.findUnique({ where: { id: stu.schoolId }, select: { schoolEmail: true, schoolName: true } }) : null,
        data.schoolId ? prisma.school.findUnique({ where: { id: data.schoolId }, select: { schoolEmail: true, schoolName: true, schoolCode: true } }) : null,
      ]);
      if (stuUser?.email) {
        await sendEmailNotification({
          to: stuUser.email,
          eventType: 'SCHOOL_TRANSFER_COMPLETED',
          userType: 'STUDENT',
          relatedEntity: 'StudentProfile',
          relatedId: stu.studentUid,
          subject: `School Mapping Updated – ${stu.studentUid}`,
          message: `Dear ${stu.fullName},\n\nSuper Admin has updated your school mapping to ${newSch ? `${newSch.schoolName} (${newSch.schoolCode})` : 'Unlinked'}. Your Student ID (${stu.studentUid}), exam registrations, payments, practice scores, and certificates are completely preserved.`,
        }).catch(() => {});
      }
      if (oldSch?.schoolEmail) {
        await sendEmailNotification({
          to: oldSch.schoolEmail,
          eventType: 'SCHOOL_TRANSFER_OLD_SCHOOL',
          userType: 'SCHOOL',
          relatedEntity: 'StudentProfile',
          relatedId: stu.studentUid,
          subject: `Student Transfer Notice – ${stu.studentUid}`,
          message: `Student ${stu.fullName} (${stu.studentUid}) has been transferred to another school by Super Admin. Previous historical records remain preserved.`,
        }).catch(() => {});
      }
      if (newSch?.schoolEmail) {
        await sendEmailNotification({
          to: newSch.schoolEmail,
          eventType: 'SCHOOL_TRANSFER_NEW_SCHOOL',
          userType: 'SCHOOL',
          relatedEntity: 'StudentProfile',
          relatedId: stu.studentUid,
          subject: `New Student Assigned – ${stu.studentUid}`,
          message: `Student ${stu.fullName} (${stu.studentUid}) has been mapped to your school (${newSch.schoolName}) by Super Admin.`,
        }).catch(() => {});
      }
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'SUPER_ADMIN_FULL_STUDENT_EDIT',
      entity: 'StudentProfile',
      entityId: stu.id,
      details: { studentUid: stu.studentUid, reason, syncRegistrations, changes: diff },
    });

    return NextResponse.json({ success: true, student: updated, message: 'Student details updated (full Super Admin access) and audited.' });
  }

  // ===== 2. SUPER ADMIN APPROVE / REJECT ANY EDIT REQUEST (Incl. School Change!) =====
  if (action === 'APPROVE' || action === 'REJECT') {
    const requestId = String(body.requestId || '');
    const remarks = String(body.remarks || '').trim().slice(0, 400) || null;
    const reqRow = await prisma.studentEditRequest.findUnique({ where: { id: requestId } });
    if (!reqRow) return NextResponse.json({ error: 'Request not found.' }, { status: 404 });
    if (reqRow.status !== 'PENDING') return NextResponse.json({ error: 'Already processed.' }, { status: 409 });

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
      if (!allowedFields.has(k)) continue;
      if (k === 'schoolId') {
        const target = await prisma.school.findFirst({ where: { OR: [{ id: v.to }, { schoolCode: v.to }] } });
        if (target) {
          data.schoolId = target.id;
          data.schoolName = target.schoolName;
        }
        continue;
      }
      const cleaned = sanitizeStudentFieldValue(k, v.to);
      if (cleaned !== undefined) data[k] = cleaned;
    }

    const prevSchoolId = reqRow.schoolId;
    const newSchoolId = Object.prototype.hasOwnProperty.call(data, 'schoolId') ? data.schoolId : reqRow.schoolId;

    await prisma.$transaction([
      ...(Object.keys(data).length > 0 ? [prisma.studentProfile.update({ where: { id: reqRow.studentId }, data })] : []),
      prisma.studentEditRequest.update({
        where: { id: reqRow.id },
        data: {
          status: 'APPROVED',
          reviewerId: session.userId,
          reviewerName: session.name,
          reviewerRole: session.role,
          reviewerRemarks: remarks,
          reviewedAt: now,
          previousSchoolId: prevSchoolId,
          newSchoolId,
        },
      }),
    ]);

    if (Object.prototype.hasOwnProperty.call(data, 'schoolId')) {
      await prisma.registration.updateMany({
        where: { studentId: reqRow.studentId },
        data: { schoolId: data.schoolId },
      });
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'SUPER_ADMIN_APPROVED_STUDENT_EDIT_REQUEST',
      entity: 'StudentEditRequest',
      entityId: reqRow.id,
      details: { requestCode: reqRow.requestCode, studentUid: reqRow.studentUid, changes },
    });

    return NextResponse.json({ success: true, message: `Request ${reqRow.requestCode} approved and applied!` });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
