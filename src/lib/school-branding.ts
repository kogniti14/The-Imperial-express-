import crypto from 'crypto';
import prisma from './prisma';
import { decodeBinaryDataUri } from './school-validation';

/**
 * Maximum file size for an official school logo (2 MB).
 */
export const MAX_SCHOOL_LOGO_BYTES = 2 * 1024 * 1024;

export const SCHOOL_LOGO_PENDING_MESSAGE = 'School Logo Pending Verification';

export type SchoolLogoVerificationStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'MISSING';

export interface ResolvedSchoolBranding {
  schoolId: string | null;
  schoolCode: string | null;
  schoolName: string | null;
  status: SchoolLogoVerificationStatus;
  isApproved: boolean;
  logoData: string | null;
  logoMimeType: string | null;
  logoVersion: number;
  logoSha256: string | null;
  logoUrl: string | null;
  isSnapshot: boolean;
  message: string | null;
}

export function computeLogoSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Validates a school logo data URI (JPEG, PNG, or WEBP only; real magic-byte check; max 2 MB).
 */
export function validateSchoolLogoDataUri(
  raw?: string | null
): { ok: true; mime: string; buffer: Buffer; sha256: string; normalizedDataUri: string } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Please select a valid school logo image (PNG or JPG).' };
  }
  const decoded = decodeBinaryDataUri(raw, false);
  if (!decoded || (decoded.mime !== 'image/png' && decoded.mime !== 'image/jpeg')) {
    return {
      ok: false,
      error: 'Invalid school logo file. Only authentic PNG or JPG/JPEG images are supported for official PDF dual branding.',
    };
  }
  if (decoded.buffer.length > MAX_SCHOOL_LOGO_BYTES) {
    return { ok: false, error: 'School logo exceeds maximum allowed size of 2 MB.' };
  }
  const sha256 = computeLogoSha256(decoded.buffer);
  return {
    ok: true,
    mime: decoded.mime,
    buffer: decoded.buffer,
    sha256,
    normalizedDataUri: `data:${decoded.mime};base64,${decoded.buffer.toString('base64')}`,
  };
}

/**
 * Returns a clean approved-only public logo endpoint URL strictly scoped by School ID.
 * Never returns a URL keyed by school name or global logo.
 */
export function getApprovedSchoolLogoUrl(
  schoolId?: string | null,
  logoVersion?: number | null,
  logoStatus?: string | null,
  hasLogo?: boolean
): string | null {
  if (!schoolId || logoStatus !== 'APPROVED' || !hasLogo) return null;
  const v = logoVersion && logoVersion > 0 ? `?v=${logoVersion}` : '';
  return `/api/schools/${encodeURIComponent(schoolId)}/logo${v}`;
}

/**
 * Resolves a school's approved logo STRICTLY by unique School ID.
 * Never falls back to another school's logo, global logo, or name-based matching.
 */
export async function resolveSchoolBrandingForSchoolId(
  schoolId?: string | null
): Promise<ResolvedSchoolBranding> {
  if (!schoolId) {
    return {
      schoolId: null,
      schoolCode: null,
      schoolName: null,
      status: 'MISSING',
      isApproved: false,
      logoData: null,
      logoMimeType: null,
      logoVersion: 0,
      logoSha256: null,
      logoUrl: null,
      isSnapshot: false,
      message: 'No registered school linked to this record.',
    };
  }

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      schoolCode: true,
      schoolName: true,
      logoData: true,
      logoMimeType: true,
      logoStatus: true,
      logoVersion: true,
    },
  });

  if (!school) {
    return {
      schoolId,
      schoolCode: null,
      schoolName: null,
      status: 'MISSING',
      isApproved: false,
      logoData: null,
      logoMimeType: null,
      logoVersion: 0,
      logoSha256: null,
      logoUrl: null,
      isSnapshot: false,
      message: 'Linked school record not found.',
    };
  }

  const approved = school.logoStatus === 'APPROVED' && Boolean(school.logoData);
  let sha256: string | null = null;
  if (approved && school.logoData) {
    const dec = decodeBinaryDataUri(school.logoData, false);
    if (dec) {
      sha256 = computeLogoSha256(dec.buffer);
    }
  }

  const st: SchoolLogoVerificationStatus = approved
    ? 'APPROVED'
    : school.logoStatus === 'REJECTED'
      ? 'REJECTED'
      : 'PENDING';

  return {
    schoolId: school.id,
    schoolCode: school.schoolCode,
    schoolName: school.schoolName,
    status: st,
    isApproved: approved && Boolean(sha256),
    logoData: approved && sha256 ? school.logoData : null,
    logoMimeType: approved && sha256 ? school.logoMimeType || 'image/png' : null,
    logoVersion: school.logoVersion || 0,
    logoSha256: sha256,
    logoUrl: approved && sha256 ? getApprovedSchoolLogoUrl(school.id, school.logoVersion, 'APPROVED', true) : null,
    isSnapshot: false,
    message: approved && sha256 ? null : SCHOOL_LOGO_PENDING_MESSAGE,
  };
}

/**
 * STRICT Student ID -> School ID -> Approved School Logo resolution.
 * Never matches by school name.
 */
export async function resolveSchoolBrandingByStudentId(
  studentIdOrUid: string
): Promise<ResolvedSchoolBranding & { studentId: string | null; studentUid: string | null }> {
  const student = await prisma.studentProfile.findFirst({
    where: { OR: [{ id: studentIdOrUid }, { studentUid: studentIdOrUid }] },
    select: { id: true, studentUid: true, schoolId: true },
  });

  if (!student) {
    return {
      studentId: null,
      studentUid: null,
      schoolId: null,
      schoolCode: null,
      schoolName: null,
      status: 'MISSING',
      isApproved: false,
      logoData: null,
      logoMimeType: null,
      logoVersion: 0,
      logoSha256: null,
      logoUrl: null,
      isSnapshot: false,
      message: 'Student record not found.',
    };
  }

  const branding = await resolveSchoolBrandingForSchoolId(student.schoolId);
  return {
    ...branding,
    studentId: student.id,
    studentUid: student.studentUid,
  };
}

/**
 * Resolves branding for an already-issued official document (Certificate, AdmitCard, Result).
 * Historical preservation rule:
 *   If a frozen snapshot exists on the issued record, ALWAYS return the snapshot so
 *   future logo updates by the school never alter previously issued documents!
 */
export async function resolveSnapshotOrCurrentBranding(params: {
  schoolId?: string | null;
  schoolName?: string | null;
  snapshotLogoData?: string | null;
  snapshotLogoVersion?: number | null;
  snapshotLogoSha256?: string | null;
}): Promise<ResolvedSchoolBranding> {
  if (params.snapshotLogoData) {
    const dec = decodeBinaryDataUri(params.snapshotLogoData, false);
    if (dec) {
      return {
        schoolId: params.schoolId || null,
        schoolCode: null,
        schoolName: params.schoolName || null,
        status: 'APPROVED',
        isApproved: true,
        logoData: params.snapshotLogoData,
        logoMimeType: dec.mime,
        logoVersion: params.snapshotLogoVersion || 1,
        logoSha256: params.snapshotLogoSha256 || computeLogoSha256(dec.buffer),
        logoUrl: null,
        isSnapshot: true,
        message: null,
      };
    }
  }
  return resolveSchoolBrandingForSchoolId(params.schoolId);
}

/**
 * Strict issuance guard:
 * Whenever a record is linked to a school (schoolId != null), document issuance/publication
 * requiring dual branding is BLOCKED until that exact school's logo is APPROVED.
 * Returns `{ ok: true, branding }` or `{ ok: false, status: 409, error: 'School Logo Pending Verification' }`.
 */
export async function assertDualBrandingReadyForIssuance(
  schoolId?: string | null,
  options?: { allowIndependentWithoutSchool?: boolean }
): Promise<
  | { ok: true; branding: ResolvedSchoolBranding }
  | { ok: false; status: number; error: string; branding: ResolvedSchoolBranding }
> {
  if (!schoolId) {
    const missing = await resolveSchoolBrandingForSchoolId(null);
    if (options?.allowIndependentWithoutSchool) {
      return { ok: true, branding: missing };
    }
    return {
      ok: false,
      status: 409,
      error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Student is not linked to a verified registered school.`,
      branding: missing,
    };
  }

  const branding = await resolveSchoolBrandingForSchoolId(schoolId);
  if (!branding.isApproved || !branding.logoData) {
    return {
      ok: false,
      status: 409,
      error: `${SCHOOL_LOGO_PENDING_MESSAGE}: Approved logo for ${branding.schoolName || branding.schoolCode || schoolId} is required before issuing dual-branded documents.`,
      branding,
    };
  }

  return { ok: true, branding };
}

/**
 * Batch-fetches approved school logos strictly keyed by School ID (for combined mixed-school reports).
 * Zero cross-school fallback!
 */
export async function getApprovedSchoolLogoMap(
  schoolIds: Array<string | null | undefined>
): Promise<Map<string, { schoolId: string; schoolCode: string; schoolName: string; logoData: string; logoVersion: number }>> {
  const uniqueIds = Array.from(new Set(schoolIds.filter((id): id is string => Boolean(id))));
  const map = new Map<string, { schoolId: string; schoolCode: string; schoolName: string; logoData: string; logoVersion: number }>();
  if (uniqueIds.length === 0) return map;

  const schools = await prisma.school.findMany({
    where: {
      id: { in: uniqueIds },
      logoStatus: 'APPROVED',
      logoData: { not: null },
    },
    select: {
      id: true,
      schoolCode: true,
      schoolName: true,
      logoData: true,
      logoVersion: true,
    },
  });

  for (const s of schools) {
    if (s.logoData) {
      map.set(s.id, {
        schoolId: s.id,
        schoolCode: s.schoolCode,
        schoolName: s.schoolName,
        logoData: s.logoData,
        logoVersion: s.logoVersion || 1,
      });
    }
  }
  return map;
}

export interface CrossSchoolMismatchItem {
  entity: 'Registration' | 'AdmitCard' | 'Result' | 'Certificate' | 'AttendanceRecord';
  recordId: string;
  reference: string;
  studentUid: string;
  studentName: string;
  studentSchoolId: string | null;
  recordSchoolId: string | null;
  detectedAt: string;
}

/**
 * Audits all core tables for any cross-school student-to-school ID mismatch.
 */
export async function detectCrossSchoolMismatches(): Promise<CrossSchoolMismatchItem[]> {
  const mismatches: CrossSchoolMismatchItem[] = [];
  const now = new Date().toISOString();

  const [regs, admits, results, certs, atts] = await Promise.all([
    prisma.registration.findMany({
      select: {
        id: true,
        regNumber: true,
        schoolId: true,
        student: { select: { studentUid: true, fullName: true, schoolId: true } },
      },
      take: 2000,
    }),
    prisma.admitCard.findMany({
      select: {
        id: true,
        rollNumber: true,
        schoolId: true,
        student: { select: { studentUid: true, fullName: true, schoolId: true } },
      },
      take: 2000,
    }),
    prisma.result.findMany({
      select: {
        id: true,
        rollNumber: true,
        schoolId: true,
        student: { select: { studentUid: true, fullName: true, schoolId: true } },
      },
      take: 2000,
    }),
    prisma.certificate.findMany({
      where: { studentId: { not: null } },
      select: {
        id: true,
        certificateNumber: true,
        schoolId: true,
        student: { select: { studentUid: true, fullName: true, schoolId: true } },
      },
      take: 2000,
    }),
    prisma.attendanceRecord.findMany({
      select: {
        id: true,
        date: true,
        schoolId: true,
        student: { select: { studentUid: true, fullName: true, schoolId: true } },
      },
      take: 2000,
    }),
  ]);

  for (const r of regs) {
    if (r.schoolId && r.student.schoolId && r.schoolId !== r.student.schoolId) {
      mismatches.push({
        entity: 'Registration',
        recordId: r.id,
        reference: r.regNumber,
        studentUid: r.student.studentUid,
        studentName: r.student.fullName,
        studentSchoolId: r.student.schoolId,
        recordSchoolId: r.schoolId,
        detectedAt: now,
      });
    }
  }
  for (const a of admits) {
    if (a.schoolId && a.student.schoolId && a.schoolId !== a.student.schoolId) {
      mismatches.push({
        entity: 'AdmitCard',
        recordId: a.id,
        reference: a.rollNumber,
        studentUid: a.student.studentUid,
        studentName: a.student.fullName,
        studentSchoolId: a.student.schoolId,
        recordSchoolId: a.schoolId,
        detectedAt: now,
      });
    }
  }
  for (const r of results) {
    if (r.schoolId && r.student.schoolId && r.schoolId !== r.student.schoolId) {
      mismatches.push({
        entity: 'Result',
        recordId: r.id,
        reference: r.rollNumber,
        studentUid: r.student.studentUid,
        studentName: r.student.fullName,
        studentSchoolId: r.student.schoolId,
        recordSchoolId: r.schoolId,
        detectedAt: now,
      });
    }
  }
  for (const c of certs) {
    if (c.student && c.schoolId && c.student.schoolId && c.schoolId !== c.student.schoolId) {
      mismatches.push({
        entity: 'Certificate',
        recordId: c.id,
        reference: c.certificateNumber,
        studentUid: c.student.studentUid,
        studentName: c.student.fullName,
        studentSchoolId: c.student.schoolId,
        recordSchoolId: c.schoolId,
        detectedAt: now,
      });
    }
  }
  for (const t of atts) {
    if (t.schoolId && t.student.schoolId && t.schoolId !== t.student.schoolId) {
      mismatches.push({
        entity: 'AttendanceRecord',
        recordId: t.id,
        reference: t.date.toISOString().slice(0, 10),
        studentUid: t.student.studentUid,
        studentName: t.student.fullName,
        studentSchoolId: t.student.schoolId,
        recordSchoolId: t.schoolId,
        detectedAt: now,
      });
    }
  }

  return mismatches;
}
