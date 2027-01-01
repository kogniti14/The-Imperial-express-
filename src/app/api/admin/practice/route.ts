import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const setId = sp.get('setId') || '';

  if (setId) {
    const set = await prisma.practiceSet.findUnique({
      where: { id: setId },
      include: {
        questions: { orderBy: { orderIndex: 'asc' } },
        attempts: { orderBy: { createdAt: 'desc' }, take: 200 },
      },
    });
    if (!set) return NextResponse.json({ error: 'Set not found.' }, { status: 404 });
    return NextResponse.json({ set });
  }

  const [sets, attempts, eligibleStudents, exams] = await Promise.all([
    prisma.practiceSet.findMany({
      include: { _count: { select: { questions: true, attempts: true } } },
      orderBy: [{ setType: 'asc' }, { classLevel: 'asc' }, { sequenceNumber: 'asc' }],
    }),
    prisma.practiceAttempt.findMany({
      include: { practiceSet: { select: { setCode: true, title: true, setType: true, subject: true, classLevel: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    }),
    prisma.registration.count({ where: { paymentStatus: 'PAID', status: 'APPROVED' } }),
    prisma.examination.findMany({ select: { id: true, code: true, title: true }, orderBy: { createdAt: 'desc' } }),
  ]);

  const studentIds = Array.from(new Set(attempts.map((a) => a.studentId)));
  const students = studentIds.length
    ? await prisma.studentProfile.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, studentUid: true, fullName: true, currentClass: true, schoolName: true },
      })
    : [];
  const stuMap = new Map(students.map((s) => [s.id, s]));

  const completed = attempts.filter((a) => a.status === 'COMPLETED');
  const inProgress = attempts.filter((a) => a.status === 'IN_PROGRESS');
  const pcts = completed.map((a) => a.percentage);

  const summary = {
    totalSets: sets.length,
    publishedSets: sets.filter((s) => s.status === 'PUBLISHED').length,
    eligibleStudents,
    studentsStarted: new Set(attempts.map((a) => a.studentId)).size,
    studentsCompleted: new Set(completed.map((a) => a.studentId)).size,
    inProgressAttempts: inProgress.length,
    completedAttempts: completed.length,
    avgScorePct: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 100) / 100 : 0,
    highestPct: pcts.length ? Math.max(...pcts) : 0,
    lowestPct: pcts.length ? Math.min(...pcts) : 0,
  };

  return NextResponse.json({
    summary,
    sets,
    exams,
    attempts: attempts.map((a) => ({
      ...a,
      student: stuMap.get(a.studentId) || null,
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await req.json();
    const action = String(body.action || '').toUpperCase();

    if (action === 'CREATE_SET') {
      const title = String(body.title || '').trim();
      if (title.length < 3) return NextResponse.json({ error: 'Title is required.' }, { status: 400 });
      const setType = body.setType === 'PYQ' ? 'PYQ' : 'PRACTICE_SET';
      const prefix = setType === 'PYQ' ? 'PYQ' : 'PRC';
      const setCode = `IE-${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const set = await prisma.practiceSet.create({
        data: {
          setCode,
          title: title.slice(0, 160),
          description: String(body.description || '').trim().slice(0, 500) || null,
          setType,
          examinationId: body.examinationId || null,
          classLevel: String(body.classLevel || 'ALL'),
          subject: String(body.subject || 'General').trim().slice(0, 60),
          academicSession: String(body.academicSession || '2026-27'),
          sequenceNumber: Math.max(1, Number(body.sequenceNumber || 1) || 1),
          durationMinutes: Math.max(0, Number(body.durationMinutes ?? 30) || 0),
          marksPerCorrect: Math.max(0.25, Number(body.marksPerCorrect ?? 1) || 1),
          negativeMarks: Math.max(0, Number(body.negativeMarks ?? 0) || 0),
          revealAnswers: body.revealAnswers !== false,
          status: 'DRAFT',
        },
      });
      await writeAuditLog({ userId: session.userId, action: 'PRACTICE_SET_CREATED', entity: 'PracticeSet', entityId: set.id, details: { setCode, title } });
      return NextResponse.json({ success: true, set });
    }

    if (action === 'UPDATE_SET_STATUS') {
      const id = String(body.id || '');
      const status = String(body.status || '').toUpperCase();
      if (!['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'].includes(status)) {
        return NextResponse.json({ error: 'Invalid status.' }, { status: 400 });
      }
      if (status === 'PUBLISHED') {
        const qCount = await prisma.practiceQuestion.count({ where: { setId: id } });
        if (qCount === 0) return NextResponse.json({ error: 'Add at least 1 MCQ question before publishing.' }, { status: 400 });
      }
      const updated = await prisma.practiceSet.update({
        where: { id },
        data: {
          status,
          ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
          ...(status === 'ARCHIVED' ? { archivedAt: new Date() } : {}),
        },
      });
      return NextResponse.json({ success: true, set: updated });
    }

    if (action === 'ADD_QUESTION') {
      const setId = String(body.setId || '');
      const set = await prisma.practiceSet.findUnique({ where: { id: setId }, include: { _count: { select: { questions: true } } } });
      if (!set) return NextResponse.json({ error: 'Set not found.' }, { status: 404 });

      const correct = String(body.correctOption || '').toUpperCase();
      if (!['A', 'B', 'C', 'D'].includes(correct)) {
        return NextResponse.json({ error: 'Correct option must be A, B, C, or D.' }, { status: 400 });
      }
      const questionText = String(body.questionText || '').trim();
      const optionA = String(body.optionA || '').trim();
      const optionB = String(body.optionB || '').trim();
      const optionC = String(body.optionC || '').trim();
      const optionD = String(body.optionD || '').trim();
      if (!questionText || !optionA || !optionB || !optionC || !optionD) {
        return NextResponse.json({ error: 'Question text and all four options are required.' }, { status: 400 });
      }

      const marks = Math.max(0.25, Number(body.marks ?? set.marksPerCorrect) || set.marksPerCorrect);
      const q = await prisma.practiceQuestion.create({
        data: {
          setId,
          orderIndex: set._count.questions + 1,
          questionText,
          optionA,
          optionB,
          optionC,
          optionD,
          correctOption: correct,
          explanation: String(body.explanation || '').trim() || null,
          marks,
        },
      });

      const agg = await prisma.practiceQuestion.aggregate({ where: { setId }, _count: { _all: true }, _sum: { marks: true } });
      await prisma.practiceSet.update({
        where: { id: setId },
        data: { totalQuestions: agg._count._all, totalMarks: agg._sum.marks || 0 },
      });

      return NextResponse.json({ success: true, question: q });
    }

    if (action === 'DELETE_QUESTION') {
      const qId = String(body.questionId || '');
      const q = await prisma.practiceQuestion.findUnique({ where: { id: qId } });
      if (!q) return NextResponse.json({ error: 'Question not found.' }, { status: 404 });
      const completedAttempts = await prisma.practiceAttempt.count({ where: { setId: q.setId, status: 'COMPLETED' } });
      if (completedAttempts > 0) {
        return NextResponse.json({ error: 'Cannot delete questions from a set with completed student attempts.' }, { status: 409 });
      }
      await prisma.practiceQuestion.delete({ where: { id: qId } });
      const agg = await prisma.practiceQuestion.aggregate({ where: { setId: q.setId }, _count: { _all: true }, _sum: { marks: true } });
      await prisma.practiceSet.update({
        where: { id: q.setId },
        data: { totalQuestions: agg._count._all, totalMarks: agg._sum.marks || 0 },
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'RESET_ATTEMPT') {
      const attemptId = String(body.attemptId || '');
      const reason = String(body.reason || '').trim();
      if (!attemptId || reason.length < 5) {
        return NextResponse.json({ error: 'Attempt ID and mandatory audit reason are required.' }, { status: 400 });
      }
      const att = await prisma.practiceAttempt.findUnique({ where: { id: attemptId } });
      if (!att) return NextResponse.json({ error: 'Attempt not found.' }, { status: 404 });
      await prisma.$transaction([
        prisma.practiceAnswer.deleteMany({ where: { attemptId } }),
        prisma.practiceAttempt.delete({ where: { id: attemptId } }),
      ]);
      await writeAuditLog({
        userId: session.userId,
        action: 'PRACTICE_ATTEMPT_RESET_BY_SUPER_ADMIN',
        entity: 'PracticeAttempt',
        entityId: attemptId,
        details: { studentId: att.studentId, setId: att.setId, previousScore: att.marksObtained, reason },
      });
      return NextResponse.json({ success: true, message: 'Attempt reset and logged in audit trail.' });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[admin/practice] Error:', err);
    return NextResponse.json({ error: 'Practice management operation failed.' }, { status: 500 });
  }
}
