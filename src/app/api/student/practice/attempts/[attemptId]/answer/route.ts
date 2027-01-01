import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile } from '@/lib/auth';
import { finalizeAndEvaluateAttempt } from '@/lib/practice-engine';

export const runtime = 'nodejs';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const { attemptId } = await context.params;

  const student = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });
  if (!student) return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });

  const attempt = await prisma.practiceAttempt.findUnique({ where: { id: attemptId } });
  if (!attempt || attempt.studentId !== student.id) {
    return NextResponse.json({ error: 'Forbidden or attempt not found.' }, { status: 403 });
  }
  if (attempt.status === 'COMPLETED') {
    return NextResponse.json({ error: 'Attempt is permanently completed and locked.', code: 'ALREADY_COMPLETED' }, { status: 409 });
  }

  // Server-side timer expiry check
  if (attempt.expiresAt && attempt.expiresAt.getTime() <= Date.now()) {
    const finalized = await finalizeAndEvaluateAttempt(attempt.id);
    return NextResponse.json(
      { error: 'Time expired — your saved answers have been automatically submitted and evaluated.', code: 'TIME_EXPIRED', attempt: finalized.attempt },
      { status: 409 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const questionId = String(body.questionId || '');
  const selectedOption = body.selectedOption ? String(body.selectedOption).toUpperCase() : null;
  const markedForReview = typeof body.markedForReview === 'boolean' ? body.markedForReview : undefined;

  if (!questionId) return NextResponse.json({ error: 'Question ID required.' }, { status: 400 });
  if (selectedOption && !['A', 'B', 'C', 'D'].includes(selectedOption)) {
    return NextResponse.json({ error: 'Invalid option.' }, { status: 400 });
  }

  const q = await prisma.practiceQuestion.findFirst({ where: { id: questionId, setId: attempt.setId } });
  if (!q) return NextResponse.json({ error: 'Question does not belong to this set.' }, { status: 400 });

  const now = new Date();
  await prisma.$transaction([
    prisma.practiceAnswer.upsert({
      where: { attemptId_questionId: { attemptId: attempt.id, questionId } },
      create: {
        attemptId: attempt.id,
        questionId,
        selectedOption,
        markedForReview: Boolean(markedForReview),
        savedAt: now,
      },
      update: {
        ...(body.selectedOption !== undefined ? { selectedOption } : {}),
        ...(markedForReview !== undefined ? { markedForReview } : {}),
        savedAt: now,
      },
    }),
    prisma.practiceAttempt.update({
      where: { id: attempt.id },
      data: { lastSavedAt: now },
    }),
  ]);

  return NextResponse.json({ success: true, savedAt: now.toISOString() });
}
