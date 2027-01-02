import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile } from '@/lib/auth';

export async function GET() {
  const { session, errorResponse } = await requireCompletedProfile(['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const student = await prisma.studentProfile.findFirst({
    where: { userId: session.userId },
    include: {
      user: { select: { email: true, mobile: true, name: true, isActive: true, dashboardAccessStatus: true } },
      school: {
        select: {
          id: true,
          schoolName: true,
          schoolCode: true,
          city: true,
          state: true,
          logoStatus: true,
          logoVersion: true,
          logoData: true,
        },
      },
      registrations: {
        include: {
          examination: true,
          school: { select: { id: true, schoolCode: true, schoolName: true } },
          payments: { orderBy: { createdAt: 'desc' } },
          admitCard: { include: { centre: true } },
          result: true,
          refundRequests: { orderBy: { createdAt: 'desc' }, take: 1 },
          verificationEvents: { orderBy: { createdAt: 'desc' }, take: 15 },
        },
        orderBy: { createdAt: 'desc' },
      },
      results: {
        where: { published: true },
        include: { examination: true },
        orderBy: { publishedAt: 'desc' },
      },
      certificates: {
        where: { revoked: false },
        orderBy: { issueDate: 'desc' },
      },
      attempts: {
        include: { examination: { select: { title: true, code: true, shortTitle: true } } },
        orderBy: { createdAt: 'desc' },
      },
      identityVerificationEvents: {
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
  }

  const [resources, announcements, exams, tickets] = await Promise.all([
    prisma.resource.findMany({
      where: {
        published: true,
        status: 'PUBLISHED',
        accessLevel: { in: ['PUBLIC', 'STUDENTS', 'BOTH'] },
        OR: [
          { classLevel: student.currentClass },
          { classLevel: 'ALL' },
          { classLevel: null },
        ],
      },
      select: {
        id: true,
        docCode: true,
        title: true,
        category: true,
        classLevel: true,
        subject: true,
        academicSession: true,
        language: true,
        fileUrl: true,
        fileName: true,
        fileSize: true,
        description: true,
        downloads: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 48,
    }),
    prisma.announcement.findMany({
      where: { published: true },
      orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
      take: 10,
    }),
    prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      include: { _count: { select: { examQuestions: true } } },
      orderBy: { examDate: 'asc' },
    }),
    prisma.supportTicket.findMany({
      where: { userId: session.userId },
      include: { replies: { orderBy: { createdAt: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  // STRICT PRIVACY RULES:
  // 1. Draft / unpublished marks must NEVER appear in Student Dashboard APIs.
  // 2. Certificate availability notifications are restricted exclusively to registered Schools.
  const sanitizedRegistrations = student.registrations.map((r) => {
    const { schoolIdCardData, ...rest } = r;
    return {
      ...rest,
      hasSchoolIdCard: Boolean(schoolIdCardData || r.schoolIdCardFileName),
      schoolIdCardUrl: `/api/registrations/${r.id}/school-id-card`,
      result: r.result?.published ? r.result : null,
    };
  });

  const safeStudent = {
    ...student,
    registrations: sanitizedRegistrations,
    certificates: [],
    ...(student.school
      ? {
          school: {
            id: student.school.id,
            schoolName: student.school.schoolName,
            schoolCode: student.school.schoolCode,
            city: student.school.city,
            state: student.school.state,
            logoStatus: student.school.logoStatus,
            logoVersion: student.school.logoVersion,
            hasLogo: Boolean(student.school.logoData),
          },
        }
      : {}),
  };

  return NextResponse.json({ student: safeStudent, resources, announcements, examinations: exams, tickets });
}

export async function PATCH(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['STUDENT', 'PARENT']);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const student = await prisma.studentProfile.findFirst({ where: { userId: session.userId } });
  if (!student) return NextResponse.json({ error: 'Profile not found.' }, { status: 404 });

  const updated = await prisma.studentProfile.update({
    where: { id: student.id },
    data: {
      section: typeof body.section === 'string' ? body.section.slice(0, 10) : student.section,
      parentName: typeof body.parentName === 'string' && body.parentName.length >= 2 ? body.parentName.trim() : student.parentName,
      city: typeof body.city === 'string' && body.city.length >= 2 ? body.city.trim() : student.city,
      state: typeof body.state === 'string' && body.state.length >= 2 ? body.state.trim() : student.state,
      pinCode: typeof body.pinCode === 'string' && /^\d{6}$/.test(body.pinCode) ? body.pinCode : student.pinCode,
    },
  });

  return NextResponse.json({ success: true, student: updated });
}
