import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getApprovedSchoolLogoUrl } from '@/lib/school-branding';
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
        student: {
          select: {
            fullName: true,
            studentUid: true,
            schoolId: true,
            schoolName: true,
            city: true,
            state: true,
            school: {
              select: {
                id: true,
                schoolCode: true,
                schoolName: true,
                logoStatus: true,
                logoVersion: true,
                logoData: true,
              },
            },
          },
        },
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

    const school = result.student.school;
    const hasApprovedLogo = Boolean(school && school.logoStatus === 'APPROVED' && school.logoData);
    const schoolLogoUrl = school
      ? getApprovedSchoolLogoUrl(school.id, school.logoVersion, school.logoStatus, Boolean(school.logoData))
      : null;

    return NextResponse.json({
      result: {
        id: result.id,
        studentUid: result.student.studentUid,
        studentName: result.student.fullName,
        schoolId: school?.id || result.student.schoolId || null,
        schoolCode: school?.schoolCode || null,
        schoolName: school?.schoolName || result.student.schoolName,
        schoolLogoStatus: result.schoolLogoData ? 'APPROVED' : school ? school.logoStatus : 'MISSING',
        schoolLogoUrl: hasApprovedLogo ? schoolLogoUrl : null,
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
