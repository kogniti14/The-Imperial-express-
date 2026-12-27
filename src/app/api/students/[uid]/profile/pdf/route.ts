import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { assertDualBrandingReadyForIssuance } from '@/lib/school-branding';
import { generateStudentProfilePdf } from '@/lib/pdf';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

/**
 * GET /api/students/[uid]/profile/pdf
 * Generates a Dual-Branded Student Profile Dossier PDF.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ uid: string }> }
) {
  try {
    const { uid } = await context.params;
    const student = await prisma.studentProfile.findFirst({
      where: { OR: [{ studentUid: uid }, { id: uid }] },
      include: {
        user: { select: { email: true, mobile: true } },
        school: { select: { id: true, schoolCode: true, schoolName: true, udiseCode: true } },
        registrations: {
          include: {
            examination: { select: { shortTitle: true, title: true } },
            admitCard: { select: { rollNumber: true } },
            result: { select: { marksObtained: true, totalMarks: true, percentage: true, nationalRank: true, published: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        certificates: {
          where: { revoked: false },
          select: { certificateNumber: true, category: true, verificationCode: true, issueDate: true },
          orderBy: { issueDate: 'desc' },
        },
      },
    });
    if (!student) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }

    const session = await getSession();
    const isOwner = session && student.userId === session.userId;
    const isSchool = session && session.schoolId && student.schoolId === session.schoolId;
    const isAdmin = session && ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(session.role);
    if (!isOwner && !isSchool && !isAdmin) {
      return NextResponse.json({ error: 'Please sign in to download this Student Profile PDF.' }, { status: 401 });
    }

    const brandingCheck = await assertDualBrandingReadyForIssuance(student.schoolId, {
      allowIndependentWithoutSchool: true,
    });
    if (!brandingCheck.ok) {
      return NextResponse.json(
        { error: brandingCheck.error, code: 'SCHOOL_LOGO_PENDING_VERIFICATION' },
        { status: brandingCheck.status }
      );
    }

    const appUrl = process.env.APP_URL || new URL(req.url).origin;
    const pdfBytes = await generateStudentProfilePdf({
      studentUid: student.studentUid,
      studentName: student.fullName,
      classLevel: student.currentClass,
      section: student.section || 'A',
      dob: formatDate(student.dateOfBirth),
      parentName: student.parentName,
      parentMobile: student.parentMobile,
      email: student.user.email,
      schoolName: student.school?.schoolName || student.schoolName,
      schoolCode: student.school?.schoolCode || null,
      udiseCode: student.school?.udiseCode || null,
      address: `${student.city}, ${student.state} - ${student.pinCode}`,
      academicSession: student.academicSession,
      studentPhotoDataUri: student.photoUrl,
      studentPhotoStatus: student.photoStatus,
      schoolLogoDataUri: brandingCheck.branding.logoData,
      registrations: student.registrations.map((r) => ({
        exam: r.examination.shortTitle,
        regNumber: r.regNumber,
        rollNumber: r.admitCard?.rollNumber || 'Pending',
        paymentStatus: r.paymentStatus,
        score: r.result?.published
          ? `${r.result.marksObtained}/${r.result.totalMarks} (${r.result.percentage}%)`
          : 'Pending',
      })),
      certificates: student.certificates.map((c) => ({
        certNo: c.certificateNumber,
        category: c.category,
        verifyCode: c.verificationCode,
        issueDate: formatDate(c.issueDate),
      })),
      verifyUrl: `${appUrl}/verify/${encodeURIComponent(student.studentUid)}`,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="StudentProfile-${student.studentUid}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Student Profile PDF error:', err);
    return NextResponse.json({ error: 'Unable to generate Student Profile PDF.' }, { status: 500 });
  }
}
