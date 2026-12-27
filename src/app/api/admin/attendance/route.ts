import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { buildCsvString } from '@/lib/excel';
import { generateReportPdf } from '@/lib/pdf';
import {
  getApprovedSchoolLogoMap,
  resolveSchoolBrandingForSchoolId,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';

export const dynamic = 'force-dynamic';

function normalizeUtcDate(dateStr?: string | null): Date {
  const raw = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : new Date().toISOString().slice(0, 10);
  return new Date(`${raw}T00:00:00.000Z`);
}

const markSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  type: z.enum(['DAILY', 'CLASS', 'EXAM']).default('DAILY'),
  examinationId: z.string().optional().nullable(),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']),
        remarks: z.string().max(240).optional().nullable(),
      })
    )
    .min(1, 'Select at least one student attendance entry.')
    .max(500),
});

export async function GET(req: Request) {
  const { session, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'ADMIN',
    'EXAM_MANAGER',
    'TEACHER',
    'SCHOOL_COORDINATOR',
  ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const dateParam = searchParams.get('date');
  const date = normalizeUtcDate(dateParam);
  const dateStr = date.toISOString().slice(0, 10);
  const typeParam = (searchParams.get('type') || 'DAILY').toUpperCase();
  const type = ['DAILY', 'CLASS', 'EXAM'].includes(typeParam) ? typeParam : 'DAILY';
  const classLevel = searchParams.get('classLevel') || '';
  const section = searchParams.get('section') || '';
  const examinationId = searchParams.get('examinationId') || '';
  const examKey = type === 'EXAM' && examinationId ? examinationId : 'GENERAL';
  const format = searchParams.get('format') || '';
  const month = searchParams.get('month') || '';

  // Strictly scope SCHOOL_COORDINATOR to their own school!
  const schoolId =
    session.role === 'SCHOOL_COORDINATOR'
      ? session.schoolId || '__none__'
      : searchParams.get('schoolId') || '';

  // CSV historical export
  if (format === 'csv') {
    const whereHist: any = {};
    if (schoolId) whereHist.schoolId = schoolId;
    if (classLevel) whereHist.classLevel = classLevel;
    if (type) whereHist.type = type;
    if (examinationId) whereHist.examinationId = examinationId;
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const start = new Date(`${month}-01T00:00:00.000Z`);
      const end = new Date(start);
      end.setUTCMonth(end.getUTCMonth() + 1);
      whereHist.date = { gte: start, lt: end };
    }
    const rows = await prisma.attendanceRecord.findMany({
      where: whereHist,
      include: {
        student: { select: { studentUid: true, fullName: true } },
        school: { select: { schoolName: true } },
        examination: { select: { shortTitle: true } },
      },
      orderBy: [{ date: 'desc' }, { classLevel: 'asc' }],
      take: 2000,
    });
    const csv = buildCsvString(
      ['Date', 'Type', 'Student UID', 'Student Name', 'Class', 'Section', 'School', 'Exam', 'Status', 'Remarks', 'Marked By'],
      rows.map((r) => [
        r.date.toISOString().slice(0, 10),
        r.type,
        r.student.studentUid,
        r.student.fullName,
        r.classLevel,
        r.section || '',
        r.school?.schoolName || '',
        r.examination?.shortTitle || '',
        r.status,
        r.remarks || '',
        r.markedByName || '',
      ])
    );
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="IE-Attendance-${month || dateStr}.csv"`,
      },
    });
  }

  // Dual-branded PDF attendance sheet (single-school header OR combined per-row school logos!)
  if (format === 'pdf') {
    const pdfStudentWhere: any = {};
    if (schoolId) pdfStudentWhere.schoolId = schoolId;
    if (classLevel) pdfStudentWhere.currentClass = classLevel;
    if (section) pdfStudentWhere.section = section;
    if (type === 'EXAM' && examinationId) {
      pdfStudentWhere.registrations = { some: { examinationId } };
    }
    const [sheetStudents, sheetMarks] = await Promise.all([
      prisma.studentProfile.findMany({
        where: pdfStudentWhere,
        select: { id: true, studentUid: true, fullName: true, currentClass: true, section: true, schoolId: true, schoolName: true },
        orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
        take: 400,
      }),
      prisma.attendanceRecord.findMany({
        where: { date, type, examKey, ...(schoolId ? { schoolId } : {}), ...(classLevel ? { classLevel } : {}) },
      }),
    ]);
    const markMap = new Map(sheetMarks.map((m) => [m.studentId, m]));
    const headers = ['Student UID', 'Student Name', 'Class', 'School', 'Status', 'Remarks', 'Signature'];
    const rows = sheetStudents.map((st) => {
      const m = markMap.get(st.id);
      return [st.studentUid, st.fullName, `${st.currentClass}-${st.section || 'A'}`, st.schoolName, m?.status || 'NOT MARKED', m?.remarks || '', ''];
    });
    const title = `${type === 'EXAM' ? 'Examination' : type === 'CLASS' ? 'Class-wise' : 'Daily'} Attendance Sheet (${dateStr})`;
    const distinctIds = Array.from(new Set(sheetStudents.map((s) => s.schoolId).filter((x): x is string => Boolean(x))));

    if (schoolId) {
      const branding = await resolveSchoolBrandingForSchoolId(schoolId);
      if (!branding.isApproved) {
        return NextResponse.json(
          { error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Approved school logo required for school-branded Attendance Sheet PDF.` },
          { status: 409 }
        );
      }
      const pdfBytes = await generateReportPdf(title, headers, rows, {
        schoolLogoDataUri: branding.logoData,
        schoolName: branding.schoolName,
        schoolCode: branding.schoolCode,
        isMixedSchool: false,
      });
      return new NextResponse(Buffer.from(pdfBytes), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="IE-Attendance-${branding.schoolCode || dateStr}.pdf"`,
        },
      });
    }

    const logoMap = await getApprovedSchoolLogoMap(distinctIds);
    const rowLogos = sheetStudents.map((st) => {
      if (!st.schoolId) return null;
      const entry = logoMap.get(st.schoolId);
      return entry ? { dataUri: entry.logoData, schoolCode: entry.schoolCode } : { dataUri: null, schoolCode: 'PENDING' };
    });
    const pdfBytes = await generateReportPdf(title, headers, rows, {
      isMixedSchool: true,
      rowLogos,
    });
    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="IE-Attendance-${dateStr}.pdf"`,
      },
    });
  }

  const studentWhere: any = {};
  if (schoolId) studentWhere.schoolId = schoolId;
  if (classLevel) studentWhere.currentClass = classLevel;
  if (section) studentWhere.section = section;
  if (type === 'EXAM' && examinationId) {
    studentWhere.registrations = { some: { examinationId } };
  }

  const histWhere: any = {};
  if (schoolId) histWhere.schoolId = schoolId;
  if (classLevel) histWhere.classLevel = classLevel;
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const start = new Date(`${month}-01T00:00:00.000Z`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    histWhere.date = { gte: start, lt: end };
  }

  const [students, existing, history, schools, examinations] = await Promise.all([
    prisma.studentProfile.findMany({
      where: studentWhere,
      select: {
        id: true,
        studentUid: true,
        fullName: true,
        currentClass: true,
        section: true,
        schoolId: true,
        schoolName: true,
        photoUrl: true,
        photoStatus: true,
        photoUpdatedAt: true,
      },
      orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
      take: 300,
    }),
    prisma.attendanceRecord.findMany({
      where: {
        date,
        type,
        examKey,
        ...(schoolId ? { schoolId } : {}),
        ...(classLevel ? { classLevel } : {}),
      },
    }),
    prisma.attendanceRecord.findMany({
      where: histWhere,
      include: {
        student: { select: { studentUid: true, fullName: true } },
        examination: { select: { shortTitle: true } },
      },
      orderBy: [{ date: 'desc' }, { updatedAt: 'desc' }],
      take: 100,
    }),
    session.role === 'SCHOOL_COORDINATOR'
      ? Promise.resolve([])
      : prisma.school.findMany({
          where: { status: 'APPROVED' },
          select: { id: true, schoolName: true, schoolCode: true },
          orderBy: { schoolName: 'asc' },
        }),
    prisma.examination.findMany({
      select: { id: true, code: true, shortTitle: true, title: true },
      orderBy: { examDate: 'asc' },
    }),
  ]);

  const existingByStudent = new Map(existing.map((r) => [r.studentId, r]));
  const roster = students.map(({ photoUrl, ...s }) => {
    const rec = existingByStudent.get(s.id);
    return {
      ...s,
      hasPhoto: Boolean(photoUrl),
      status: rec?.status || null,
      remarks: rec?.remarks || '',
      markedAt: rec?.updatedAt || null,
      markedByName: rec?.markedByName || null,
    };
  });

  const summary = {
    totalStudents: roster.length,
    marked: existing.length,
    present: existing.filter((r) => r.status === 'PRESENT').length,
    absent: existing.filter((r) => r.status === 'ABSENT').length,
    late: existing.filter((r) => r.status === 'LATE').length,
    excused: existing.filter((r) => r.status === 'EXCUSED').length,
    ratePercent:
      existing.length > 0
        ? Math.round(
            ((existing.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length) /
              existing.length) *
              100
          )
        : 0,
  };

  return NextResponse.json({
    date: dateStr,
    type,
    summary,
    roster,
    history,
    schools,
    examinations,
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'ADMIN',
    'EXAM_MANAGER',
    'TEACHER',
    'SCHOOL_COORDINATOR',
  ]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = markSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid attendance payload.' },
        { status: 400 }
      );
    }

    const { type, entries } = parsed.data;
    const examinationId = type === 'EXAM' ? parsed.data.examinationId || null : null;
    if (type === 'EXAM' && !examinationId) {
      return NextResponse.json({ error: 'Select an examination for Exam Attendance.' }, { status: 400 });
    }
    const examKey = examinationId || 'GENERAL';
    const date = normalizeUtcDate(parsed.data.date);

    const ids = Array.from(new Set(entries.map((e) => e.studentId)));
    const students = await prisma.studentProfile.findMany({
      where: {
        id: { in: ids },
        ...(session.role === 'SCHOOL_COORDINATOR' ? { schoolId: session.schoolId || '__none__' } : {}),
      },
      select: { id: true, schoolId: true, currentClass: true, section: true },
    });
    const studentMap = new Map(students.map((s) => [s.id, s]));

    let saved = 0;
    for (const entry of entries) {
      const stu = studentMap.get(entry.studentId);
      if (!stu) continue;
      await prisma.attendanceRecord.upsert({
        where: {
          studentId_date_type_examKey: {
            studentId: stu.id,
            date,
            type,
            examKey,
          },
        },
        update: {
          status: entry.status,
          remarks: entry.remarks?.trim() || null,
          markedById: session.userId,
          markedByName: session.name || session.email,
        },
        create: {
          studentId: stu.id,
          schoolId: stu.schoolId,
          examinationId,
          examKey,
          date,
          type,
          classLevel: stu.currentClass,
          section: stu.section || 'A',
          status: entry.status,
          remarks: entry.remarks?.trim() || null,
          markedById: session.userId,
          markedByName: session.name || session.email,
        },
      });
      saved += 1;
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'ATTENDANCE_MARKED',
      entity: 'AttendanceRecord',
      details: { date: parsed.data.date, type, examinationId, saved },
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return NextResponse.json({
      success: true,
      saved,
      message: `Attendance saved safely for ${saved} student${saved === 1 ? '' : 's'} (${parsed.data.date}).`,
    });
  } catch (err) {
    console.error('Attendance POST error:', err);
    return NextResponse.json({ error: 'Unable to save attendance records.' }, { status: 500 });
  }
}
