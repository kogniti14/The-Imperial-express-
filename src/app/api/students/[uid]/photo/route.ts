import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession, requireAuth, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { decodePhotoDataUri, validatePhotoDataUri } from '@/lib/student-photo';

export const dynamic = 'force-dynamic';

/**
 * Single-Source-of-Truth Student Passport Photograph Endpoint.
 * Strictly identifies students by unique Student UID (never by name).
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const { uid } = await context.params;
  const studentUid = decodeURIComponent(uid).trim();
  const wantMeta = new URL(req.url).searchParams.get('meta') === '1';

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required to view student photographs.' }, { status: 401 });
  }

  const student = await prisma.studentProfile.findUnique({
    where: { studentUid },
    select: {
      id: true,
      userId: true,
      schoolId: true,
      studentUid: true,
      fullName: true,
      photoUrl: true,
      photoStatus: true,
      photoUploadedAt: true,
      photoUpdatedAt: true,
      photoRemarks: true,
      photoHistory: {
        select: { id: true, status: true, reason: true, changedByName: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 15,
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
  }

  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(session.role);
  const isOwner = student.userId === session.userId;
  const isSchool = Boolean(session.schoolId && student.schoolId === session.schoolId);

  if (!isAdmin && !isOwner && !isSchool) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  if (wantMeta) {
    return NextResponse.json({
      studentUid: student.studentUid,
      fullName: student.fullName,
      hasPhoto: Boolean(student.photoUrl),
      photoStatus: student.photoUrl ? student.photoStatus : 'PENDING',
      photoUploadedAt: student.photoUploadedAt,
      photoUpdatedAt: student.photoUpdatedAt,
      photoRemarks: student.photoRemarks,
      history: student.photoHistory,
    });
  }

  if (!student.photoUrl) {
    return NextResponse.json({ error: 'Photograph Pending' }, { status: 404 });
  }

  const decoded = decodePhotoDataUri(student.photoUrl);
  if (!decoded) {
    // Support legacy external http(s) URLs gracefully
    if (/^https?:\/\//i.test(student.photoUrl)) {
      return NextResponse.redirect(student.photoUrl);
    }
    return NextResponse.json({ error: 'Invalid stored photograph.' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(decoded.buffer), {
    headers: {
      'Content-Type': decoded.mime,
      'Content-Length': String(decoded.buffer.length),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  });
}

/**
 * Upload/Replace photograph or change verification status (VERIFIED / PENDING / REJECTED).
 * Preserves previous photograph safely in StudentPhotoHistory!
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { uid } = await context.params;
  const studentUid = decodeURIComponent(uid).trim();
  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);

  const student = await prisma.studentProfile.findUnique({
    where: { studentUid },
    select: { id: true, userId: true, studentUid: true, fullName: true, photoUrl: true, photoStatus: true },
  });
  if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

  const isOwner = student.userId === session.userId;
  if (!isAdmin && !isOwner) {
    return NextResponse.json({ error: 'Only the student or an authorised administrator may update this photograph.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || 'upload');

    // Admin verification status change only (VERIFIED / PENDING / REJECTED)
    if (action === 'update_status') {
      if (!isAdmin) {
        return NextResponse.json({ error: 'Only administrators can verify or reject photographs.' }, { status: 403 });
      }
      const nextStatus = String(body.photoStatus || '').toUpperCase();
      if (!['VERIFIED', 'PENDING', 'REJECTED'].includes(nextStatus)) {
        return NextResponse.json({ error: 'Invalid photo status.' }, { status: 400 });
      }
      const remarks = typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 240) : null;
      const updated = await prisma.studentProfile.update({
        where: { id: student.id },
        data: { photoStatus: nextStatus, photoRemarks: remarks, photoUpdatedAt: new Date() },
        select: { id: true, studentUid: true, photoStatus: true, photoRemarks: true, photoUpdatedAt: true },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: student.userId,
        action: `STUDENT_PHOTO_${nextStatus}`,
        entity: 'StudentProfile',
        entityId: student.id,
        previousValues: { photoStatus: student.photoStatus },
        newValues: { photoStatus: nextStatus, remarks },
        status: 'SUCCESS',
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
      });
      return NextResponse.json({ success: true, student: updated, message: `Photograph marked as ${nextStatus}.` });
    }

    // Upload / Replace photograph
    const check = validatePhotoDataUri(body.photoDataUri);
    if (!check.valid) {
      return NextResponse.json({ error: check.error || 'Passport Size Photograph is Required.' }, { status: 400 });
    }
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : isAdmin ? 'Admin photograph update' : 'Student uploaded photograph';
    const now = new Date();

    // Preserve previous photograph securely in StudentPhotoHistory!
    if (student.photoUrl) {
      await prisma.studentPhotoHistory.create({
        data: {
          studentId: student.id,
          photoData: student.photoUrl,
          status: 'REPLACED',
          reason,
          changedById: session.userId,
          changedByName: session.name || session.email,
        },
      });
    }

    const nextStatus = isAdmin
      ? (['VERIFIED', 'PENDING', 'REJECTED'].includes(String(body.photoStatus || '').toUpperCase())
          ? String(body.photoStatus).toUpperCase()
          : 'VERIFIED')
      : 'VERIFIED';

    const autoRemarks =
      typeof body.remarks === 'string' && body.remarks.trim()
        ? body.remarks.trim().slice(0, 240)
        : !isAdmin
        ? 'Automatically verified upon valid image upload'
        : null;

    const updated = await prisma.studentProfile.update({
      where: { id: student.id },
      data: {
        photoUrl: String(body.photoDataUri).trim(),
        photoStatus: nextStatus,
        photoUploadedAt: student.photoUrl ? undefined : now,
        photoUpdatedAt: now,
        photoRemarks: autoRemarks,
      },
      select: {
        id: true,
        studentUid: true,
        photoStatus: true,
        photoUploadedAt: true,
        photoUpdatedAt: true,
      },
    });

    await writeAuditLog({
      userId: session.userId,
      targetUserId: student.userId,
      action: student.photoUrl ? 'STUDENT_PHOTO_REPLACED' : 'STUDENT_PHOTO_UPLOADED',
      entity: 'StudentProfile',
      entityId: student.id,
      details: { studentUid: student.studentUid, mime: check.mime, sizeBytes: check.sizeBytes, nextStatus, reason },
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json({
      success: true,
      student: updated,
      photoUrl: `/api/students/${encodeURIComponent(student.studentUid)}/photo?v=${now.getTime()}`,
      message: isAdmin
        ? `Photograph updated & marked ${nextStatus}. Reflects automatically across all modules!`
        : 'Passport photograph uploaded and automatically verified across all modules!',
    });
  } catch (err) {
    console.error('Student photo POST error:', err);
    return NextResponse.json({ error: 'Unable to save student photograph.' }, { status: 500 });
  }
}
