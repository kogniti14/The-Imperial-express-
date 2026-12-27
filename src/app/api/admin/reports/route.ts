import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { buildXlsxBuffer, buildCsvString } from '@/lib/excel';
import { generateReportPdf } from '@/lib/pdf';
import {
  getApprovedSchoolLogoMap,
  resolveSchoolBrandingForSchoolId,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';
import { formatDate } from '@/lib/utils';

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'registrations';
  const format = (searchParams.get('format') || 'xlsx').toLowerCase();
  const schoolIdFilter = searchParams.get('schoolId') || '';

  let title = 'Report';
  let headers: string[] = [];
  let rows: string[][] = [];
  let rowSchoolIds: Array<string | null> = [];

  if (type === 'registrations') {
    title = 'Student Registration Report';
    headers = ['Reg Number', 'Student', 'Class', 'Exam', 'School', 'Mode', 'Fee (INR)', 'Payment', 'Status', 'Date'];
    const data = await prisma.registration.findMany({
      where: schoolIdFilter ? { OR: [{ schoolId: schoolIdFilter }, { student: { schoolId: schoolIdFilter } }] } : undefined,
      include: { student: true, examination: true },
      orderBy: { createdAt: 'desc' },
    });
    rows = data.map((r) => [
      r.regNumber, r.student.fullName, r.classLevel, r.examination.shortTitle,
      r.student.schoolName, r.mode, String(r.finalFee), r.paymentStatus, r.status, formatDate(r.createdAt),
    ]);
    rowSchoolIds = data.map((r) => r.student.schoolId || r.schoolId);
  } else if (type === 'schools') {
    title = 'School Registration Report';
    headers = ['Code', 'School Name', 'UDISE', 'Logo Status', 'Principal', 'City', 'State', 'Board', 'Strength', 'Status'];
    const data = await prisma.school.findMany({ orderBy: { createdAt: 'desc' } });
    rows = data.map((s) => [
      s.schoolCode, s.schoolName, s.udiseCode || '-', s.logoStatus, s.principalName,
      s.city, s.state, s.schoolBoard, String(s.totalStudentStrength), s.status,
    ]);
    rowSchoolIds = data.map((s) => s.id);
  } else if (type === 'payments' || type === 'revenue') {
    title = 'Payment & Revenue Report';
    headers = ['Order Ref', 'Txn Ref', 'Payer', 'Email', 'Amount', 'Gateway', 'Method', 'Status', 'Verified At'];
    const data = await prisma.payment.findMany({
      where: schoolIdFilter ? { schoolId: schoolIdFilter } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    rows = data.map((p) => [
      p.orderRef, p.transactionRef || '-', p.payerName, p.payerEmail,
      String(p.amount), p.gateway, p.method || '-', p.status, formatDate(p.verifiedAt),
    ]);
    rowSchoolIds = data.map((p) => p.schoolId);
  } else if (type === 'results' || type === 'rankings') {
    title = type === 'rankings' ? 'Merit & Rank Holder Report' : 'Examination Results & Ranking Report';
    headers = ['Roll No', 'Student', 'Class', 'Exam', 'School', 'Marks', 'Total', '%', 'Nat Rank', 'School Rank'];
    const data = await prisma.result.findMany({
      where: schoolIdFilter ? { OR: [{ schoolId: schoolIdFilter }, { student: { schoolId: schoolIdFilter } }] } : undefined,
      include: { student: true, examination: true },
      orderBy: [{ examinationId: 'asc' }, { nationalRank: 'asc' }],
    });
    rows = data.map((r) => [
      r.rollNumber, r.student.fullName, r.classLevel, r.examination.shortTitle, r.student.schoolName,
      String(r.marksObtained), String(r.totalMarks), `${r.percentage}%`,
      String(r.nationalRank ?? '-'), String(r.schoolRank ?? '-'),
    ]);
    rowSchoolIds = data.map((r) => r.student.schoolId || r.schoolId);
  } else if (type === 'certificates') {
    title = 'Certificate Distribution Report';
    headers = ['Cert No', 'Verify ID', 'Recipient', 'Category', 'School', 'Exam', 'Session', 'Issued', 'Revoked'];
    const data = await prisma.certificate.findMany({
      where: schoolIdFilter ? { schoolId: schoolIdFilter } : undefined,
      include: { student: { select: { schoolId: true } } },
      orderBy: { createdAt: 'desc' },
    });
    rows = data.map((c) => [
      c.certificateNumber, c.verificationCode, c.recipientName, c.category,
      c.schoolName || '-', c.examinationTitle || '-', c.academicSession, formatDate(c.issueDate), c.revoked ? 'YES' : 'NO',
    ]);
    rowSchoolIds = data.map((c) => c.student?.schoolId || c.schoolId);
  } else if (type === 'toppers') {
    title = 'Toppers & Medalists Summary Report';
    headers = ['Exam', 'Class', 'Nat Rank', 'Student', 'School', 'State', 'Marks', '%', 'Category'];
    const data = await prisma.result.findMany({
      where: {
        nationalRank: { lte: 3 },
        ...(schoolIdFilter ? { OR: [{ schoolId: schoolIdFilter }, { student: { schoolId: schoolIdFilter } }] } : {}),
      },
      include: { student: true, examination: true },
      orderBy: [{ examinationId: 'asc' }, { classLevel: 'asc' }, { nationalRank: 'asc' }],
    });
    rows = data.map((r) => [
      r.examination.shortTitle, `Class ${r.classLevel}`, `#${r.nationalRank}`,
      r.student.fullName, r.student.schoolName, r.student.state,
      `${r.marksObtained}/${r.totalMarks}`, `${r.percentage}%`, r.achievementCategory || 'Medalist',
    ]);
    rowSchoolIds = data.map((r) => r.student.schoolId || r.schoolId);
  } else if (type === 'performance') {
    title = 'Examination Performance Analytics Report';
    headers = ['Exam', 'Appeared', 'Avg %', 'Highest %', 'Lowest %', 'Distinction (90%+)', 'Merit (75%+)', 'Pass %'];
    const exams = await prisma.examination.findMany({
      include: { results: true },
      orderBy: { examDate: 'asc' },
    });
    rows = exams.map((ex) => {
      const n = ex.results.length;
      if (n === 0) return [ex.shortTitle, '0', '0%', '0%', '0%', '0', '0', '0%'];
      const pcts = ex.results.map((r) => r.percentage);
      const avg = (pcts.reduce((a, b) => a + b, 0) / n).toFixed(1);
      const dist = pcts.filter((p) => p >= 90).length;
      const merit = pcts.filter((p) => p >= 75 && p < 90).length;
      const passed = pcts.filter((p) => p >= 40).length;
      return [
        ex.shortTitle, String(n), `${avg}%`, `${Math.max(...pcts)}%`, `${Math.min(...pcts)}%`,
        String(dist), String(merit), `${((passed / n) * 100).toFixed(1)}%`,
      ];
    });
  } else {
    title = 'Class-wise Student Report';
    headers = ['Student UID', 'Full Name', 'Class', 'Section', 'School', 'City', 'State', 'Parent Mobile'];
    const data = await prisma.studentProfile.findMany({
      where: schoolIdFilter ? { schoolId: schoolIdFilter } : undefined,
      orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
    });
    rows = data.map((s) => [
      s.studentUid, s.fullName, s.currentClass, s.section || 'A', s.schoolName, s.city, s.state, s.parentMobile,
    ]);
    rowSchoolIds = data.map((s) => s.schoolId);
  }

  if (format === 'csv') {
    const csv = buildCsvString(headers, rows);
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="IE-${type}-report.csv"`,
      },
    });
  }

  if (format === 'pdf') {
    const distinctSchools = Array.from(new Set(rowSchoolIds.filter((s): s is string => Boolean(s))));

    // Case 1: Single-school report (explicit filter OR all rows belong to the exact same school)
    if (schoolIdFilter || (distinctSchools.length === 1 && rowSchoolIds.every((id) => !id || id === distinctSchools[0]))) {
      const targetSchoolId = schoolIdFilter || distinctSchools[0];
      const branding = await resolveSchoolBrandingForSchoolId(targetSchoolId);
      if (schoolIdFilter && !branding.isApproved) {
        return NextResponse.json(
          { error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Approved school logo required for school-branded PDF report.` },
          { status: 409 }
        );
      }
      const pdfBytes = await generateReportPdf(title, headers, rows, {
        schoolLogoDataUri: branding.isApproved ? branding.logoData : null,
        schoolName: branding.schoolName,
        schoolCode: branding.schoolCode,
        isMixedSchool: false,
      });
      return new NextResponse(Buffer.from(pdfBytes), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="IE-${type}-${branding.schoolCode || 'report'}.pdf"`,
        },
      });
    }

    // Case 2: Combined multi-school report — NEVER use one school's logo for the whole report!
    // Render each student's OWN approved school logo alongside their row.
    const logoMap = await getApprovedSchoolLogoMap(distinctSchools);
    const rowLogos = rowSchoolIds.map((sid) => {
      if (!sid) return null;
      const entry = logoMap.get(sid);
      return entry
        ? { dataUri: entry.logoData, schoolCode: entry.schoolCode }
        : { dataUri: null, schoolCode: 'PENDING' };
    });

    const pdfBytes = await generateReportPdf(title, headers, rows, {
      isMixedSchool: distinctSchools.length > 0,
      rowLogos: distinctSchools.length > 0 ? rowLogos : undefined,
    });
    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="IE-${type}-combined-report.pdf"`,
      },
    });
  }

  const xlsxBuf = await buildXlsxBuffer(title, headers, rows);
  return new NextResponse(new Uint8Array(xlsxBuf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="IE-${type}-report.xlsx"`,
    },
  });
}
