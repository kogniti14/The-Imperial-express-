import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('all') === 'true' ? undefined : 'PUBLISHED';

  const exams = await prisma.examination.findMany({
    where: status ? { status } : {},
    orderBy: [{ featured: 'desc' }, { examDate: 'asc' }],
    include: {
      _count: { select: { registrations: true, examQuestions: true } },
    },
  });

  return NextResponse.json({ examinations: exams });
}
