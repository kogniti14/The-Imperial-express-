import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { safeJsonParse } from '@/lib/utils';

async function finalizeAttempt(attemptId: string, status: 'SUBMITTED' | 'AUTO_SUBMITTED' = 'SUBMITTED') {
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: attemptId },
    include: { examination: true },
  });
  if (!attempt || attempt.status !== 'IN_PROGRESS') return attempt;

  const qOrder = safeJsonParse<string[]>(attempt.questionOrder, []);
  const optionOrders = safeJsonParse<Record<string, number[]>>(attempt.optionOrders, {});
  const answers = safeJsonParse<Record<string, number>>(attempt.answers, {});

  const questions = await prisma.question.findMany({ where: { id: { in: qOrder } } });
  const qMap = new Map(questions.map((q) => [q.id, q]));

  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  for (const qId of qOrder) {
    const q = qMap.get(qId);
    if (!q) continue;
    maxScore += q.marks;
    const chosenDisplayIdx = answers[qId];
    if (chosenDisplayIdx === undefined || chosenDisplayIdx === null || chosenDisplayIdx < 0) {
      unansweredCount += 1;
      continue;
    }
    const order = optionOrders[qId] || [0, 1, 2, 3];
    const originalIdx = order[chosenDisplayIdx];
    if (originalIdx === q.correctOption) {
      score += q.marks;
      correctCount += 1;
    } else {
      const neg = q.negativeMarks || attempt.examination.negativeMarking || 0;
      score -= neg;
      wrongCount += 1;
    }
  }

  return prisma.examAttempt.update({
    where: { id: attempt.id },
    data: {
      status,
      submittedAt: new Date(),
      score: Math.max(0, Math.round(score * 100) / 100),
      maxScore,
      correctCount,
      wrongCount,
      unansweredCount,
    },
    include: { examination: true },
  });
}

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  let attempt = await prisma.examAttempt.findUnique({
    where: { id },
    include: {
      examination: true,
      student: { select: { userId: true, studentUid: true, fullName: true, currentClass: true, photoUrl: true, photoStatus: true, photoUpdatedAt: true } },
    },
  });

  if (!attempt) return NextResponse.json({ error: 'Exam session not found.' }, { status: 404 });
  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
  if (attempt.student.userId !== session.userId && !isAdmin) {
    return NextResponse.json({ error: 'Unauthorized exam session access.' }, { status: 403 });
  }

  // Auto-submit if expired
  if (attempt.status === 'IN_PROGRESS' && new Date() >= attempt.expiresAt) {
    await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED');
    attempt = await prisma.examAttempt.findUnique({
      where: { id },
      include: {
        examination: true,
        student: { select: { userId: true, studentUid: true, fullName: true, currentClass: true, photoUrl: true, photoStatus: true, photoUpdatedAt: true } },
      },
    });
    if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const qOrder = safeJsonParse<string[]>(attempt.questionOrder, []);
  const optionOrders = safeJsonParse<Record<string, number[]>>(attempt.optionOrders, {});
  const answers = safeJsonParse<Record<string, number>>(attempt.answers, {});
  const markedForReview = safeJsonParse<string[]>(attempt.markedForReview, []);

  const questionsRaw = await prisma.question.findMany({ where: { id: { in: qOrder } } });
  const qMap = new Map(questionsRaw.map((q) => [q.id, q]));

  // NEVER expose correctOption or explanation before authorized release (or practice submission)
  const revealAnswers =
    attempt.status !== 'IN_PROGRESS' && (attempt.isPractice || attempt.examination.answerKeyReleased || isAdmin);

  const questions = qOrder
    .map((id, idx) => {
      const q = qMap.get(id);
      if (!q) return null;
      const origOpts = safeJsonParse<string[]>(q.options, []);
      const order = optionOrders[id] || [0, 1, 2, 3];
      const shuffledOpts = order.map((oIdx) => origOpts[oIdx] ?? '');
      const correctDisplayIdx = order.indexOf(q.correctOption);

      return {
        id: q.id,
        number: idx + 1,
        topic: q.topic,
        difficulty: q.difficulty,
        questionText: q.questionText,
        imageUrl: q.imageUrl,
        options: shuffledOpts,
        marks: q.marks,
        negativeMarks: q.negativeMarks || attempt!.examination.negativeMarking || 0,
        ...(revealAnswers ? { correctOption: correctDisplayIdx, explanation: q.explanation } : {}),
      };
    })
    .filter(Boolean);

  return NextResponse.json({
    attempt: {
      id: attempt.id,
      status: attempt.status,
      isPractice: attempt.isPractice,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      score: attempt.status !== 'IN_PROGRESS' ? attempt.score : null,
      maxScore: attempt.maxScore,
      correctCount: attempt.correctCount,
      wrongCount: attempt.wrongCount,
      unansweredCount: attempt.unansweredCount,
      answers,
      markedForReview,
      revealAnswers,
    },
    examination: {
      id: attempt.examination.id,
      title: attempt.examination.title,
      code: attempt.examination.code,
      durationMinutes: attempt.examination.durationMinutes,
      negativeMarking: attempt.examination.negativeMarking,
      answerKeyReleased: attempt.examination.answerKeyReleased,
    },
    candidate: {
      studentUid: attempt.student.studentUid,
      fullName: attempt.student.fullName,
      currentClass: attempt.student.currentClass,
      hasPhoto: Boolean(attempt.student.photoUrl),
      photoStatus: attempt.student.photoStatus,
      photoUpdatedAt: attempt.student.photoUpdatedAt,
    },
    questions,
  });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id },
    include: { student: { select: { userId: true } } },
  });
  if (!attempt) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (attempt.student.userId !== session.userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  if (attempt.status !== 'IN_PROGRESS') {
    return NextResponse.json({ error: 'Exam already submitted.' }, { status: 409 });
  }
  if (new Date() >= attempt.expiresAt) {
    const fin = await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED');
    return NextResponse.json({ autoSubmitted: true, attempt: fin });
  }

  const body = await req.json();
  if (body.action === 'submit') {
    const fin = await finalizeAttempt(attempt.id, 'SUBMITTED');
    return NextResponse.json({ success: true, submitted: true, attempt: fin });
  }

  const currentAnswers = safeJsonParse<Record<string, number>>(attempt.answers, {});
  const currentReview = new Set(safeJsonParse<string[]>(attempt.markedForReview, []));

  if (body.questionId && typeof body.optionIndex === 'number') {
    if (body.optionIndex < 0) delete currentAnswers[body.questionId];
    else currentAnswers[body.questionId] = body.optionIndex;
  }
  if (body.toggleReview && body.questionId) {
    if (currentReview.has(body.questionId)) currentReview.delete(body.questionId);
    else currentReview.add(body.questionId);
  }

  await prisma.examAttempt.update({
    where: { id: attempt.id },
    data: {
      answers: JSON.stringify(currentAnswers),
      markedForReview: JSON.stringify(Array.from(currentReview)),
    },
  });

  return NextResponse.json({ success: true, answers: currentAnswers, markedForReview: Array.from(currentReview) });
}
