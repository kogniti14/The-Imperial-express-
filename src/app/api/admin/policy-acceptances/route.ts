import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { CURRENT_POLICY_VERSION } from '@/lib/policy-constants';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/policy-acceptances
 * Returns auditable policy acceptance records with filtering by registration type,
 * policy version, and search query (Student UID, School Code, email, IP).
 */
export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const typeFilter = (searchParams.get('type') || '').toUpperCase();
  const versionFilter = (searchParams.get('version') || '').trim();
  const q = (searchParams.get('q') || '').trim();

  const where: any = {};
  if (['STUDENT', 'SCHOOL', 'OTHER'].includes(typeFilter)) {
    where.registrationType = typeFilter;
  }
  if (versionFilter) {
    where.policyVersion = versionFilter;
  }
  if (q) {
    where.OR = [
      { studentUid: { contains: q } },
      { schoolCode: { contains: q } },
      { applicantEmail: { contains: q } },
      { ipAddress: { contains: q } },
    ];
  }

  const [records, total, studentsCount, schoolsCount, outdatedCount] = await Promise.all([
    prisma.policyAcceptance.findMany({
      where,
      orderBy: { acceptedAt: 'desc' },
      take: 300,
    }),
    prisma.policyAcceptance.count(),
    prisma.policyAcceptance.count({ where: { registrationType: 'STUDENT' } }),
    prisma.policyAcceptance.count({ where: { registrationType: 'SCHOOL' } }),
    prisma.policyAcceptance.count({ where: { policyVersion: { not: CURRENT_POLICY_VERSION } } }),
  ]);

  return NextResponse.json({
    currentVersion: CURRENT_POLICY_VERSION,
    summary: {
      total,
      students: studentsCount,
      schools: schoolsCount,
      outdated: outdatedCount,
    },
    records,
  });
}
