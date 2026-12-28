import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { collectConsolidatedReportDataset, getIstDateParts } from '@/lib/daily-backup/data-collector';
import {
  buildCompleteStudentDatabaseExcel,
  buildConsolidatedExcelWorkbook,
  buildSchoolExcelWorkbook,
} from '@/lib/daily-backup/excel-generator';
import {
  buildCompleteStudentDatabasePdf,
  buildConsolidatedPdfReport,
  buildSchoolPdfReport,
} from '@/lib/daily-backup/pdf-generator';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Super Admin access required.' }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const exportType = sp.get('export');
  const studentId = sp.get('studentId');
  const schoolId = sp.get('schoolId');
  const ist = getIstDateParts();

  // Handle verified PDF/Excel downloads on demand
  if (exportType) {
    const dataset = await collectConsolidatedReportDataset(ist.dateStr);
    const reportCode = `EXP-${ist.dateStr.replace(/-/g, '')}`;

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'DATABASE_EXPORT',
        entity: 'Database',
        entityId: schoolId || studentId || 'ALL',
        details: `Exported ${exportType} by ${session.email}`,
        status: 'SUCCESS',
      },
    });

    if (exportType === 'all-students-xlsx') {
      const buf = await buildCompleteStudentDatabaseExcel(dataset.allStudents, dataset.reportDate);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="Complete_Student_Database_${dataset.reportDate}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    if (exportType === 'all-students-pdf') {
      const buf = await buildCompleteStudentDatabasePdf(dataset.allStudents, dataset.reportDate, dataset.generatedAt);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="Complete_Student_Database_${dataset.reportDate}.pdf"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    if (exportType === 'all-schools-xlsx') {
      const buf = await buildConsolidatedExcelWorkbook(dataset, reportCode);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="All_Schools_Consolidated_${dataset.reportDate}.xlsx"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    if (exportType === 'all-schools-pdf') {
      const buf = await buildConsolidatedPdfReport(dataset, reportCode);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="All_Schools_Consolidated_${dataset.reportDate}.pdf"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    if ((exportType === 'school-xlsx' || exportType === 'school-pdf') && schoolId) {
      const targetSchool = dataset.schools.find((s) => s.school.id === schoolId || s.school.schoolCode === schoolId);
      if (!targetSchool) return NextResponse.json({ error: 'School not found.' }, { status: 404 });
      const buf = exportType === 'school-xlsx'
        ? await buildSchoolExcelWorkbook(targetSchool, `${reportCode}-${targetSchool.school.schoolCode}`)
        : await buildSchoolPdfReport(targetSchool, `${reportCode}-${targetSchool.school.schoolCode}`);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': exportType === 'school-xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : 'application/pdf',
          'Content-Disposition': `attachment; filename="${targetSchool.school.schoolCode}_${dataset.reportDate}.${exportType === 'school-xlsx' ? 'xlsx' : 'pdf'}"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    if ((exportType === 'student-xlsx' || exportType === 'student-pdf') && studentId) {
      const st = dataset.allStudents.find((x) => x.studentId === studentId || x.studentUid === studentId);
      if (!st) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
      const buf = exportType === 'student-xlsx'
        ? await buildCompleteStudentDatabaseExcel([st], dataset.reportDate, `${st.studentUid} Profile`)
        : await buildCompleteStudentDatabasePdf([st], dataset.reportDate, dataset.generatedAt, `Student Profile - ${st.fullName} (${st.studentUid})`);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': exportType === 'student-xlsx'
            ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            : 'application/pdf',
          'Content-Disposition': `attachment; filename="${st.studentUid}_${dataset.reportDate}.${exportType === 'student-xlsx' ? 'xlsx' : 'pdf'}"`,
          'Cache-Control': 'no-store',
        },
      });
    }
    return NextResponse.json({ error: 'Invalid export type.' }, { status: 400 });
  }

  // Individual Student Full Profile
  if (studentId) {
    const dataset = await collectConsolidatedReportDataset(ist.dateStr);
    const flat = dataset.allStudents.find((s) => s.studentId === studentId || s.studentUid === studentId);
    if (!flat) return NextResponse.json({ error: 'Student record not found.' }, { status: 404 });
    const activity = await prisma.auditLog.findMany({
      where: {
        OR: [{ entityId: flat.studentId }, { entityId: flat.studentUid }],
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: { id: true, action: true, entity: true, details: true, status: true, createdAt: true },
    });
    return NextResponse.json({ student: flat, activity });
  }

  // Individual School Full Profile
  if (schoolId) {
    const dataset = await collectConsolidatedReportDataset(ist.dateStr);
    const sc = dataset.schools.find((x) => x.school.id === schoolId || x.school.schoolCode === schoolId);
    if (!sc) return NextResponse.json({ error: 'School record not found.' }, { status: 404 });
    return NextResponse.json({ school: sc });
  }

  // Directory + Search & Filters
  const q = (sp.get('q') || '').trim().toLowerCase();
  const classLevel = (sp.get('classLevel') || '').trim();
  const filterSchoolId = (sp.get('filterSchoolId') || '').trim();
  const regStatus = (sp.get('regStatus') || '').trim();
  const paymentStatus = (sp.get('paymentStatus') || '').trim();
  const examStatus = (sp.get('examStatus') || '').trim();
  const resultStatus = (sp.get('resultStatus') || '').trim();
  const certStatus = (sp.get('certStatus') || '').trim();
  const dateFrom = (sp.get('dateFrom') || '').trim();
  const dateTo = (sp.get('dateTo') || '').trim();
  const page = Math.max(1, Number(sp.get('page') || 1));
  const limit = Math.min(200, Math.max(10, Number(sp.get('limit') || 50)));

  const dataset = await collectConsolidatedReportDataset(ist.dateStr);

  let filteredStudents = dataset.allStudents;
  if (q) {
    filteredStudents = filteredStudents.filter((s) =>
      [s.fullName, s.studentUid, s.schoolName, s.schoolCode, s.udiseCode, s.parentMobile, s.parentEmail, s.studentEmail]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }
  if (classLevel) filteredStudents = filteredStudents.filter((s) => s.currentClass === classLevel);
  if (filterSchoolId) filteredStudents = filteredStudents.filter((s) => s.schoolId === filterSchoolId || s.schoolCode === filterSchoolId);
  if (regStatus) filteredStudents = filteredStudents.filter((s) => s.registrationStatus === regStatus);
  if (paymentStatus) filteredStudents = filteredStudents.filter((s) => s.paymentStatus === paymentStatus);
  if (examStatus) filteredStudents = filteredStudents.filter((s) => s.examEligibility === examStatus || s.admitCardReleaseStatus === examStatus);
  if (resultStatus) filteredStudents = filteredStudents.filter((s) => s.resultPublishedStatus === resultStatus);
  if (certStatus) filteredStudents = filteredStudents.filter((s) => s.certificateStatus === certStatus);
  if (dateFrom) {
    const df = new Date(`${dateFrom}T00:00:00.000+05:30`).getTime();
    filteredStudents = filteredStudents.filter((s) => new Date(s.registrationCreatedAt).getTime() >= df);
  }
  if (dateTo) {
    const dt = new Date(`${dateTo}T23:59:59.999+05:30`).getTime();
    filteredStudents = filteredStudents.filter((s) => new Date(s.registrationCreatedAt).getTime() <= dt);
  }

  const totalFiltered = filteredStudents.length;
  const pagedStudents = filteredStudents.slice((page - 1) * limit, page * limit);

  return NextResponse.json({
    summary: dataset.summary,
    schools: dataset.schools.map((sc) => ({
      ...sc.school,
      summary: sc.summary,
    })),
    students: pagedStudents,
    pagination: {
      page,
      limit,
      total: totalFiltered,
      totalPages: Math.max(1, Math.ceil(totalFiltered / limit)),
    },
  });
}
