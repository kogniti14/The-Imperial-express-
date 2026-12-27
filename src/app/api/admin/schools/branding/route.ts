import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { detectCrossSchoolMismatches } from '@/lib/school-branding';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/schools/branding
 * Returns all schools with their logo verification status, student counts,
 * version history metadata, and automated cross-school mismatch diagnostics.
 */
export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const schoolId = searchParams.get('schoolId') || '';

    // Single-school logo history detail
    if (schoolId) {
      const school = await prisma.school.findUnique({
        where: { id: schoolId },
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          udiseCode: true,
          status: true,
          logoMimeType: true,
          logoSizeBytes: true,
          logoStatus: true,
          logoRemarks: true,
          logoVersion: true,
          logoUploadedAt: true,
          logoApprovedAt: true,
          logoApprovedByName: true,
          logoData: true,
          _count: { select: { students: true, certificates: true } },
        },
      });
      if (!school) return NextResponse.json({ error: 'School not found.' }, { status: 404 });
      const history = await prisma.schoolLogoHistory.findMany({
        where: { schoolId },
        select: {
          id: true,
          version: true,
          mimeType: true,
          sizeBytes: true,
          sha256: true,
          status: true,
          reason: true,
          actorName: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      });
      const { logoData, ...safeSchool } = school;
      return NextResponse.json({
        school: { ...safeSchool, hasLogo: Boolean(logoData) },
        history,
      });
    }

    const [schools, mismatches] = await Promise.all([
      prisma.school.findMany({
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          udiseCode: true,
          status: true,
          logoData: true,
          logoStatus: true,
          logoVersion: true,
          logoUploadedAt: true,
          logoApprovedAt: true,
          logoApprovedByName: true,
          logoRemarks: true,
          _count: { select: { students: true, certificates: true, logoHistory: true } },
        },
        orderBy: { schoolName: 'asc' },
      }),
      detectCrossSchoolMismatches(),
    ]);

    const items = schools.map(({ logoData, ...rest }) => ({
      ...rest,
      hasLogo: Boolean(logoData),
    }));

    return NextResponse.json({
      schools: items,
      summary: {
        totalSchools: items.length,
        approvedLogos: items.filter((s) => s.logoStatus === 'APPROVED' && s.hasLogo).length,
        pendingLogos: items.filter((s) => s.logoStatus !== 'APPROVED' || !s.hasLogo).length,
        mismatchesFound: mismatches.length,
      },
      mismatches,
    });
  } catch (err) {
    console.error('Admin branding GET error:', err);
    return NextResponse.json({ error: 'Unable to load school branding overview.' }, { status: 500 });
  }
}
