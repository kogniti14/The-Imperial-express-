import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, writeAuditLog } from '@/lib/auth';
import { getApprovedSchoolLogoUrl } from '@/lib/school-branding';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type VerificationOutcome = 'VERIFIED' | 'PENDING' | 'UNPUBLISHED' | 'REVOKED' | 'INVALID';

// Simple per-IP in-memory rate limit (60 scans / minute)
const gRate = globalThis as unknown as { __ieVerifyRate?: Map<string, { count: number; resetAt: number }> };
function checkRateLimit(ip: string): boolean {
  if (!gRate.__ieVerifyRate) gRate.__ieVerifyRate = new Map();
  const map = gRate.__ieVerifyRate;
  const now = Date.now();
  const entry = map.get(ip);
  if (!entry || entry.resetAt <= now) {
    map.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 60) return false;
  entry.count += 1;
  return true;
}

export async function GET(req: NextRequest, context: { params: Promise<{ code: string }> }) {
  const ip = getClientIp(req);
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { found: false, verificationStatus: 'INVALID', error: 'Too many verification requests. Please wait a minute.' },
      { status: 429 }
    );
  }

  try {
    const { code: rawCode } = await context.params;
    const code = decodeURIComponent(rawCode).trim();
    const docTypeHint = (req.nextUrl.searchParams.get('type') || '').toLowerCase();

    if (!code || code.length > 120) {
      return NextResponse.json(
        { found: false, verificationStatus: 'INVALID' as VerificationOutcome, message: 'Invalid verification reference format.' },
        { status: 400 }
      );
    }

    const logScan = (entity: string, entityId: string | null, outcome: VerificationOutcome) => {
      writeAuditLog({
        action: 'QR_VERIFY',
        entity,
        entityId,
        details: { code: code.slice(0, 48), outcome, typeHint: docTypeHint || null },
        status: outcome === 'VERIFIED' ? 'SUCCESS' : outcome === 'INVALID' ? 'FAILED' : 'INFO',
        ipAddress: ip,
      }).catch(() => {});
    };

    // 1. CERTIFICATE
    if (!docTypeHint || docTypeHint === 'certificate') {
      const cert = await prisma.certificate.findFirst({
        where: { OR: [{ verificationCode: code }, { certificateNumber: code }] },
        include: {
          school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
        },
      });
      if (cert) {
        const sch = cert.school;
        const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
        const outcome: VerificationOutcome = cert.revoked ? 'REVOKED' : 'VERIFIED';
        logScan('Certificate', cert.id, outcome);
        return NextResponse.json({
          found: true,
          type: 'CERTIFICATE',
          verificationStatus: outcome,
          valid: outcome === 'VERIFIED',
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
            documentType: cert.category,
            recipientName: cert.recipientName,
            schoolName: cert.schoolName,
            classLevel: cert.classLevel,
            examinationTitle: cert.examinationTitle,
            academicSession: cert.academicSession,
            issueDate: cert.issueDate,
            issuingOrganisation: 'THE IMPERIAL EXPRESS',
            revokedReason: cert.revoked ? (cert.revokedReason || 'Officially revoked by administrator') : null,
            downloadUrl: cert.revoked ? null : `/api/certificates/${cert.id}/pdf`,
          },
        });
      }
    }

    // 2. REPORT CARD / RESULT (check BEFORE admitCard when hint is report-card!)
    if (!docTypeHint || docTypeHint === 'report-card' || docTypeHint === 'result') {
      const result = await prisma.result.findFirst({
        where: { rollNumber: code },
        include: {
          student: {
            select: {
              fullName: true,
              studentUid: true,
              schoolId: true,
              schoolName: true,
              school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
            },
          },
          examination: { select: { title: true, code: true, academicSession: true } },
        },
        orderBy: { updatedAt: 'desc' },
      });
      if (result && (docTypeHint === 'report-card' || docTypeHint === 'result' || result.published)) {
        const sch = result.student.school;
        const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
        const outcome: VerificationOutcome = result.published ? 'VERIFIED' : 'UNPUBLISHED';
        logScan('Result', result.id, outcome);
        return NextResponse.json({
          found: true,
          type: 'REPORT_CARD',
          verificationStatus: outcome,
          valid: outcome === 'VERIFIED',
          branding: {
            schoolId: sch?.id || result.student.schoolId || null,
            schoolCode: sch?.schoolCode || null,
            schoolName: sch?.schoolName || result.student.schoolName,
            logoStatus: result.schoolLogoData ? 'APPROVED' : sch?.logoStatus || 'MISSING',
            logoUrl,
            isSnapshot: Boolean(result.schoolLogoData),
          },
          record: {
            reportCardReference: result.rollNumber,
            studentUid: result.student.studentUid,
            studentName: result.student.fullName,
            schoolName: result.student.schoolName,
            classLevel: result.classLevel,
            examinationTitle: result.examination.title,
            academicSession: result.examination.academicSession,
            publicationStatus: result.published ? 'PUBLISHED' : 'UNPUBLISHED (DRAFT)',
            issuedDate: result.publishedAt || result.updatedAt,
            issuingOrganisation: 'THE IMPERIAL EXPRESS',
          },
        });
      }
    }

    // 3. ADMIT CARD
    if (!docTypeHint || docTypeHint === 'admit-card') {
      const admit = await prisma.admitCard.findFirst({
        where: { OR: [{ qrCodeToken: code }, { rollNumber: code }] },
        include: {
          student: {
            select: {
              fullName: true,
              studentUid: true,
              schoolId: true,
              schoolName: true,
              school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
            },
          },
          examination: { select: { title: true, code: true, examDate: true, examTimeSlot: true, academicSession: true } },
          centre: { select: { name: true, city: true } },
          registration: { select: { classLevel: true, regNumber: true, academicSession: true } },
        },
      });
      if (admit) {
        const sch = admit.student.school;
        const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
        const outcome: VerificationOutcome = admit.published ? 'VERIFIED' : 'UNPUBLISHED';
        logScan('AdmitCard', admit.id, outcome);
        return NextResponse.json({
          found: true,
          type: 'ADMIT_CARD',
          verificationStatus: outcome,
          valid: outcome === 'VERIFIED',
          branding: {
            schoolId: sch?.id || admit.student.schoolId || null,
            schoolCode: sch?.schoolCode || null,
            schoolName: sch?.schoolName || admit.student.schoolName,
            logoStatus: admit.schoolLogoData ? 'APPROVED' : sch?.logoStatus || 'MISSING',
            logoUrl,
            isSnapshot: Boolean(admit.schoolLogoData),
          },
          record: {
            admitCardNumber: admit.rollNumber,
            registrationReference: admit.registration.regNumber,
            studentUid: admit.student.studentUid,
            candidateName: admit.student.fullName,
            schoolName: admit.student.schoolName,
            classLevel: admit.registration.classLevel,
            examinationTitle: admit.examination.title,
            examDate: admit.examination.examDate,
            examTimeSlot: admit.examination.examTimeSlot,
            academicSession: admit.registration.academicSession || admit.examination.academicSession,
            centreName: admit.centre?.name || 'Online / School Centre',
            releaseStatus: admit.published ? 'RELEASED' : 'NOT RELEASED YET',
            issuingOrganisation: 'THE IMPERIAL EXPRESS',
          },
        });
      }
    }

    // 4. REGISTRATION
    if (!docTypeHint || docTypeHint === 'registration') {
      const reg = await prisma.registration.findUnique({
        where: { regNumber: code },
        include: {
          student: {
            select: {
              fullName: true,
              studentUid: true,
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
        const outcome: VerificationOutcome =
          reg.status === 'CANCELLED' || reg.status === 'REJECTED'
            ? 'REVOKED'
            : reg.paymentStatus === 'PAID' && reg.status === 'APPROVED'
            ? 'VERIFIED'
            : 'PENDING';
        logScan('Registration', reg.id, outcome);
        return NextResponse.json({
          found: true,
          type: 'REGISTRATION',
          verificationStatus: outcome,
          valid: outcome === 'VERIFIED',
          branding: {
            schoolId: sch?.id || reg.student.schoolId || null,
            schoolCode: sch?.schoolCode || null,
            schoolName: sch?.schoolName || reg.student.schoolName,
            logoStatus: sch?.logoStatus || 'MISSING',
            logoUrl,
          },
          record: {
            regNumber: reg.regNumber,
            studentUid: reg.student.studentUid,
            studentName: reg.student.fullName,
            schoolName: reg.student.schoolName,
            classLevel: reg.classLevel,
            examinationTitle: reg.examination.title,
            registrationStatus: reg.status,
            paymentStatus: reg.paymentStatus,
            academicSession: reg.academicSession,
            issuingOrganisation: 'THE IMPERIAL EXPRESS',
          },
        });
      }
    }

    // 5. STUDENT IDENTITY CARD (strictly excludes phone/email/address/DOB for privacy!)
    if (!docTypeHint || docTypeHint === 'student') {
      const student = await prisma.studentProfile.findUnique({
        where: { studentUid: code },
        include: {
          user: { select: { isActive: true, profileStatus: true, dashboardAccessStatus: true } },
          school: { select: { id: true, schoolCode: true, schoolName: true, logoStatus: true, logoVersion: true, logoData: true } },
        },
      });
      if (student) {
        const sch = student.school;
        const logoUrl = sch ? getApprovedSchoolLogoUrl(sch.id, sch.logoVersion, sch.logoStatus, Boolean(sch.logoData)) : null;
        const isRevoked =
          student.user.isActive === false ||
          ['SUSPENDED', 'DISABLED'].includes(student.user.dashboardAccessStatus || '');
        const isPending = student.user.profileStatus !== 'COMPLETED';
        const outcome: VerificationOutcome = isRevoked ? 'REVOKED' : isPending ? 'PENDING' : 'VERIFIED';
        logScan('StudentProfile', student.id, outcome);
        return NextResponse.json({
          found: true,
          type: 'STUDENT_ID_CARD',
          verificationStatus: outcome,
          valid: outcome === 'VERIFIED',
          branding: {
            schoolId: sch?.id || student.schoolId || null,
            schoolCode: sch?.schoolCode || null,
            schoolName: sch?.schoolName || student.schoolName,
            logoStatus: sch?.logoStatus || 'MISSING',
            logoUrl,
          },
          record: {
            studentName: student.fullName,
            studentUid: student.studentUid,
            classAndSection: `Class ${student.currentClass} – Section ${student.section || 'A'}`,
            schoolName: sch?.schoolName || student.schoolName,
            academicSession: student.academicSession,
            documentType: 'Student Identity Card',
            issueDate: student.createdAt,
            verificationReference: student.studentUid,
            issuingOrganisation: 'THE IMPERIAL EXPRESS',
          },
        });
      }
    }

    // 6. SCHOOL RECORD / CERTIFICATE
    if (!docTypeHint || docTypeHint === 'school') {
      const school = await prisma.school.findUnique({
        where: { schoolCode: code.toUpperCase() },
        select: {
          id: true, schoolCode: true, schoolName: true, udiseCode: true, schoolBoard: true,
          city: true, state: true, status: true, verifiedAt: true, createdAt: true,
          logoStatus: true, logoVersion: true, logoData: true,
        },
      });
      if (school) {
        const logoUrl = getApprovedSchoolLogoUrl(school.id, school.logoVersion, school.logoStatus, Boolean(school.logoData));
        const outcome: VerificationOutcome =
          school.status === 'APPROVED'
            ? 'VERIFIED'
            : school.status === 'PENDING'
            ? 'PENDING'
            : 'REVOKED';
        logScan('School', school.id, outcome);
        return NextResponse.json({
          found: true,
          type: 'SCHOOL_DOCUMENT',
          verificationStatus: outcome,
          valid: outcome === 'VERIFIED',
          branding: {
            schoolId: school.id,
            schoolCode: school.schoolCode,
            schoolName: school.schoolName,
            logoStatus: school.logoStatus,
            logoUrl,
          },
          record: {
            schoolName: school.schoolName,
            schoolCode: school.schoolCode,
            udiseCode: school.udiseCode || null,
            board: school.schoolBoard,
            location: `${school.city}, ${school.state}`,
            documentType: 'Official Registered School',
            issueDate: school.verifiedAt || school.createdAt,
            issuingOrganisation: 'THE IMPERIAL EXPRESS',
          },
        });
      }
    }

    logScan('Unknown', null, 'INVALID');
    return NextResponse.json(
      {
        found: false,
        verificationStatus: 'INVALID' as VerificationOutcome,
        message: 'No matching official certificate, admit card, report card, student ID, school, or registration record was found for this QR reference.',
      },
      { status: 404 }
    );
  } catch (err) {
    console.error('[verify] Error:', err);
    return NextResponse.json({ error: 'Verification service temporarily unavailable.' }, { status: 500 });
  }
}
