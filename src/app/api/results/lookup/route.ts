import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { safeJsonParse } from '@/lib/utils';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const identifier = (searchParams.get('q') || '').trim();
    const classLevel = (searchParams.get('classLevel') || '').trim();
    const examId = (searchParams.get('examinationId') || '').trim();

    if (!identifier) {
      return NextResponse.json({ error: 'Enter your Roll Number or Registration Number to look up results.' }, { status: 400 });
    }

    const result = await prisma.result.findFirst({
      where: {
        published: true,
        ...(classLevel ? { classLevel } : {}),
        ...(examId ? { examinationId: examId } : {}),
        OR: [
          { rollNumber: identifier },
          { registration: { regNumber: identifier } },
        ],
      },
      include: {
        student: { select: { fullName: true, schoolName: true, city: true, state: true } },
        examination: { select: { title: true, code: true, subject: true, academicSession: true, totalMarks: true } },
        registration: { select: { regNumber: true, section: true } },
        certificates: {
          where: { revoked: false },
          select: { id: true, verificationCode: true, category: true },
        },
      },
    });

    if (!result) {
      return NextResponse.json(
        { error: 'No published result matched those verification details. Confirm your Roll Number / Registration Number and Class.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      result: {
        id: result.id,
        studentName: result.student.fullName,
        schoolName: result.student.schoolName,
        city: result.student.city,
        state: result.student.state,
        rollNumber: result.rollNumber,
        regNumber: result.registration.regNumber,
        examinationName: result.examination.title,
        examCode: result.examination.code,
        subject: result.examination.subject,
        academicSession: result.examination.academicSession,
        classLevel: result.classLevel,
        section: result.registration.section || 'A',
        marksObtained: result.marksObtained,
        totalMarks: result.totalMarks,
        percentage: result.percentage,
        schoolRank: result.schoolRank,
        classRank: result.classRank,
        districtRank: result.districtRank,
        stateRank: result.stateRank,
        nationalRank: result.nationalRank,
        achievementCategory: result.achievementCategory,
        status: result.status,
        subjectBreakdown: safeJsonParse<Array<{ topic: string; obtained: number; total: number }>>(result.subjectBreakdown, []),
        certificates: result.certificates,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to retrieve result right now.' }, { status: 500 });
  }
}
