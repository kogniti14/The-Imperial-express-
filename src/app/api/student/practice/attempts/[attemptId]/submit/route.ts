import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import { finalizeAndEvaluateAttempt, PRACTICE_LOCKED_COMPLETED_MESSAGE } from '@/lib/practice-engine';

export const runtime = 'nodejs';

export async function POST(
  _req: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const { attemptId } = await context.params;

  const student = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });
  if (!student) return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });

  const existing = await prisma.practiceAttempt.findUnique({ where: { id: attemptId } });
  if (!existing || existing.studentId !== student.id) {
    return NextResponse.json({ error: 'Forbidden or attempt not found.' }, { status: 403 });
  }

  // Prevent duplicate submission cleanly
  if (existing.status === 'COMPLETED') {
    return NextResponse.json({
      success: true,
      alreadyCompleted: true,
      message: PRACTICE_LOCKED_COMPLETED_MESSAGE,
      attempt: existing,
    });
  }

  try {
    const res = await finalizeAndEvaluateAttempt(attemptId);
    await writeAuditLog({
      userId: session.userId,
      action: 'PRACTICE_ATTEMPT_COMPLETED',
      entity: 'PracticeAttempt',
      entityId: attemptId,
      details: {
        setId: existing.setId,
        marksObtained: res.attempt.marksObtained,
        totalMarks: res.attempt.totalMarks,
        percentage: res.attempt.percentage,
      },
    });
    return NextResponse.json({
      success: true,
      alreadyCompleted: res.alreadyCompleted,
      message: PRACTICE_LOCKED_COMPLETED_MESSAGE,
      attempt: res.attempt,
    });
  } catch (err) {
    console.error('[practice/submit] Evaluation error:', err);
    return NextResponse.json(
      { error: 'Technical error during evaluation. Your saved answers are safe and the next set remains locked. Please retry submission.' },
      { status: 500 }
    );
  }
}
