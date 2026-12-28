import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireCompletedProfile } from '@/lib/auth';

export async function GET() {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });

  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json(
      { error: 'Your school account is awaiting Super Admin approval. Access is locked until approved.', status: school.status },
      { status: 403 }
    );
  }

  const [students, teachers, registrations, payments, results, certificates, exams, announcements, tickets, resources] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { schoolId: school.id },
      include: { user: { select: { email: true, mobile: true } } },
      orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
    }),
    prisma.schoolTeacher.findMany({
      where: { schoolId: school.id },
      include: { certificates: { where: { revoked: false }, orderBy: { issueDate: 'desc' } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.registration.findMany({
      where: { schoolId: school.id },
      include: {
        student: { select: { fullName: true, studentUid: true, currentClass: true, section: true } },
        examination: { select: { title: true, code: true, shortTitle: true, examDate: true, admitCardsPublished: true } },
        admitCard: true,
        result: true,
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.payment.findMany({
      where: { schoolId: school.id },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.result.findMany({
      where: { schoolId: school.id, published: true },
      include: {
        student: { select: { fullName: true, studentUid: true } },
        examination: { select: { title: true, shortTitle: true } },
      },
      orderBy: [{ schoolRank: 'asc' }, { percentage: 'desc' }],
    }),
    prisma.certificate.findMany({
      where: { schoolId: school.id, revoked: false },
      orderBy: { issueDate: 'desc' },
    }),
    prisma.examination.findMany({ where: { status: 'PUBLISHED' }, orderBy: { examDate: 'asc' } }),
    prisma.announcement.findMany({ where: { published: true }, orderBy: { publishedAt: 'desc' }, take: 8 }),
    prisma.supportTicket.findMany({
      where: { userId: session.userId },
      include: { replies: { orderBy: { createdAt: 'asc' } } },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.resource.findMany({
      where: {
        published: true,
        status: 'PUBLISHED',
        accessLevel: { in: ['PUBLIC', 'SCHOOLS', 'BOTH'] },
      },
      select: {
        id: true,
        docCode: true,
        title: true,
        category: true,
        classLevel: true,
        subject: true,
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
  ]);

  // STRICT PRIVACY RULE: Draft / unpublished marks must NEVER be exposed to Schools!
  const safeRegistrations = registrations.map((r) => ({
    ...r,
    result: r.result?.published ? r.result : null,
  }));

  const { logoData, ...safeSchool } = school;

  return NextResponse.json({
    school: { ...safeSchool, hasLogo: Boolean(logoData) },
    students,
    teachers,
    registrations: safeRegistrations,
    payments,
    results,
    certificates,
    examinations: exams,
    announcements,
    tickets,
    resources,
  });
}

export async function PATCH(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });
  if (!school) return NextResponse.json({ error: 'School not found.' }, { status: 404 });
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'School account is not approved by Super Admin yet.' }, { status: 403 });
  }

  const updated = await prisma.school.update({
    where: { id: school.id },
    data: {
      principalName: typeof body.principalName === 'string' ? body.principalName.trim() : school.principalName,
      schoolContactNumber: typeof body.schoolContactNumber === 'string' ? body.schoolContactNumber.trim() : school.schoolContactNumber,
      schoolAddress: typeof body.schoolAddress === 'string' ? body.schoolAddress.trim() : school.schoolAddress,
      schoolWebsite: typeof body.schoolWebsite === 'string' ? body.schoolWebsite.trim() : school.schoolWebsite,
      totalStudentStrength: Number.isFinite(Number(body.totalStudentStrength)) ? Number(body.totalStudentStrength) : school.totalStudentStrength,
    },
  });

  return NextResponse.json({ success: true, school: updated });
}
