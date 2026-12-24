import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { isValidIndianMobile, randomToken } from '@/lib/utils';

const teacherSchema = z.object({
  schoolId: z.string().optional(),
  fullName: z.string().min(2, 'Teacher full name is required'),
  email: z.string().email('Enter a valid email address'),
  mobile: z.string().refine(isValidIndianMobile, 'Enter a valid 10-digit Indian mobile number'),
  designation: z.string().min(2, 'Designation is required'),
  subject: z.string().min(2, 'Subject is required'),
  experienceYears: z.coerce.number().int().min(0).max(60).optional().default(0),
  cooperationNote: z.string().max(400).optional(),
});

async function resolveSchool(session: { userId: string; role: string; schoolId?: string | null }, bodySchoolId?: string | null) {
  if (session.role === 'SUPER_ADMIN' && bodySchoolId) {
    return prisma.school.findUnique({ where: { id: bodySchoolId } });
  }
  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });
  if (!school) return null;
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') return 'UNAPPROVED' as const;
  return school;
}

export async function GET(req: Request) {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN']);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const school = await resolveSchool(session, searchParams.get('schoolId'));
  if (school === 'UNAPPROVED') return NextResponse.json({ error: 'School account is pending Super Admin approval.' }, { status: 403 });
  if (!school) return NextResponse.json({ error: 'School not found.' }, { status: 404 });

  const teachers = await prisma.schoolTeacher.findMany({
    where: { schoolId: school.id },
    include: {
      certificates: { where: { revoked: false }, orderBy: { issueDate: 'desc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ teachers });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN']);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = teacherSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid teacher details.' }, { status: 400 });
    }
    const d = parsed.data;
    const school = await resolveSchool(session, d.schoolId);
    if (school === 'UNAPPROVED') return NextResponse.json({ error: 'School account is pending Super Admin approval.' }, { status: 403 });
    if (!school) return NextResponse.json({ error: 'School not found.' }, { status: 404 });

    let teacherCode = `IE-TCH-${randomToken(5)}`;
    for (let i = 0; i < 8; i++) {
      const exists = await prisma.schoolTeacher.findUnique({ where: { teacherCode } });
      if (!exists) break;
      teacherCode = `IE-TCH-${randomToken(5)}`;
    }

    const teacher = await prisma.schoolTeacher.create({
      data: {
        schoolId: school.id,
        teacherCode,
        fullName: d.fullName.trim(),
        email: d.email.trim().toLowerCase(),
        mobile: d.mobile.replace(/\D/g, '').slice(-10),
        designation: d.designation.trim(),
        subject: d.subject.trim(),
        experienceYears: d.experienceYears || 0,
        cooperationNote: d.cooperationNote?.trim() || null,
      },
    });

    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_TEACHER_ADDED',
      entity: 'SchoolTeacher',
      entityId: teacher.id,
      details: { schoolCode: school.schoolCode, teacherCode, name: teacher.fullName },
    });

    return NextResponse.json({ success: true, teacher });
  } catch (err) {
    console.error('Add teacher error:', err);
    return NextResponse.json({ error: 'Unable to save teacher details.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN']);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Teacher ID is required.' }, { status: 400 });

  const teacher = await prisma.schoolTeacher.findUnique({ where: { id }, include: { school: true } });
  if (!teacher) return NextResponse.json({ error: 'Teacher not found.' }, { status: 404 });

  if (session.role !== 'SUPER_ADMIN' && teacher.schoolId !== session.schoolId) {
    return NextResponse.json({ error: 'You may only remove teachers belonging to your school.' }, { status: 403 });
  }

  await prisma.schoolTeacher.delete({ where: { id } });
  await writeAuditLog({
    userId: session.userId,
    action: 'SCHOOL_TEACHER_DELETED',
    entity: 'SchoolTeacher',
    entityId: id,
    details: { schoolCode: teacher.school.schoolCode, teacherCode: teacher.teacherCode },
  });

  return NextResponse.json({ success: true });
}
