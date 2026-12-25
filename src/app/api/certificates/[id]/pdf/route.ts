import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { generateCertificatePdf } from '@/lib/pdf';
import { formatDate } from '@/lib/utils';

const CATEGORY_LABELS: Record<string, string> = {
  PARTICIPATION: 'Certificate of Participation',
  MERIT: 'Certificate of Merit',
  EXCELLENCE: 'Certificate of Excellence',
  ACHIEVEMENT: 'Certificate of Achievement',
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
      include: { template: true },
    });

    if (!cert) {
      return NextResponse.json({ error: 'Certificate not found.' }, { status: 404 });
    }
    if (cert.revoked) {
      return NextResponse.json({ error: 'This certificate has been revoked and cannot be downloaded.' }, { status: 403 });
    }

    await prisma.certificate.update({
      where: { id: cert.id },
      data: { downloadCount: { increment: 1 } },
    });

    const appUrl = process.env.APP_URL || new URL(req.url).origin;
    const pdfBytes = await generateCertificatePdf({
      certificateNumber: cert.certificateNumber,
      verificationCode: cert.verificationCode,
      categoryLabel: CATEGORY_LABELS[cert.category] || cert.category,
      recipientName: cert.recipientName,
      schoolName: cert.schoolName || 'Independent Scholar',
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
      verifyUrl: `${appUrl}/verify/${cert.verificationCode}`,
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
