import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER']);
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const school = await prisma.school.findUnique({
      where: { id },
      include: { user: { select: { name: true, email: true } } },
    });

    if (!school) {
      return NextResponse.json({ error: 'School not found.' }, { status: 404 });
    }

    const [students, teachers] = await Promise.all([
      prisma.studentProfile.findMany({
      where: { schoolId: school.id },
      include: {
        user: { select: { email: true, mobile: true, isActive: true } },
        registrations: {
          include: {
            examination: { select: { id: true, code: true, shortTitle: true, title: true, totalMarks: true, academicSession: true } },
            admitCard: { select: { id: true, rollNumber: true, published: true } },
            result: {
              include: {
                auditLogs: { orderBy: { createdAt: 'desc' }, take: 3 },
                certificates: { where: { revoked: false }, orderBy: { issueDate: 'desc' } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        certificates: {
          where: { revoked: false },
          orderBy: { issueDate: 'desc' },
        },
      },
      orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
    }),
      prisma.schoolTeacher.findMany({
        where: { schoolId: school.id },
        include: {
          certificates: { where: { revoked: false }, orderBy: { issueDate: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const { logoData, ...safeSchool } = school;
    return NextResponse.json({ school: { ...safeSchool, hasLogo: Boolean(logoData) }, students, teachers });
  } catch (err) {
    console.error('School roster fetch error:', err);
    return NextResponse.json({ error: 'Unable to load school students.' }, { status: 500 });
  }
}
