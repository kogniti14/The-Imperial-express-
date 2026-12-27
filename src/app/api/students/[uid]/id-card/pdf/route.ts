import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { assertDualBrandingReadyForIssuance } from '@/lib/school-branding';
import { generateStudentIdCardPdf } from '@/lib/pdf';

export const dynamic = 'force-dynamic';

/**
 * GET /api/students/[uid]/id-card/pdf
 * Generates a Dual-Branded Student Identity Card PDF:
 *   THE IMPERIAL EXPRESS logo + student's OWN approved School Logo + Centralized Passport Photo + QR.
 * Strictly blocks issuance (409) with "School Logo Pending Verification" if school logo is unapproved.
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
        user: { select: { id: true, email: true } },
        school: { select: { id: true, schoolCode: true, schoolName: true, udiseCode: true } },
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
      return NextResponse.json({ error: 'Please sign in to download this Student Identity Card.' }, { status: 401 });
    }

    // Strict Student ID -> School ID -> Approved School Logo verification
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
    const pdfBytes = await generateStudentIdCardPdf({
      studentUid: student.studentUid,
      studentName: student.fullName,
      classLevel: student.currentClass,
      section: student.section || 'A',
      parentName: student.parentName,
      parentMobile: student.parentMobile,
      academicSession: student.academicSession,
      schoolName: student.school?.schoolName || student.schoolName,
      schoolCode: student.school?.schoolCode || null,
      udiseCode: student.school?.udiseCode || null,
      cityState: `${student.city}, ${student.state}`,
      studentPhotoDataUri: student.photoUrl,
      studentPhotoStatus: student.photoStatus,
      schoolLogoDataUri: brandingCheck.branding.logoData,
      verifyUrl: `${appUrl}/verify/${encodeURIComponent(student.studentUid)}`,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="IDCard-${student.studentUid}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Student ID Card PDF error:', err);
    return NextResponse.json({ error: 'Unable to generate Student Identity Card PDF.' }, { status: 500 });
  }
}
