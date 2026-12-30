import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { generateReceiptPdf } from '@/lib/pdf';
import { buildVerifyUrl } from '@/lib/public-url';
import { resolveSchoolBrandingForSchoolId } from '@/lib/school-branding';
import { formatDate, formatDateTime } from '@/lib/utils';

export async function GET(
  req: Request,
  context: { params: Promise<{ regNumber: string }> }
) {
  try {
    const { regNumber: rawReg } = await context.params;
    const regNumber = decodeURIComponent(rawReg);
    const registration = await prisma.registration.findUnique({
      where: { regNumber },
      include: {
        student: {
          include: {
            user: true,
            school: { select: { id: true, schoolCode: true, schoolName: true } },
          },
        },
        examination: true,
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    if (!registration) {
      return NextResponse.json({ error: 'Registration receipt not found.' }, { status: 404 });
    }

    const session = await getSession();
    const isOwner = session && registration.student.userId === session.userId;
    const isSchool = session && session.schoolId && registration.schoolId === session.schoolId;
    const isAdmin = session && ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);

    if (!isOwner && !isSchool && !isAdmin) {
      return NextResponse.json({ error: 'Please sign in to download this receipt.' }, { status: 401 });
    }

    const effectiveSchoolId = registration.student.schoolId || registration.schoolId;
    const branding = effectiveSchoolId ? await resolveSchoolBrandingForSchoolId(effectiveSchoolId) : null;

    const payment = registration.payments[0];
    const verifyUrl = buildVerifyUrl(registration.regNumber, 'registration', req);

    const pdfBytes = await generateReceiptPdf({
      regNumber: registration.regNumber,
      studentUid: registration.student.studentUid,
      studentName: registration.student.fullName,
      parentName: registration.student.parentName,
      email: registration.student.user.email,
      mobile: registration.student.parentMobile,
      schoolName: registration.student.school?.schoolName || registration.student.schoolName,
      schoolCode: registration.student.school?.schoolCode || null,
      schoolLogoDataUri: branding?.isApproved ? branding.logoData : null,
      classLevel: registration.classLevel,
      section: registration.section || 'A',
      examTitle: registration.examination.title,
      examCode: registration.examination.code,
      examDate: formatDate(registration.examination.examDate),
      academicSession: registration.academicSession,
      baseFee: registration.baseFee,
      discountAmount: registration.discountAmount,
      finalFee: registration.finalFee,
      paymentRef: payment?.transactionRef || payment?.orderRef || 'PENDING',
      paymentMethod: payment?.method || payment?.gateway || 'ONLINE',
      paymentStatus: registration.paymentStatus,
      paidAt: formatDateTime(payment?.verifiedAt || registration.createdAt),
      verifyUrl,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Receipt-${registration.regNumber}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Receipt PDF error:', err);
    return NextResponse.json({ error: 'Failed to generate receipt PDF.' }, { status: 500 });
  }
}
