import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import { SCHOOL_STATUS_META } from '@/lib/school-validation';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'ADDITIONAL_DOCS_REQUIRED',
  'SUSPENDED',
] as const;

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'SCHOOL_COORDINATOR']);
  if (errorResponse) return errorResponse;

  const { id: schoolId } = await context.params;
  if (session.role === 'SCHOOL_COORDINATOR' && session.schoolId !== schoolId) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    include: {
      user: { select: { name: true, email: true, mobile: true, isActive: true } },
      photos: {
        select: {
          id: true, category: true, label: true, mimeType: true, sizeBytes: true,
          status: true, remarks: true, uploadedAt: true, updatedAt: true,
        },
        orderBy: { uploadedAt: 'asc' },
      },
      documents: {
        select: {
          id: true, docType: true, label: true, fileName: true, mimeType: true, sizeBytes: true,
          status: true, remarks: true, uploadedAt: true, updatedAt: true,
        },
        orderBy: { uploadedAt: 'asc' },
      },
      verificationHistory: {
        orderBy: { createdAt: 'desc' },
        take: 40,
      },
      _count: { select: { students: true, registrations: true, teachers: true } },
    },
  });

  if (!school) return NextResponse.json({ error: 'School not found.' }, { status: 404 });

  const { logoData, ...safeSchool } = school;
  const classBreakdown = await prisma.studentProfile.groupBy({
    by: ['currentClass'],
    where: { schoolId },
    _count: { _all: true },
    orderBy: { currentClass: 'asc' },
  });

  return NextResponse.json({
    school: { ...safeSchool, hasLogo: Boolean(logoData) },
    classBreakdown: classBreakdown.map((c) => ({ classLevel: c.currentClass, count: c._count._all })),
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const { id: schoolId } = await context.params;
  const school = await prisma.school.findUnique({ where: { id: schoolId } });
  if (!school) return NextResponse.json({ error: 'School not found.' }, { status: 404 });

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'set_status') {
      const nextStatus = String(body.status || '').toUpperCase();
      if (!VALID_STATUSES.includes(nextStatus as any)) {
        return NextResponse.json({ error: 'Invalid verification status.' }, { status: 400 });
      }
      const remarks = typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 500) : null;
      const now = new Date();

      const updated = await prisma.school.update({
        where: { id: schoolId },
        data: {
          status: nextStatus,
          remarks,
          ...(nextStatus === 'APPROVED'
            ? { verifiedAt: now, verifiedById: session.userId, verifiedByName: session.name || session.email }
            : {}),
        },
      });

      if (nextStatus === 'APPROVED') {
        await prisma.user.update({
          where: { id: school.userId },
          data: {
            profileStatus: 'COMPLETED',
            dashboardAccessStatus: 'ACTIVE',
            verificationStatus: 'VERIFIED',
            accessStatusReason: null,
            profileCompletedAt: now,
          },
        }).catch(() => {});
      } else if (nextStatus === 'REJECTED') {
        await prisma.user.update({
          where: { id: school.userId },
          data: {
            dashboardAccessStatus: 'RESTRICTED',
            verificationStatus: 'REJECTED',
            accessStatusReason: remarks || 'School verification rejected by Super Admin.',
          },
        }).catch(() => {});
      }

      await prisma.schoolVerificationHistory.create({
        data: {
          schoolId,
          previousStatus: school.status,
          newStatus: nextStatus,
          remarks,
          actorId: session.userId,
          actorName: session.name || session.email,
        },
      });

      await writeAuditLog({
        userId: session.userId,
        targetUserId: school.userId,
        targetEmail: school.schoolEmail,
        action: `SCHOOL_STATUS_${nextStatus}`,
        entity: 'School',
        entityId: schoolId,
        previousValues: { status: school.status },
        newValues: { status: nextStatus, remarks },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      const statusLabel = SCHOOL_STATUS_META[nextStatus]?.label || nextStatus;
      await sendEmailNotification({
        to: school.schoolEmail,
        subject: `School Verification Update: ${statusLabel} – ${school.schoolCode}`,
        message: [
          `Dear ${school.coordinatorName || school.principalName},`,
          '',
          `Your institutional verification status for ${school.schoolName} (${school.schoolCode}) has been updated to: ${statusLabel}.`,
          ...(remarks ? [`Remarks: ${remarks}`] : []),
          '',
          nextStatus === 'APPROVED'
            ? 'Your School Portal is now unlocked! You may sign in and register students for THE IMPERIAL EXPRESS assessments.'
            : 'Please review the remarks above or reply to info@theimperialexpress.com for assistance.',
        ].join('\n'),
      }).catch(() => {});

      return NextResponse.json({
        success: true,
        school: updated,
        message: `School status updated to ${statusLabel}.`,
      });
    }

    if (action === 'verify_photo') {
      const photoId = String(body.photoId || '');
      const status = String(body.status || '').toUpperCase();
      if (!['VERIFIED', 'PENDING', 'REJECTED'].includes(status)) {
        return NextResponse.json({ error: 'Invalid photo status.' }, { status: 400 });
      }
      const remarks = typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 240) : null;
      const updated = await prisma.schoolPhoto.update({
        where: { id: photoId },
        data: { status, remarks },
        select: { id: true, category: true, label: true, status: true, remarks: true },
      });
      await writeAuditLog({
        userId: session.userId,
        action: `SCHOOL_PHOTO_${status}`,
        entity: 'SchoolPhoto',
        entityId: photoId,
        newValues: { schoolId, category: updated.category, status, remarks },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, photo: updated, message: `Photograph marked ${status}.` });
    }

    if (action === 'verify_document') {
      const docId = String(body.docId || '');
      const status = String(body.status || '').toUpperCase();
      if (!['VERIFIED', 'PENDING', 'REJECTED'].includes(status)) {
        return NextResponse.json({ error: 'Invalid document status.' }, { status: 400 });
      }
      const remarks = typeof body.remarks === 'string' ? body.remarks.trim().slice(0, 240) : null;
      const updated = await prisma.schoolDocument.update({
        where: { id: docId },
        data: { status, remarks },
        select: { id: true, docType: true, label: true, fileName: true, status: true, remarks: true },
      });
      await writeAuditLog({
        userId: session.userId,
        action: `SCHOOL_DOC_${status}`,
        entity: 'SchoolDocument',
        entityId: docId,
        newValues: { schoolId, docType: updated.docType, status, remarks },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, document: updated, message: `Document marked ${status}.` });
    }

    return NextResponse.json({ error: 'Unsupported verification action.' }, { status: 400 });
  } catch (err) {
    console.error('School verification POST error:', err);
    return NextResponse.json({ error: 'Unable to update school verification.' }, { status: 500 });
  }
}
