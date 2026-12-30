import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { generateAdmitCardPdf, generateResultCardPdf } from '@/lib/pdf';
import { buildVerifyUrl } from '@/lib/public-url';
import { resolveSnapshotOrCurrentBranding } from '@/lib/school-branding';
import { buildZipBuffer } from '@/lib/zip-builder';
import { formatDate, safeJsonParse } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/documents/zip?type=admit-cards|report-cards&examinationId=...&schoolId=...
 * Streams a real ZIP archive containing individual PDFs (Super Admin / Admin only).
 */
export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const type = url.searchParams.get('type') || 'admit-cards';
  const examinationId = url.searchParams.get('examinationId') || undefined;
  const schoolId = url.searchParams.get('schoolId') || undefined;
  // Canonical public HTTPS base URL enforced inside buildVerifyUrl()

  const files: Array<{ name: string; data: Buffer }> = [];

  if (type === 'admit-cards') {
    const cards = await prisma.admitCard.findMany({
      where: {
        ...(examinationId ? { examinationId } : {}),
        ...(schoolId ? { OR: [{ schoolId }, { student: { schoolId } }] } : {}),
      },
      include: {
        student: { include: { school: { select: { id: true, schoolCode: true, schoolName: true } } } },
        examination: true,
        registration: true,
        centre: true,
      },
      take: 250,
    });

    for (const ac of cards) {
      const effSchoolId = ac.student.schoolId || ac.schoolId || ac.registration.schoolId;
      const branding = await resolveSnapshotOrCurrentBranding({
        schoolId: effSchoolId,
        schoolName: ac.issuedSchoolName || ac.student.school?.schoolName || ac.student.schoolName,
        snapshotLogoData: ac.schoolLogoData,
        snapshotLogoVersion: ac.schoolLogoVersion,
        snapshotLogoSha256: ac.schoolLogoSha256,
      });

      const pdfBytes = await generateAdmitCardPdf({
        rollNumber: ac.rollNumber,
        regNumber: ac.registration.regNumber,
        studentName: ac.student.fullName,
        parentName: ac.student.parentName,
        schoolName: ac.issuedSchoolName || ac.student.school?.schoolName || ac.student.schoolName,
        schoolCode: ac.issuedSchoolCode || ac.student.school?.schoolCode || null,
        schoolLogoDataUri: branding.logoData,
        isSnapshotBranding: branding.isSnapshot,
        classLevel: ac.registration.classLevel,
        section: ac.registration.section || 'A',
        examTitle: ac.examination.title,
        examCode: ac.examination.code,
        subject: ac.examination.subject,
        examDate: formatDate(ac.examination.examDate),
        examTimeSlot: ac.examination.examTimeSlot,
        durationMinutes: ac.examination.durationMinutes,
        centreName: ac.centre?.name || 'Designated School / Online Examination Centre',
        centreAddress: ac.centre ? `${ac.centre.address}, ${ac.centre.city}, ${ac.centre.state}` : 'Check dashboard',
        seatNumber: ac.seatNumber || 'A-01',
        academicSession: ac.registration.academicSession,
        instructions: ['Carry a printed copy of this Admit Card with School ID.', 'Report 30 minutes prior to exam start.'],
        verifyUrl: buildVerifyUrl(ac.qrCodeToken, 'admit-card', req),
        studentPhotoDataUri: ac.student.photoUrl,
        studentPhotoStatus: ac.student.photoStatus,
      });
      files.push({ name: `AdmitCard-${ac.rollNumber}.pdf`, data: Buffer.from(pdfBytes) });
    }
  } else {
    const results = await prisma.result.findMany({
      where: {
        ...(examinationId ? { examinationId } : {}),
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        student: { include: { school: { select: { id: true, schoolCode: true, schoolName: true } } } },
        examination: true,
        registration: { select: { regNumber: true, section: true } },
      },
      take: 250,
    });

    for (const r of results) {
      const effSchoolId = r.student.schoolId || r.schoolId;
      const branding = await resolveSnapshotOrCurrentBranding({
        schoolId: effSchoolId,
        schoolName: r.student.school?.schoolName || r.student.schoolName,
        snapshotLogoData: r.schoolLogoData,
        snapshotLogoVersion: r.schoolLogoVersion,
        snapshotLogoSha256: r.schoolLogoSha256,
      });

      const breakdownRaw = safeJsonParse<Record<string, number> | Array<{ topic: string; obtained: number; total: number }>>(r.subjectBreakdown, []);
      const subjectBreakdown = Array.isArray(breakdownRaw)
        ? breakdownRaw
        : Object.entries(breakdownRaw).map(([topic, obtained]) => ({
            topic,
            obtained: Number(obtained) || 0,
            total: r.totalMarks,
          }));

      const pdfBytes = await generateResultCardPdf({
        rollNumber: r.rollNumber,
        regNumber: r.registration.regNumber,
        studentUid: r.student.studentUid,
        studentName: r.student.fullName,
        parentName: r.student.parentName,
        classLevel: r.classLevel,
        section: r.registration.section || 'A',
        schoolName: r.student.school?.schoolName || r.student.schoolName,
        schoolCode: r.student.school?.schoolCode || null,
        schoolLogoDataUri: branding.logoData,
        isSnapshotBranding: branding.isSnapshot,
        studentPhotoDataUri: r.student.photoUrl,
        examTitle: r.examination.title,
        examCode: r.examination.code,
        marksObtained: r.marksObtained,
        totalMarks: r.totalMarks,
        percentage: r.percentage,
        status: r.status,
        achievementCategory: r.achievementCategory,
        subjectBreakdown,
        schoolRank: r.schoolRank,
        classRank: r.classRank,
        districtRank: r.districtRank,
        stateRank: r.stateRank,
        nationalRank: r.nationalRank,
        academicSession: r.examination.academicSession,
        publishedDate: r.publishedAt ? formatDate(r.publishedAt) : 'Draft / Unpublished',
        verifyUrl: buildVerifyUrl(r.rollNumber, 'report-card', req),
      });
      files.push({ name: `ReportCard-${r.rollNumber}.pdf`, data: Buffer.from(pdfBytes) });
    }
  }

  const zipBuffer = buildZipBuffer(files);
  const filename = type === 'admit-cards' ? 'ImperialExpress-AdmitCards.zip' : 'ImperialExpress-ReportCards.zip';

  return new NextResponse(new Uint8Array(zipBuffer), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
