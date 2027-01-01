import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  getSchoolVerificationDeadlineHours,
  logVerificationEvent,
  validateSchoolIdCardDataUri,
} from '@/lib/school-verification';

export const runtime = 'nodejs';

/**
 * Student resubmits a corrected School ID Card when status is CORRECTION_REQUIRED.
 * Students can NEVER change schoolId through this route!
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const { id } = await context.params;

  const reg = await prisma.registration.findUnique({
    where: { id },
    include: {
      student: { include: { user: true } },
      school: true,
      examination: true,
    },
  });
  if (!reg) return NextResponse.json({ error: 'Registration not found.' }, { status: 404 });
  if (reg.student.userId !== session.userId && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }
  if (reg.schoolVerificationStatus !== 'CORRECTION_REQUIRED') {
    return NextResponse.json({ error: 'This application is not awaiting a correction.' }, { status: 400 });
  }

  const body = await req.json();
  const idCardCheck = validateSchoolIdCardDataUri(body.schoolIdCardDataUri);
  if (!idCardCheck.valid) {
    return NextResponse.json({ error: idCardCheck.error }, { status: 400 });
  }
  const note = String(body.note || '').trim().slice(0, 400);
  const now = new Date();
  const deadlineHours = await getSchoolVerificationDeadlineHours();
  const dueAt = new Date(now.getTime() + deadlineHours * 60 * 60 * 1000);

  await prisma.registration.update({
    where: { id: reg.id },
    data: {
      schoolIdCardData: idCardCheck.dataUri,
      schoolIdCardFileName: String(body.schoolIdCardFileName || 'school-id-card-corrected').slice(0, 120),
      schoolIdCardMimeType: idCardCheck.mimeType,
      schoolIdCardSizeBytes: idCardCheck.sizeBytes,
      schoolIdCardUploadedAt: now,
      status: 'PENDING_SCHOOL_VERIFICATION',
      schoolVerificationStatus: 'RESUBMITTED',
      applicationStatus: 'RESUBMITTED',
      resubmittedAt: now,
      verificationDueAt: dueAt,
      verificationRemarks: note || 'Student resubmitted corrected School ID Card.',
    },
  });

  await logVerificationEvent({
    registrationId: reg.id,
    schoolId: reg.schoolId,
    actorUserId: session.userId,
    actorName: reg.student.fullName,
    actorRole: 'STUDENT',
    action: 'RESUBMITTED',
    previousStatus: 'CORRECTION_REQUIRED',
    newStatus: 'RESUBMITTED',
    remarks: note || 'Corrected School ID Card uploaded by student.',
  });

  await writeAuditLog({
    userId: session.userId,
    action: 'STUDENT_VERIFICATION_RESUBMITTED',
    entity: 'Registration',
    entityId: reg.id,
    details: { regNumber: reg.regNumber },
  });

  if (reg.school?.schoolEmail) {
    await sendEmailNotification({
      to: reg.school.schoolEmail,
      eventType: 'SCHOOL_VERIFICATION_RESUBMITTED',
      userType: 'SCHOOL',
      relatedEntity: 'Registration',
      relatedId: reg.regNumber,
      subject: `Resubmitted for Verification: ${reg.regNumber} – ${reg.student.fullName}`,
      message: `${reg.student.fullName} (${reg.student.studentUid}) has uploaded a corrected School ID Card for ${reg.examination.title}. Please review it in your School Portal → Verification Requests.`,
    }).catch(() => {});
  }

  return NextResponse.json({
    success: true,
    status: 'RESUBMITTED',
    message: 'Your corrected School ID Card has been resubmitted to your school for verification.',
  });
}
