import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

const schema = z.object({
  examinationId: z.string().min(1),
  isPractice: z.boolean().optional().default(true),
});

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });

  const student = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });
  if (!student) return NextResponse.json({ error: 'Student profile required to launch exam.' }, { status: 403 });

  const exam = await prisma.examination.findUnique({
    where: { id: parsed.data.examinationId },
    include: {
      examQuestions: {
        include: { question: true },
        orderBy: { sortOrder: 'asc' },
      },
    },
  });

  if (!exam) return NextResponse.json({ error: 'Examination not found.' }, { status: 404 });

  let registrationId: string | null = null;
  if (!parsed.data.isPractice) {
    const reg = await prisma.registration.findFirst({
      where: {
        studentId: student.id,
        examinationId: exam.id,
        paymentStatus: 'PAID',
        status: 'APPROVED',
      },
    });
    if (!reg) {
      return NextResponse.json(
        { error: 'Approved & paid registration is required for the official online examination.' },
        { status: 403 }
      );
    }
    registrationId = reg.id;

    // Resume active attempt if still valid
    const existing = await prisma.examAttempt.findFirst({
      where: { studentId: student.id, examinationId: exam.id, isPractice: false, status: 'IN_PROGRESS' },
    });
    if (existing) {
      return NextResponse.json({ success: true, attemptId: existing.id, resumed: true });
    }
  }

  let questions = exam.examQuestions.map((eq) => eq.question).filter((q) => q.isActive);
  if (questions.length === 0) {
    // Fall back to subject-matched active question bank items for practice mode
    questions = await prisma.question.findMany({
      where: { subject: exam.subject, isActive: true },
      take: 15,
    });
  }
  if (questions.length === 0) {
    questions = await prisma.question.findMany({ where: { isActive: true }, take: 15 });
  }
  if (questions.length === 0) {
    return NextResponse.json({ error: 'No questions available in the question bank for this examination yet.' }, { status: 404 });
  }

  // Randomise question order and option order per attempt
  const shuffledQ = shuffle(questions);
  const questionOrder = shuffledQ.map((q) => q.id);
  const optionOrders: Record<string, number[]> = {};
  for (const q of shuffledQ) {
    optionOrders[q.id] = shuffle([0, 1, 2, 3]);
  }

  const duration = parsed.data.isPractice ? Math.min(20, exam.durationMinutes) : exam.durationMinutes;
  const expiresAt = new Date(Date.now() + duration * 60_000);

  const attempt = await prisma.examAttempt.create({
    data: {
      studentId: student.id,
      examinationId: exam.id,
      registrationId,
      isPractice: parsed.data.isPractice,
      expiresAt,
      status: 'IN_PROGRESS',
      questionOrder: JSON.stringify(questionOrder),
      optionOrders: JSON.stringify(optionOrders),
      answers: '{}',
      markedForReview: '[]',
    },
  });

  return NextResponse.json({ success: true, attemptId: attempt.id });
}
