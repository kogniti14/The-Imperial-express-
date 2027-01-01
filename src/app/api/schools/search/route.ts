import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * Strips internal classification suffixes from public-facing search labels
 * while leaving actual backend recordType / verificationStatus / partnerStatus untouched.
 * Never invents UDISE codes, addresses, contact details, or claims of partnership/verification.
 */
function cleanPublicSchoolName(raw: string): string {
  return String(raw || '')
    .replace(/\s*\(\s*DEMO\s*\)\s*/gi, ' ')
    .replace(/\bSAMPLE\s+/gi, '')
    .replace(/\bDEMO\s+/gi, '')
    .replace(/\bNOT\s+REGISTERED\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim() || 'School Record';
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const limit = Math.min(2000, Math.max(5, Number(searchParams.get('limit') || 50) || 50));
    const offset = Math.max(0, Number(searchParams.get('offset') || 0) || 0);

    const realWhere =
      q.length < 2
        ? { status: 'APPROVED' }
        : {
            status: 'APPROVED',
            OR: [
              { schoolCode: { contains: q } },
              { schoolName: { contains: q } },
              { udiseCode: { contains: q } },
              { city: { contains: q } },
              { district: { contains: q } },
              { state: { contains: q } },
            ],
          };

    const onboardingWhere =
      q.length < 2
        ? { archived: false }
        : {
            archived: false,
            OR: [
              { schoolId: { contains: q } },
              { schoolName: { contains: q } },
            ],
          };

    const [realSchools, onboardingRecords, realTotal, onboardingTotal] = await Promise.all([
      prisma.school.findMany({
        where: realWhere,
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          schoolBoard: true,
          schoolAddress: true,
          city: true,
          district: true,
          state: true,
          pinCode: true,
        },
        orderBy: { schoolName: 'asc' },
        take: 500,
      }),
      prisma.schoolOnboardingRecord.findMany({
        where: onboardingWhere,
        select: {
          id: true,
          schoolId: true,
          schoolName: true,
          linkedSchoolId: true,
        },
        orderBy: { sequenceNumber: 'asc' },
        take: 2000,
      }),
      prisma.school.count({ where: realWhere }),
      prisma.schoolOnboardingRecord.count({ where: onboardingWhere }),
    ]);

    const realIds = new Set(realSchools.map((s) => s.id));
    const realCodes = new Set(realSchools.map((s) => s.schoolCode.toUpperCase()));

    const formattedReal = realSchools.map((s) => ({
      id: s.id,
      schoolId: s.schoolCode,
      schoolCode: s.schoolCode,
      schoolName: s.schoolName,
      schoolBoard: s.schoolBoard || '',
      schoolAddress: s.schoolAddress || '',
      city: s.city || '',
      district: s.district || '',
      state: s.state || '',
      pinCode: s.pinCode || '',
      source: 'SCHOOL' as const,
      canLinkStudent: true,
    }));

    // Exclude any onboarding record already linked to a genuine School row to avoid duplicates
    const formattedOnboarding = onboardingRecords
      .filter((r) => (!r.linkedSchoolId || !realIds.has(r.linkedSchoolId)) && !realCodes.has(r.schoolId.toUpperCase()))
      .map((r) => ({
        id: r.schoolId,
        schoolId: r.schoolId,
        schoolCode: r.schoolId,
        schoolName: cleanPublicSchoolName(r.schoolName),
        schoolBoard: '',
        schoolAddress: '',
        city: '',
        district: '',
        state: '',
        pinCode: '',
        source: 'ONBOARDING' as const,
        canLinkStudent: false, // Never creates an invalid StudentProfile.schoolId FK!
      }));

    // Rank exact code / prefix matches first, genuine registered schools ahead of onboarding records
    const qLower = q.toLowerCase();
    const score = (item: { schoolCode: string; schoolName: string; source: string }) => {
      if (qLower && item.schoolCode.toLowerCase() === qLower) return 0;
      if (qLower && item.schoolCode.toLowerCase().startsWith(qLower)) return 1;
      if (qLower && item.schoolName.toLowerCase().startsWith(qLower)) return 2;
      return item.source === 'SCHOOL' ? 3 : 4;
    };

    const dedupedAll = [...formattedReal, ...formattedOnboarding].sort((a, b) => score(a) - score(b));
    const totalMatched = Math.max(dedupedAll.length, realTotal + onboardingTotal - (onboardingRecords.length - formattedOnboarding.length));
    const pageSlice = dedupedAll.slice(offset, offset + limit);

    return NextResponse.json({
      schools: pageSlice,
      totalMatched,
      offset,
      limit,
      hasMore: offset + pageSlice.length < dedupedAll.length,
    });
  } catch {
    return NextResponse.json({ error: 'Unable to search schools.' }, { status: 500 });
  }
}
