import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import {
  resolveSnapshotOrCurrentBranding,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';
import { generateResultCardPdf } from '@/lib/pdf';
import { formatDate, safeJsonParse } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * GET /api/results/[id]/pdf
 * Generates a Dual-Branded Result Card / Mark Sheet PDF.
 * Uses frozen school logo snapshot if captured when published (historical preservation!).
 * Blocks issuance (409) if linked to a school without an approved logo and no snapshot.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await prisma.result.findFirst({
      where: { OR: [{ id }, { rollNumber: id }] },
      include: {
        student: {
          include: {
            school: { select: { id: true, schoolCode: true, schoolName: true } },
          },
        },
        examination: true,
        registration: { select: { regNumber: true, section: true } },
      },
    });

    if (!result) {
      return NextResponse.json({ error: 'Result not found.' }, { status: 404 });
    }

    const session = await getSession();
    const isAdmin = session && ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(session.role);
    if (!result.published && !isAdmin) {
      return NextResponse.json({ error: 'This result has not been published yet.' }, { status: 403 });
    }

    // Strict Student ID -> School ID mapping check (use student.schoolId as authority!)
    const effectiveSchoolId = result.student.schoolId || result.schoolId;
    if (result.student.schoolId && result.schoolId && result.student.schoolId !== result.schoolId) {
      return NextResponse.json(
        { error: 'Cross-school mapping mismatch detected. Contact Super Admin.' },
        { status: 409 }
      );
    }

    const branding = await resolveSnapshotOrCurrentBranding({
      schoolId: effectiveSchoolId,
      schoolName: result.student.school?.schoolName || result.student.schoolName,
      snapshotLogoData: result.schoolLogoData,
      snapshotLogoVersion: result.schoolLogoVersion,
      snapshotLogoSha256: result.schoolLogoSha256,
    });

    if (effectiveSchoolId && (!branding.isApproved || !branding.logoData)) {
      return NextResponse.json(
        {
          error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Approved school logo required before issuing Result Card / Mark Sheet.`,
          code: 'SCHOOL_LOGO_PENDING_VERIFICATION',
        },
        { status: 409 }
      );
    }

    const appUrl = process.env.APP_URL || new URL(req.url).origin;
    const pdfBytes = await generateResultCardPdf({
      studentUid: result.student.studentUid,
      studentName: result.student.fullName,
      parentName: result.student.parentName,
      schoolName: result.student.school?.schoolName || result.student.schoolName,
      schoolCode: result.student.school?.schoolCode || null,
      classLevel: result.classLevel,
      section: result.registration.section || 'A',
      rollNumber: result.rollNumber,
      regNumber: result.registration.regNumber,
      examTitle: result.examination.title,
      examCode: result.examination.code,
      academicSession: result.examination.academicSession,
      marksObtained: result.marksObtained,
      totalMarks: result.totalMarks,
      percentage: result.percentage,
      status: result.status,
      achievementCategory: result.achievementCategory,
      nationalRank: result.nationalRank,
      stateRank: result.stateRank,
      districtRank: result.districtRank,
      classRank: result.classRank,
      schoolRank: result.schoolRank,
      subjectBreakdown: safeJsonParse<Array<{ topic: string; obtained: number; total: number }>>(
        result.subjectBreakdown,
        []
      ),
      publishedDate: formatDate(result.publishedAt || result.updatedAt),
      studentPhotoDataUri: result.student.photoUrl,
      schoolLogoDataUri: branding.logoData,
      isSnapshotBranding: branding.isSnapshot,
      verifyUrl: `${appUrl}/verify/${encodeURIComponent(result.rollNumber)}`,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="ResultCard-${result.rollNumber}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Result Card PDF error:', err);
    return NextResponse.json({ error: 'Unable to generate Result Card PDF.' }, { status: 500 });
  }
}
