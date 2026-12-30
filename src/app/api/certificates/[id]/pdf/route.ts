import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { generateCertificatePdf } from '@/lib/pdf';
import { buildVerifyUrl } from '@/lib/public-url';
import {
  resolveSnapshotOrCurrentBranding,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';
import { formatDate } from '@/lib/utils';

const CATEGORY_LABELS: Record<string, string> = {
  PARTICIPATION: 'Certificate of Participation',
  MERIT: 'Certificate of Merit',
  EXCELLENCE: 'Certificate of Excellence',
  ACHIEVEMENT: 'Certificate of Achievement',
  TOPPER: 'Topper Certificate',
  SCHOOL_RECOGNITION: 'School Recognition Certificate',
  TEACHER_APPRECIATION: 'Teacher Appreciation Certificate',
};

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const cert = await prisma.certificate.findFirst({
      where: {
        OR: [{ id }, { verificationCode: id }],
      },
      include: {
        template: true,
        student: { select: { schoolId: true } },
        school: { select: { id: true, schoolCode: true, schoolName: true } },
      },
    });

    if (!cert) {
      return NextResponse.json({ error: 'Certificate not found.' }, { status: 404 });
    }
    if (cert.revoked) {
      return NextResponse.json({ error: 'This certificate has been revoked and cannot be downloaded.' }, { status: 403 });
    }

    // Strict Student ID -> School ID consistency guard
    if (cert.student?.schoolId && cert.schoolId && cert.student.schoolId !== cert.schoolId) {
      return NextResponse.json(
        { error: 'Cross-school mapping mismatch detected on this Certificate. Contact Super Admin.' },
        { status: 409 }
      );
    }

    const effectiveSchoolId = cert.student?.schoolId || cert.schoolId;

    // Historical preservation: ALWAYS prefer frozen snapshot captured when certificate was issued!
    const branding = await resolveSnapshotOrCurrentBranding({
      schoolId: effectiveSchoolId,
      schoolName: cert.school?.schoolName || cert.schoolName,
      snapshotLogoData: cert.schoolLogoData,
      snapshotLogoVersion: cert.schoolLogoVersion,
      snapshotLogoSha256: cert.schoolLogoSha256,
    });

    // Block download for school-linked certificates if no snapshot AND school logo isn't approved yet
    if (effectiveSchoolId && (!branding.isApproved || !branding.logoData)) {
      return NextResponse.json(
        {
          error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Dual-branded certificate requires an approved logo for ${cert.schoolName || effectiveSchoolId}.`,
          code: 'SCHOOL_LOGO_PENDING_VERIFICATION',
        },
        { status: 409 }
      );
    }

    await prisma.certificate.update({
      where: { id: cert.id },
      data: { downloadCount: { increment: 1 } },
    });

    const verifyUrl = buildVerifyUrl(cert.verificationCode, 'certificate', req);
    const pdfBytes = await generateCertificatePdf({
      certificateNumber: cert.certificateNumber,
      verificationCode: cert.verificationCode,
      categoryLabel: CATEGORY_LABELS[cert.category] || cert.category,
      recipientName: cert.recipientName,
      schoolName: cert.school?.schoolName || cert.schoolName || 'Independent Scholar',
      schoolCode: cert.school?.schoolCode || null,
      schoolLogoDataUri: branding.logoData,
      isSnapshotBranding: branding.isSnapshot,
      classLevel: cert.classLevel,
      examinationTitle: cert.examinationTitle,
      achievementText: cert.achievementText,
      rankText: cert.rankText,
      academicSession: cert.academicSession,
      issueDate: formatDate(cert.issueDate),
      signatoryName: cert.template?.signatoryName || 'Dr. Raghavendra Kulkarni',
      signatoryTitle: cert.template?.signatoryTitle || 'Controller of Examinations',
      secondSignName: cert.template?.secondSignName || 'Prof. Meenakshi Nair',
      secondSignRole: cert.template?.secondSignRole || 'Chairperson, Academic Council',
      verifyUrl,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Certificate-${cert.verificationCode}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Certificate PDF error:', err);
    return NextResponse.json({ error: 'Failed to generate certificate PDF.' }, { status: 500 });
  }
}
