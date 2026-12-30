import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { generateAdmitCardPdf } from '@/lib/pdf';
import { buildVerifyUrl } from '@/lib/public-url';
import {
  resolveSnapshotOrCurrentBranding,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';
import { formatDate } from '@/lib/utils';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const admit = await prisma.admitCard.findFirst({
      where: {
        OR: [{ id }, { rollNumber: id }],
      },
      include: {
        student: {
          include: {
            user: true,
            school: { select: { id: true, schoolCode: true, schoolName: true } },
          },
        },
        examination: true,
        registration: true,
        centre: true,
      },
    });

    if (!admit) {
      return NextResponse.json({ error: 'Admit card not found.' }, { status: 404 });
    }

    const session = await getSession();
    const isOwner = session && admit.student.userId === session.userId;
    const isSchool = session && session.schoolId && admit.registration.schoolId === session.schoolId;
    const isAdmin = session && ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);

    if (!isOwner && !isSchool && !isAdmin) {
      return NextResponse.json({ error: 'Please sign in to download this admit card.' }, { status: 401 });
    }

    if (!admit.published && !isAdmin) {
      return NextResponse.json({ error: 'This admit card has not been published yet.' }, { status: 403 });
    }

    // Strict Student ID -> School ID authority check
    const studentSchoolId = admit.student.schoolId;
    if (studentSchoolId && admit.schoolId && admit.schoolId !== studentSchoolId) {
      return NextResponse.json(
        { error: 'Cross-school mapping mismatch detected on this Admit Card. Contact Super Admin.' },
        { status: 409 }
      );
    }

    const effectiveSchoolId = studentSchoolId || admit.schoolId || admit.registration.schoolId;
    const branding = await resolveSnapshotOrCurrentBranding({
      schoolId: effectiveSchoolId,
      schoolName: admit.issuedSchoolName || admit.student.school?.schoolName || admit.student.schoolName,
      snapshotLogoData: admit.schoolLogoData,
      snapshotLogoVersion: admit.schoolLogoVersion,
      snapshotLogoSha256: admit.schoolLogoSha256,
    });

    if (effectiveSchoolId && (!branding.isApproved || !branding.logoData)) {
      return NextResponse.json(
        {
          error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Dual-branded Admit Card cannot be issued until the registered school logo is approved.`,
          code: 'SCHOOL_LOGO_PENDING_VERIFICATION',
        },
        { status: 409 }
      );
    }

    await prisma.admitCard.update({
      where: { id: admit.id },
      data: { downloadedCount: { increment: 1 } },
    });

    const verifyUrl = buildVerifyUrl(admit.qrCodeToken, 'admit-card', req);
    const pdfBytes = await generateAdmitCardPdf({
      rollNumber: admit.rollNumber,
      regNumber: admit.registration.regNumber,
      studentName: admit.student.fullName,
      parentName: admit.student.parentName,
      schoolName: admit.issuedSchoolName || admit.student.school?.schoolName || admit.student.schoolName,
      schoolCode: admit.issuedSchoolCode || admit.student.school?.schoolCode || null,
      schoolLogoDataUri: branding.logoData,
      isSnapshotBranding: branding.isSnapshot,
      classLevel: admit.registration.classLevel,
      section: admit.registration.section || 'A',
      examTitle: admit.examination.title,
      examCode: admit.examination.code,
      subject: admit.examination.subject,
      examDate: formatDate(admit.examination.examDate),
      examTimeSlot: admit.examination.examTimeSlot,
      durationMinutes: admit.examination.durationMinutes,
      centreName: admit.centre?.name || 'Designated School / Online Examination Centre',
      centreAddress: admit.centre ? `${admit.centre.address}, ${admit.centre.city}, ${admit.centre.state} - ${admit.centre.pinCode}` : 'Verify centre notice in dashboard',
      seatNumber: admit.seatNumber || 'A-01',
      academicSession: admit.registration.academicSession,
      instructions: [
        'Carry a printed copy of this Admit Card along with your valid School Identity Card.',
        'Report to the examination centre at least 30 minutes prior to the scheduled start time.',
        'Electronic gadgets, calculators, smartwatches, and reference books are strictly forbidden.',
        'For OMR mode, use only a blue or black ballpoint pen and darken bubbles completely.',
        'For online mode, stay in full-screen exam view; answers auto-save and auto-submit on timeout.',
      ],
      verifyUrl,
      studentPhotoDataUri: admit.student.photoUrl,
      studentPhotoStatus: admit.student.photoStatus,
    });

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="AdmitCard-${admit.rollNumber}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Admit card PDF error:', err);
    return NextResponse.json({ error: 'Unable to generate Admit Card PDF.' }, { status: 500 });
  }
}
