import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import { normalizeIdentityStatus } from '@/lib/identity-verification-constants';

const respondSchema = z.object({
  message: z.string().min(5, 'Please provide a clear response (at least 5 characters).').max(1500),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = respondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid response.' },
      { status: 400 }
    );
  }

  const student = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });
  if (!student) {
    return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
  }

  const prevStatus = normalizeIdentityStatus(student.identityVerificationStatus);
  if (prevStatus === 'VERIFIED') {
    return NextResponse.json({ error: 'Your identity is already verified.' }, { status: 400 });
  }

  // Student submission NEVER sets VERIFIED — it moves back to REVIEW_REQUIRED / PENDING_VERIFICATION for human review!
  const newStatus = prevStatus === 'ADDITIONAL_INFO_REQUIRED' ? 'REVIEW_REQUIRED' : prevStatus;

  const [updated, event] = await prisma.$transaction([
    prisma.studentProfile.update({
      where: { id: student.id },
      data: {
        identityVerificationStatus: newStatus,
      },
    }),
    prisma.studentIdentityVerificationEvent.create({
      data: {
        studentId: student.id,
        studentUid: student.studentUid,
        schoolId: student.schoolId || null,
        requestCode: student.identityRequestCode,
        actorUserId: session.userId,
        actorName: student.fullName,
        actorRole: 'STUDENT',
        action: 'STUDENT_INFO_SUBMITTED',
        previousStatus: prevStatus,
        newStatus,
        reason: parsed.data.message.trim(),
      },
    }),
  ]);

  await writeAuditLog({
    userId: session.userId,
    action: 'STUDENT_IDENTITY_INFO_SUBMITTED',
    entity: 'StudentProfile',
    entityId: student.id,
    details: { studentUid: student.studentUid, previousStatus: prevStatus, newStatus },
  });

  return NextResponse.json({
    success: true,
    identityVerificationStatus: updated.identityVerificationStatus,
    event,
  });
}
