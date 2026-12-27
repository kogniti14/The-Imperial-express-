import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getApprovedSchoolLogoUrl } from '@/lib/school-branding';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const examinationId = searchParams.get('examinationId') || undefined;
    const classLevel = searchParams.get('classLevel') || undefined;
    const state = searchParams.get('state') || undefined;
    const schoolId = searchParams.get('schoolId') || undefined;

    const results = await prisma.result.findMany({
      where: {
        published: true,
        ...(examinationId ? { examinationId } : {}),
        ...(classLevel ? { classLevel } : {}),
        ...(state ? { student: { state } } : {}),
        ...(schoolId ? { student: { schoolId } } : {}),
      },
      include: {
        student: {
          select: {
            fullName: true,
            schoolId: true,
            schoolName: true,
            city: true,
            district: true,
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
        examination: { select: { title: true, code: true, shortTitle: true } },
      },
      orderBy: [{ nationalRank: 'asc' }, { percentage: 'desc' }],
      take: 100,
    });

    // Expose only non-sensitive scholar merit info + strictly each student's OWN approved school logo
    const meritList = results.map((r) => {
      const sch = r.student.school;
      const hasLogo = Boolean(sch && sch.logoStatus === 'APPROVED' && sch.logoData);
      return {
        id: r.id,
        studentName: r.student.fullName,
        schoolId: sch?.id || r.student.schoolId || null,
        schoolCode: sch?.schoolCode || null,
        schoolName: sch?.schoolName || r.student.schoolName,
        schoolLogoStatus: sch ? sch.logoStatus : 'MISSING',
        schoolLogoUrl: hasLogo ? getApprovedSchoolLogoUrl(sch!.id, sch!.logoVersion, sch!.logoStatus, true) : null,
        city: r.student.city,
        state: r.student.state,
        classLevel: r.classLevel,
        examCode: r.examination.shortTitle,
        examTitle: r.examination.title,
        percentage: r.percentage,
        marksObtained: r.marksObtained,
        totalMarks: r.totalMarks,
        schoolRank: r.schoolRank,
        classRank: r.classRank,
        districtRank: r.districtRank,
        stateRank: r.stateRank,
        nationalRank: r.nationalRank,
        achievementCategory: r.achievementCategory,
      };
    });

    return NextResponse.json({ meritList });
  } catch {
    return NextResponse.json({ error: 'Unable to load rankings.' }, { status: 500 });
  }
}
