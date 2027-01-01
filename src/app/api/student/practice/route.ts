import { NextResponse } from 'next/server';
import { requireCompletedProfile } from '@/lib/auth';
import {
  getSequentialSetsForStudent,
  getStudentPracticeEligibility,
  PRACTICE_UNLOCK_MESSAGE,
} from '@/lib/practice-engine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const auth = await requireCompletedProfile(['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const elig = await getStudentPracticeEligibility(session.userId);
  if (!elig.eligible || !elig.student) {
    return NextResponse.json({
      eligible: false,
      reason: elig.reason,
      pyqs: [],
      practiceSets: [],
      history: [],
    });
  }

  const allSets = await getSequentialSetsForStudent(
    elig.student.id,
    elig.student.currentClass,
    elig.eligibleExamIds
  );

  const pyqs = allSets.filter((s) => s.setType === 'PYQ');
  const practiceSets = allSets.filter((s) => s.setType !== 'PYQ');
  const history = allSets
    .filter((s) => s.attempt && s.attempt.status === 'COMPLETED')
    .sort((a, b) => {
      const ta = a.attempt?.submittedAt ? new Date(a.attempt.submittedAt).getTime() : 0;
      const tb = b.attempt?.submittedAt ? new Date(b.attempt.submittedAt).getTime() : 0;
      return tb - ta;
    });

  return NextResponse.json({
    eligible: true,
    message: PRACTICE_UNLOCK_MESSAGE,
    student: {
      studentUid: elig.student.studentUid,
      fullName: elig.student.fullName,
      currentClass: elig.student.currentClass,
    },
    pyqs,
    practiceSets,
    history,
  });
}
