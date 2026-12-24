import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const examinationId = searchParams.get('examinationId') || undefined;
    const classLevel = searchParams.get('classLevel') || undefined;
    const state = searchParams.get('state') || undefined;

    const results = await prisma.result.findMany({
      where: {
        published: true,
        ...(examinationId ? { examinationId } : {}),
        ...(classLevel ? { classLevel } : {}),
        ...(state ? { student: { state } } : {}),
      },
      include: {
        student: { select: { fullName: true, schoolName: true, city: true, district: true, state: true } },
        examination: { select: { title: true, code: true, shortTitle: true } },
      },
      orderBy: [{ nationalRank: 'asc' }, { percentage: 'desc' }],
      take: 100,
    });

    // Only expose non-sensitive scholar merit information (no email, phone, address, DOB)
    const meritList = results.map((r) => ({
      id: r.id,
      studentName: r.student.fullName,
      schoolName: r.student.schoolName,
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
    }));

    return NextResponse.json({ meritList });
  } catch {
    return NextResponse.json({ error: 'Unable to load rankings.' }, { status: 500 });
  }
}
