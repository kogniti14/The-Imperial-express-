import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export async function GET(_req: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code: rawCode } = await context.params;
    const code = decodeURIComponent(rawCode).trim();

    // 1. Certificate check
    const cert = await prisma.certificate.findFirst({
      where: {
        OR: [{ verificationCode: code }, { certificateNumber: code }],
      },
    });
    if (cert) {
      return NextResponse.json({
        found: true,
        type: 'CERTIFICATE',
        valid: !cert.revoked,
        record: {
          certificateNumber: cert.certificateNumber,
          verificationCode: cert.verificationCode,
          category: cert.category,
          recipientName: cert.recipientName,
          schoolName: cert.schoolName,
          classLevel: cert.classLevel,
          examinationTitle: cert.examinationTitle,
          achievementText: cert.achievementText,
          rankText: cert.rankText,
          academicSession: cert.academicSession,
          issueDate: cert.issueDate,
          revoked: cert.revoked,
          revokedReason: cert.revokedReason,
          downloadUrl: cert.revoked ? null : `/api/certificates/${cert.id}/pdf`,
        },
      });
    }

    // 2. Admit Card QR token / Roll number check
    const admit = await prisma.admitCard.findFirst({
      where: { OR: [{ qrCodeToken: code }, { rollNumber: code }] },
      include: {
        student: { select: { fullName: true, schoolName: true } },
        examination: { select: { title: true, code: true, examDate: true, examTimeSlot: true } },
        centre: { select: { name: true, city: true } },
        registration: { select: { classLevel: true, regNumber: true, academicSession: true } },
      },
    });
    if (admit) {
      return NextResponse.json({
        found: true,
        type: 'ADMIT_CARD',
        valid: admit.published,
        record: {
          rollNumber: admit.rollNumber,
          regNumber: admit.registration.regNumber,
          candidateName: admit.student.fullName,
          schoolName: admit.student.schoolName,
          classLevel: admit.registration.classLevel,
          examinationTitle: admit.examination.title,
          examDate: admit.examination.examDate,
          examTimeSlot: admit.examination.examTimeSlot,
          centreName: admit.centre?.name || 'Online / School Centre',
          published: admit.published,
        },
      });
    }

    // 3. Registration number check
    const reg = await prisma.registration.findUnique({
      where: { regNumber: code },
      include: {
        student: { select: { fullName: true, schoolName: true } },
        examination: { select: { title: true, code: true, examDate: true } },
      },
    });
    if (reg) {
      return NextResponse.json({
        found: true,
        type: 'REGISTRATION',
        valid: reg.paymentStatus === 'PAID' && reg.status === 'APPROVED',
        record: {
          regNumber: reg.regNumber,
          studentName: reg.student.fullName,
          schoolName: reg.student.schoolName,
          classLevel: reg.classLevel,
          examinationTitle: reg.examination.title,
          status: reg.status,
          paymentStatus: reg.paymentStatus,
          academicSession: reg.academicSession,
        },
      });
    }

    return NextResponse.json({ found: false, message: 'No matching certificate, admit card, or registration found for this code.' }, { status: 404 });
  } catch {
    return NextResponse.json({ error: 'Verification service failed.' }, { status: 500 });
  }
}
