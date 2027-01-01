import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile } from '@/lib/auth';
import { finalizeAndEvaluateAttempt } from '@/lib/practice-engine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const { attemptId } = await context.params;

  let attempt = await prisma.practiceAttempt.findUnique({
    where: { id: attemptId },
    include: {
      practiceSet: {
        include: {
          questions: { orderBy: { orderIndex: 'asc' } },
        },
      },
      answers: true,
    },
  });

  if (!attempt) {
    return NextResponse.json({ error: 'Practice attempt not found.' }, { status: 404 });
  }

  const isAdmin = session.role === 'SUPER_ADMIN' || session.role === 'ADMIN';
  const student = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });

  // Strict privacy: another student can NEVER view someone else's attempt or results!
  if (!isAdmin && (!student || attempt.studentId !== student.id)) {
    return NextResponse.json({ error: 'Forbidden: You do not have permission to access this attempt.' }, { status: 403 });
  }

  // Server-side timer check: auto-submit & evaluate if expired!
  if (
    attempt.status === 'IN_PROGRESS' &&
    attempt.expiresAt &&
    attempt.expiresAt.getTime() <= Date.now()
  ) {
    await finalizeAndEvaluateAttempt(attempt.id);
    attempt = await prisma.practiceAttempt.findUnique({
      where: { id: attemptId },
      include: {
        practiceSet: { include: { questions: { orderBy: { orderIndex: 'asc' } } } },
        answers: true,
      },
    });
    if (!attempt) return NextResponse.json({ error: 'Attempt unavailable.' }, { status: 500 });
  }

  const ownerStudent = student && student.id === attempt.studentId
    ? student
    : await prisma.studentProfile.findUnique({ where: { id: attempt.studentId }, select: { fullName: true, studentUid: true, currentClass: true } });

  const ansByQ = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const isCompleted = attempt.status === 'COMPLETED';
  const reveal = isCompleted && (attempt.practiceSet.revealAnswers || isAdmin);

  // NEVER leak correctOption or explanation before completion or if Super Admin hides answer review!
  const questions = attempt.practiceSet.questions.map((q) => {
    const a = ansByQ.get(q.id);
    return {
      id: q.id,
      orderIndex: q.orderIndex,
      questionText: q.questionText,
      optionA: q.optionA,
      optionB: q.optionB,
      optionC: q.optionC,
      optionD: q.optionD,
      marks: q.marks,
      selectedOption: a?.selectedOption || null,
      markedForReview: Boolean(a?.markedForReview),
      ...(reveal
        ? {
            correctOption: q.correctOption,
            explanation: q.explanation,
            isCorrect: a?.isCorrect ?? null,
            marksAwarded: a?.marksAwarded ?? 0,
          }
        : {}),
    };
  });

  return NextResponse.json({
    attempt: {
      id: attempt.id,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      incorrectCount: attempt.incorrectCount,
      unansweredCount: attempt.unansweredCount,
      marksObtained: attempt.marksObtained,
      totalMarks: attempt.totalMarks,
      percentage: attempt.percentage,
      timeTakenSeconds: attempt.timeTakenSeconds,
      serverNow: new Date().toISOString(),
    },
    set: {
      id: attempt.practiceSet.id,
      setCode: attempt.practiceSet.setCode,
      title: attempt.practiceSet.title,
      setType: attempt.practiceSet.setType,
      subject: attempt.practiceSet.subject,
      classLevel: attempt.practiceSet.classLevel,
      durationMinutes: attempt.practiceSet.durationMinutes,
      marksPerCorrect: attempt.practiceSet.marksPerCorrect,
      negativeMarks: attempt.practiceSet.negativeMarks,
      revealAnswers: reveal,
    },
    student: ownerStudent
      ? { fullName: ownerStudent.fullName, studentUid: ownerStudent.studentUid, currentClass: ownerStudent.currentClass }
      : null,
    questions,
  });
}
