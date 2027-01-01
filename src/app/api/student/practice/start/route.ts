import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile, writeAuditLog } from '@/lib/auth';
import {
  getSequentialSetsForStudent,
  getStudentPracticeEligibility,
  PRACTICE_LOCKED_COMPLETED_MESSAGE,
} from '@/lib/practice-engine';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const elig = await getStudentPracticeEligibility(session.userId);
  if (!elig.eligible || !elig.student) {
    return NextResponse.json({ error: elig.reason || 'Not eligible for PYQ/Practice access.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const setId = String(body.setId || '').trim();
  if (!setId) {
    return NextResponse.json({ error: 'Practice set ID is required.' }, { status: 400 });
  }

  const allSets = await getSequentialSetsForStudent(
    elig.student.id,
    elig.student.currentClass,
    elig.eligibleExamIds
  );

  const target = allSets.find((s) => s.id === setId);
  if (!target) {
    return NextResponse.json({ error: 'Practice set not found or not assigned to your class/examination.' }, { status: 404 });
  }

  // Rule 8 & 9: Completed set is PERMANENTLY LOCKED against another attempt!
  if (target.accessStatus === 'COMPLETED' && target.attempt) {
    return NextResponse.json(
      {
        error: PRACTICE_LOCKED_COMPLETED_MESSAGE,
        code: 'SET_ALREADY_COMPLETED',
        attemptId: target.attempt.id,
      },
      { status: 409 }
    );
  }

  // Rule 6 & 10: Strictly block locked sets (cannot skip previous incomplete set via API/URL!)
  if (target.accessStatus === 'LOCKED') {
    return NextResponse.json(
      {
        error: 'This set is currently locked. Complete the previous unlocked set first to unlock it.',
        code: 'SET_LOCKED_SEQUENCE',
      },
      { status: 403 }
    );
  }

  // Resume existing IN_PROGRESS attempt cleanly
  if (target.accessStatus === 'IN_PROGRESS' && target.attempt) {
    return NextResponse.json({
      success: true,
      resumed: true,
      attemptId: target.attempt.id,
    });
  }

  if (target.totalQuestions === 0) {
    return NextResponse.json({ error: 'This set has no published questions yet.' }, { status: 400 });
  }

  const now = new Date();
  const expiresAt = target.durationMinutes > 0
    ? new Date(now.getTime() + target.durationMinutes * 60 * 1000)
    : null;

  // Transaction-safe atomic attempt creation (DB @@unique([studentId, setId]) prevents duplicates!)
  try {
    const attempt = await prisma.practiceAttempt.create({
      data: {
        studentId: elig.student.id,
        schoolId: elig.student.schoolId,
        examinationId: target.examinationId || elig.eligibleExamIds[0] || null,
        setId: target.id,
        status: 'IN_PROGRESS',
        startedAt: now,
        expiresAt,
        lastSavedAt: now,
        totalQuestions: target.totalQuestions,
        totalMarks: target.totalMarks,
      },
    });

    await writeAuditLog({
      userId: session.userId,
      action: 'PRACTICE_ATTEMPT_STARTED',
      entity: 'PracticeAttempt',
      entityId: attempt.id,
      details: { setId: target.id, setCode: target.setCode, setType: target.setType },
    });

    return NextResponse.json({
      success: true,
      resumed: false,
      attemptId: attempt.id,
    });
  } catch {
    // Handle race condition cleanly by checking existing attempt
    const existing = await prisma.practiceAttempt.findUnique({
      where: { studentId_setId: { studentId: elig.student.id, setId: target.id } },
    });
    if (existing?.status === 'COMPLETED') {
      return NextResponse.json({ error: PRACTICE_LOCKED_COMPLETED_MESSAGE, code: 'SET_ALREADY_COMPLETED', attemptId: existing.id }, { status: 409 });
    }
    if (existing) {
      return NextResponse.json({ success: true, resumed: true, attemptId: existing.id });
    }
    return NextResponse.json({ error: 'Could not start attempt. Please try again.' }, { status: 500 });
  }
}
