import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getApprovedSchoolLogoUrl } from '@/lib/school-branding';

export async function GET(_req: Request, context: { params: Promise<{ code: string }> }) {
  try {
    const { code: rawCode } = await context.params;
    const code = decodeURIComponent(rawCode).trim();

    // 1. Certificate check
    const cert = await prisma.certificate.findFirst({
      where: {
        OR: [{ verificationCode: code }, { certificateNumber: code }],
      },
      include: {
        school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
      },
    });
    if (cert) {
      const sch = cert.school;
      const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
      return NextResponse.json({
        found: true,
        type: 'CERTIFICATE',
        valid: !cert.revoked,
        branding: {
          schoolId: sch?.id || cert.schoolId || null,
          schoolCode: sch?.schoolCode || null,
          schoolName: sch?.schoolName || cert.schoolName || null,
          logoStatus: cert.schoolLogoData ? 'APPROVED' : sch?.logoStatus || 'MISSING',
          logoUrl,
          isSnapshot: Boolean(cert.schoolLogoData),
        },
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
          brandingStatus: cert.brandingStatus || (cert.schoolLogoData ? 'DUAL_BRANDED' : 'LEGACY'),
          downloadUrl: cert.revoked ? null : `/api/certificates/${cert.id}/pdf`,
        },
      });
    }

    // 2. Admit Card QR token / Roll number check
    const admit = await prisma.admitCard.findFirst({
      where: { OR: [{ qrCodeToken: code }, { rollNumber: code }] },
      include: {
        student: {
          select: {
            fullName: true,
            schoolId: true,
            schoolName: true,
            school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
          },
        },
        examination: { select: { title: true, code: true, examDate: true, examTimeSlot: true } },
        centre: { select: { name: true, city: true } },
        registration: { select: { classLevel: true, regNumber: true, academicSession: true } },
      },
    });
    if (admit) {
      const sch = admit.student.school;
      const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
      return NextResponse.json({
        found: true,
        type: 'ADMIT_CARD',
        valid: admit.published,
        branding: {
          schoolId: sch?.id || admit.student.schoolId || null,
          schoolCode: sch?.schoolCode || null,
          schoolName: sch?.schoolName || admit.student.schoolName,
          logoStatus: admit.schoolLogoData ? 'APPROVED' : sch?.logoStatus || 'MISSING',
          logoUrl,
          isSnapshot: Boolean(admit.schoolLogoData),
        },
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

    // 3. Registration number / Student UID check
    const reg = await prisma.registration.findUnique({
      where: { regNumber: code },
      include: {
        student: {
          select: {
            fullName: true,
            schoolId: true,
            schoolName: true,
            school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
          },
        },
        examination: { select: { title: true, code: true, examDate: true } },
      },
    });
    if (reg) {
      const sch = reg.student.school;
      const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
      return NextResponse.json({
        found: true,
        type: 'REGISTRATION',
        valid: reg.paymentStatus === 'PAID' && reg.status === 'APPROVED',
        branding: {
          schoolId: sch?.id || reg.student.schoolId || null,
          schoolCode: sch?.schoolCode || null,
          schoolName: sch?.schoolName || reg.student.schoolName,
          logoStatus: sch?.logoStatus || 'MISSING',
          logoUrl,
        },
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

    // 4. Student UID check (for Identity Card QR)
    const student = await prisma.studentProfile.findUnique({
      where: { studentUid: code },
      include: {
        school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
      },
    });
    if (student) {
      const sch = student.school;
      const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
      return NextResponse.json({
        found: true,
        type: 'STUDENT_ID',
        valid: true,
        branding: {
          schoolId: sch?.id || student.schoolId || null,
          schoolCode: sch?.schoolCode || null,
          schoolName: sch?.schoolName || student.schoolName,
          logoStatus: sch?.logoStatus || 'MISSING',
          logoUrl,
        },
        record: {
          studentUid: student.studentUid,
          studentName: student.fullName,
          schoolName: student.schoolName,
          classLevel: student.currentClass,
          section: student.section || 'A',
          academicSession: student.academicSession,
        },
      });
    }

    return NextResponse.json({ found: false, message: 'No matching certificate, admit card, student ID, or registration found for this code.' }, { status: 404 });
  } catch {
    return NextResponse.json({ error: 'Verification service failed.' }, { status: 500 });
  }
}
