import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (session.role !== 'SCHOOL_COORDINATOR') {
    return NextResponse.json({ error: 'School portal access required.' }, { status: 403 });
  }

  // Strictly resolve ONLY the authenticated user's own School record
  const school = await prisma.school.findUnique({
    where: { userId: session.userId },
    select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true },
  });
  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }

  const dateFrom = (req.nextUrl.searchParams.get('dateFrom') || '').trim();
  const dateTo = (req.nextUrl.searchParams.get('dateTo') || '').trim();

  const reports = await prisma.dailySchoolReport.findMany({
    where: {
      schoolId: school.id, // Non-negotiable cross-school isolation!
      ...(dateFrom || dateTo
        ? {
            reportDate: {
              ...(dateFrom ? { gte: dateFrom } : {}),
              ...(dateTo ? { lte: dateTo } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ reportDate: 'desc' }, { createdAt: 'desc' }],
    take: 90,
  });

  return NextResponse.json({ school, reports });
}
