import prisma from '@/lib/prisma';

export const PRACTICE_UNLOCK_MESSAGE =
  'Your examination registration has been successfully completed. You can now access your Previous Year Question Papers and Practice Sets from your Student Dashboard.';
export const PRACTICE_LOCKED_COMPLETED_MESSAGE =
  'Completed – Your score has been generated. This Practice Set is now closed and cannot be attempted again.';

/**
 * Verifies strict payment + registration + school-approval eligibility for a student.
 * Rule 1: No verified paid & approved examination registration = NO PYQ/Practice access!
 */
export async function getStudentPracticeEligibility(userId: string) {
  const student = await prisma.studentProfile.findFirst({
    where: { userId },
    include: {
      registrations: {
        where: {
          paymentStatus: 'PAID',
          status: 'APPROVED',
        },
        include: {
          examination: { select: { id: true, title: true, code: true, academicSession: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!student) {
    return {
      eligible: false as const,
      reason: 'Student profile not found.',
      student: null,
      eligibleExamIds: [] as string[],
      activeRegistrations: [],
    };
  }

  const approvedRegs = student.registrations.filter((r) => {
    // Where school verification is required, ensure school has approved!
    if (r.schoolVerificationStatus && r.schoolVerificationStatus !== 'NOT_REQUIRED' && r.schoolVerificationStatus !== 'APPROVED') {
      return false;
    }
    return r.paymentStatus === 'PAID' && r.status === 'APPROVED';
  });

  if (approvedRegs.length === 0) {
    return {
      eligible: false as const,
      reason:
        'PYQ & Practice Set access unlocks automatically once your examination registration is active, fee payment is verified, and (where required) school verification is approved.',
      student,
      eligibleExamIds: [] as string[],
      activeRegistrations: [],
    };
  }

  return {
    eligible: true as const,
    reason: null,
    student,
    eligibleExamIds: Array.from(new Set(approvedRegs.map((r) => r.examinationId))),
    activeRegistrations: approvedRegs,
  };
}

/**
 * Computes strictly sequential set statuses for one student within each setType (PYQ / PRACTICE_SET).
 * Set N unlocks ONLY when Set N-1 has a COMPLETED attempt in the database!
 */
export async function getSequentialSetsForStudent(
  studentId: string,
  classLevel: string,
  eligibleExamIds: string[],
  setType?: 'PYQ' | 'PRACTICE_SET'
) {
  const sets = await prisma.practiceSet.findMany({
    where: {
      status: 'PUBLISHED',
      ...(setType ? { setType } : {}),
      OR: [
        { classLevel },
        { classLevel: 'ALL' },
      ],
      AND: [
        {
          OR: [
            { examinationId: null },
            { examinationId: '' },
            ...(eligibleExamIds.length > 0 ? [{ examinationId: { in: eligibleExamIds } }] : []),
          ],
        },
      ],
    },
    include: {
      _count: { select: { questions: true } },
    },
    orderBy: [{ setType: 'asc' }, { sequenceNumber: 'asc' }, { createdAt: 'asc' }],
  });

  const attempts = await prisma.practiceAttempt.findMany({
    where: { studentId },
    orderBy: { createdAt: 'desc' },
  });
  const attemptBySet = new Map(attempts.map((a) => [a.setId, a]));

  // Track sequential gate independently per setType: PYQ sequence & PRACTICE_SET sequence!
  const prevCompletedByType: Record<string, boolean> = {
    PYQ: true,
    PRACTICE_SET: true,
  };

  return sets.map((s) => {
    const typeKey = s.setType === 'PYQ' ? 'PYQ' : 'PRACTICE_SET';
    const att = attemptBySet.get(s.id) || null;
    const isPrevDone = prevCompletedByType[typeKey] ?? true;

    let accessStatus: 'LOCKED' | 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED' | 'TECHNICAL_ERROR' = 'LOCKED';
    if (att?.status === 'COMPLETED') {
      accessStatus = 'COMPLETED';
      prevCompletedByType[typeKey] = true;
    } else if (att?.status === 'IN_PROGRESS') {
      accessStatus = 'IN_PROGRESS';
      prevCompletedByType[typeKey] = false;
    } else if (att?.status === 'TECHNICAL_ERROR') {
      accessStatus = 'TECHNICAL_ERROR';
      prevCompletedByType[typeKey] = false;
    } else if (isPrevDone && s._count.questions > 0) {
      accessStatus = 'AVAILABLE';
      prevCompletedByType[typeKey] = false;
    } else {
      accessStatus = 'LOCKED';
      prevCompletedByType[typeKey] = false;
    }

    return {
      id: s.id,
      setCode: s.setCode,
      title: s.title,
      description: s.description,
      setType: s.setType,
      examinationId: s.examinationId,
      examinationCode: s.examinationCode,
      classLevel: s.classLevel,
      subject: s.subject,
      academicSession: s.academicSession,
      sequenceNumber: s.sequenceNumber,
      durationMinutes: s.durationMinutes,
      marksPerCorrect: s.marksPerCorrect,
      negativeMarks: s.negativeMarks,
      totalQuestions: s._count.questions,
      totalMarks: s.totalMarks || s._count.questions * s.marksPerCorrect,
      revealAnswers: s.revealAnswers,
      accessStatus,
      attempt: att
        ? {
            id: att.id,
            status: att.status,
            startedAt: att.startedAt,
            expiresAt: att.expiresAt,
            submittedAt: att.submittedAt,
            totalQuestions: att.totalQuestions,
            correctCount: att.correctCount,
            incorrectCount: att.incorrectCount,
            unansweredCount: att.unansweredCount,
            marksObtained: att.marksObtained,
            totalMarks: att.totalMarks,
            percentage: att.percentage,
            timeTakenSeconds: att.timeTakenSeconds,
          }
        : null,
    };
  });
}

/**
 * Atomically evaluates and permanently locks an attempt as COMPLETED.
 * Idempotent: if already COMPLETED, returns existing final attempt without re-scoring.
 */
export async function finalizeAndEvaluateAttempt(attemptId: string) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.practiceAttempt.findUnique({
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
      throw new Error('ATTEMPT_NOT_FOUND');
    }
    if (attempt.status === 'COMPLETED') {
      return { alreadyCompleted: true, attempt };
    }

    const answerMap = new Map(attempt.answers.map((a) => [a.questionId, a]));
    const questions = attempt.practiceSet.questions;
    const defaultMarks = attempt.practiceSet.marksPerCorrect || 1;
    const negative = attempt.practiceSet.negativeMarks || 0;

    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    let marksObtained = 0;
    let totalMarks = 0;

    for (const q of questions) {
      const qMarks = q.marks > 0 ? q.marks : defaultMarks;
      totalMarks += qMarks;
      const ans = answerMap.get(q.id);
      const picked = ans?.selectedOption?.toUpperCase() || null;

      let isCorrect: boolean | null = null;
      let awarded = 0;

      if (!picked) {
        unansweredCount += 1;
      } else if (picked === q.correctOption.toUpperCase()) {
        correctCount += 1;
        isCorrect = true;
        awarded = qMarks;
        marksObtained += qMarks;
      } else {
        incorrectCount += 1;
        isCorrect = false;
        awarded = negative > 0 ? -negative : 0;
        marksObtained += awarded;
      }

      if (ans) {
        await tx.practiceAnswer.update({
          where: { id: ans.id },
          data: { isCorrect, marksAwarded: awarded },
        });
      } else {
        await tx.practiceAnswer.create({
          data: {
            attemptId: attempt.id,
            questionId: q.id,
            selectedOption: null,
            isCorrect: null,
            marksAwarded: 0,
          },
        });
      }
    }

    marksObtained = Math.max(0, Math.round(marksObtained * 100) / 100);
    totalMarks = Math.round(totalMarks * 100) / 100;
    const percentage = totalMarks > 0 ? Math.round((marksObtained / totalMarks) * 10000) / 100 : 0;
    const now = new Date();
    const rawElapsed = Math.max(0, Math.round((now.getTime() - attempt.startedAt.getTime()) / 1000));
    const maxSec = attempt.practiceSet.durationMinutes > 0 ? attempt.practiceSet.durationMinutes * 60 : rawElapsed;
    const timeTakenSeconds = Math.min(rawElapsed, maxSec || rawElapsed);

    const updated = await tx.practiceAttempt.update({
      where: { id: attempt.id },
      data: {
        status: 'COMPLETED',
        submittedAt: now,
        totalQuestions: questions.length,
        correctCount,
        incorrectCount,
        unansweredCount,
        marksObtained,
        totalMarks,
        percentage,
        timeTakenSeconds,
      },
    });

    return { alreadyCompleted: false, attempt: updated };
  });
}
