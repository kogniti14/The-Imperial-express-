import crypto from 'crypto';
import type { Prisma } from '@prisma/client';
import prisma from './prisma';

/**
 * CENTRAL AUTOMATIC STUDENT ID GENERATION ENGINE
 *
 * Single source of truth for ALL student registration workflows:
 *  - Individual Student Registration (/api/register/student)
 *  - First-Time Student Profile Completion (/api/profile/complete)
 *  - School Single Student Registration (/api/school/students)
 *  - School Bulk Student Registration (/api/school/bulk-register)
 *
 * Guarantees:
 *  - Official format: IE-STU-{YY}-{6_UPPER_HEX} (e.g. IE-STU-26-687432)
 *  - Global uniqueness verified against SQLite/DB + `@unique` constraint
 *  - NEVER accepts or trusts a manually entered Student ID from any frontend/Excel
 *  - Collision-safe under concurrent single & bulk imports
 */
export function formatCandidateStudentUid(hexLength = 6): string {
  const yr = new Date().getFullYear().toString().slice(-2);
  const bytes = Math.ceil(hexLength / 2);
  const suffix = crypto.randomBytes(bytes).toString('hex').slice(0, hexLength).toUpperCase();
  return `IE-STU-${yr}-${suffix}`;
}

export async function generateUniqueStudentUid(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = formatCandidateStudentUid(attempt < 12 ? 6 : 8);
    const existing = await prisma.studentProfile.findUnique({
      where: { studentUid: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  // Ultra-rare fallback with timestamp entropy
  const yr = new Date().getFullYear().toString().slice(-2);
  return `IE-STU-${yr}-${Date.now().toString(36).toUpperCase().slice(-4)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

/**
 * Normalizes a student name for duplicate detection (case-insensitive, collapsed spaces).
 */
export function normalizeStudentName(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function normalizeIndianMobile(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(-10);
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidIndianMobile10(raw?: string | null): boolean {
  return /^[6-9]\d{9}$/.test(normalizeIndianMobile(raw));
}

export function parseStrictDob(raw?: string | null): Date | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  // Support YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY
  let iso = s;
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
  if (dmy) {
    iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const dt = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(dt.getTime())) return null;
  const yr = dt.getUTCFullYear();
  if (yr < 1995 || yr > new Date().getUTCFullYear() - 2) return null;
  return dt;
}

export function normalizeGender(raw?: string | null): string | null {
  const g = String(raw || '').trim().toLowerCase();
  if (!g) return null;
  if (g === 'm' || g === 'male' || g === 'boy') return 'Male';
  if (g === 'f' || g === 'female' || g === 'girl') return 'Female';
  if (g === 'o' || g === 'other') return 'Other';
  if (g.includes('prefer')) return 'Prefer not to say';
  return null;
}

export function normalizeClassLevel(raw?: string | null): string | null {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isInteger(n) || n < 3 || n > 12) return null;
  return String(n);
}

/**
 * Generates an internal non-routable placeholder email when a school registers
 * a student who does not yet have an email address, keeping Student ID creation
 * separate from Student Portal login activation.
 */
export function buildPlaceholderStudentEmail(studentUid: string): string {
  return `${studentUid.toLowerCase()}@student.theimperialexpress.com`;
}

/**
 * Checks whether a student already exists (prevents duplicates across Single & Bulk imports).
 * Matches strictly by:
 *   1) Registered email (if non-placeholder)
 *   2) Same school + normalized full name + parent mobile
 */
export async function findDuplicateStudent(params: {
  schoolId: string;
  fullName: string;
  parentMobile: string;
  email?: string | null;
}) {
  const normEmail = String(params.email || '').trim().toLowerCase();
  if (normEmail && normEmail.includes('@') && !normEmail.endsWith('@student.theimperialexpress.com')) {
    const byEmail = await prisma.user.findUnique({
      where: { email: normEmail },
      include: { studentProfile: true },
    });
    if (byEmail?.studentProfile) {
      return { reason: `Email already linked to Student ID ${byEmail.studentProfile.studentUid}`, student: byEmail.studentProfile };
    }
  }

  const normMobile = normalizeIndianMobile(params.parentMobile);
  const normName = normalizeStudentName(params.fullName);
  if (!normMobile || !normName) return null;

  const candidates = await prisma.studentProfile.findMany({
    where: {
      schoolId: params.schoolId,
      parentMobile: normMobile,
    },
    select: {
      id: true,
      studentUid: true,
      fullName: true,
      currentClass: true,
      section: true,
      parentMobile: true,
      schoolId: true,
    },
  });

  const matched = candidates.find((c) => normalizeStudentName(c.fullName) === normName);
  if (matched) {
    return {
      reason: `Duplicate student already registered under this school (${matched.studentUid}, Class ${matched.currentClass}-${matched.section || 'A'})`,
      student: matched,
    };
  }
  return null;
}

/**
 * Creates a StudentProfile with retry on the rare chance of a concurrent `@unique`
 * studentUid collision, guaranteeing ONE student = ONE unique system-generated ID.
 */
export async function createStudentProfileWithAutoId(
  dataWithoutUid: Omit<Prisma.StudentProfileUncheckedCreateInput, 'studentUid'>
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const studentUid = await generateUniqueStudentUid();
    try {
      return await prisma.studentProfile.create({
        data: {
          ...dataWithoutUid,
          studentUid,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && String(err?.meta?.target || '').includes('studentUid')) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Unable to generate a unique Student ID. Please retry.');
}
