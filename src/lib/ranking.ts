import prisma from './prisma';

export interface TieBreakerConfig {
  criteria: Array<'marks' | 'percentage' | 'dob_younger' | 'rollNumber'>;
}

export async function recalculateRanksForExamination(examinationId: string) {
  const results = await prisma.result.findMany({
    where: { examinationId },
    include: {
      student: {
        select: {
          dateOfBirth: true,
          state: true,
          district: true,
          schoolId: true,
        },
      },
    },
  });

  if (results.length === 0) return { updated: 0 };

  const tieSetting = await prisma.systemSetting.findUnique({
    where: { key: 'ranking_tie_breaker' },
  });
  const useYoungerDob = tieSetting?.value !== 'standard';

  const compare = (a: (typeof results)[number], b: (typeof results)[number]) => {
    if (b.marksObtained !== a.marksObtained) return b.marksObtained - a.marksObtained;
    if (b.percentage !== a.percentage) return b.percentage - a.percentage;
    if (useYoungerDob && a.student.dateOfBirth && b.student.dateOfBirth) {
      // Younger student gets priority in Olympiad tie-break if configured
      return b.student.dateOfBirth.getTime() - a.student.dateOfBirth.getTime();
    }
    return a.rollNumber.localeCompare(b.rollNumber);
  };

  // Standard competition ranking (1, 1, 3) when exact marks tie
  const assignRanks = (items: typeof results, field: 'nationalRank' | 'stateRank' | 'districtRank' | 'classRank' | 'schoolRank', map: Map<string, Partial<Record<typeof field, number>>>) => {
    const sorted = [...items].sort(compare);
    let currentRank = 0;
    let prevMarks: number | null = null;
    sorted.forEach((item, idx) => {
      if (prevMarks === null || item.marksObtained < prevMarks) {
        currentRank = idx + 1;
        prevMarks = item.marksObtained;
      }
      const existing = map.get(item.id) || {};
      existing[field] = currentRank;
      map.set(item.id, existing);
    });
  };

  const rankMap = new Map<string, {
    nationalRank?: number;
    stateRank?: number;
    districtRank?: number;
    classRank?: number;
    schoolRank?: number;
  }>();

  // Group by classLevel for national/state/district/school comparisons
  const byClass = new Map<string, typeof results>();
  for (const r of results) {
    const list = byClass.get(r.classLevel) || [];
    list.push(r);
    byClass.set(r.classLevel, list);
  }

  for (const [, classItems] of byClass) {
    assignRanks(classItems, 'nationalRank', rankMap);
    assignRanks(classItems, 'classRank', rankMap);

    const byState = new Map<string, typeof results>();
    const byDistrict = new Map<string, typeof results>();
    const bySchool = new Map<string, typeof results>();

    for (const r of classItems) {
      const stateKey = r.student.state || 'Unknown';
      byState.set(stateKey, [...(byState.get(stateKey) || []), r]);

      const distKey = `${stateKey}::${r.student.district || 'General'}`;
      byDistrict.set(distKey, [...(byDistrict.get(distKey) || []), r]);

      const schoolKey = r.schoolId || 'INDIVIDUAL';
      bySchool.set(schoolKey, [...(bySchool.get(schoolKey) || []), r]);
    }

    for (const [, grp] of byState) assignRanks(grp, 'stateRank', rankMap);
    for (const [, grp] of byDistrict) assignRanks(grp, 'districtRank', rankMap);
    for (const [, grp] of bySchool) assignRanks(grp, 'schoolRank', rankMap);
  }

  await prisma.$transaction(
    results.map((r) => {
      const ranks = rankMap.get(r.id) || {};
      let achievementCategory = 'Participant';
      let status = r.percentage >= 40 ? 'PASS' : 'FAIL';

      if (ranks.nationalRank && ranks.nationalRank <= 3 && r.percentage >= 60) {
        achievementCategory = 'National Medalist';
        status = 'DISTINCTION';
      } else if (r.percentage >= 90) {
        achievementCategory = 'Certificate of Excellence';
        status = 'DISTINCTION';
      } else if (r.percentage >= 75) {
        achievementCategory = 'Certificate of Merit';
        status = 'MERIT';
      } else if (r.percentage >= 60) {
        achievementCategory = 'Certificate of Achievement';
        status = 'PASS';
      }

      return prisma.result.update({
        where: { id: r.id },
        data: {
          nationalRank: ranks.nationalRank ?? null,
          classRank: ranks.classRank ?? null,
          stateRank: ranks.stateRank ?? null,
          districtRank: ranks.districtRank ?? null,
          schoolRank: ranks.schoolRank ?? null,
          achievementCategory,
          status: r.status === 'ABSENT' ? 'ABSENT' : status,
        },
      });
    })
  );

  return { updated: results.length };
}

export async function syncToppersAwardsForExamination(examinationId: string, autoApprove = false) {
  const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
  if (!exam) return { created: 0 };

  const toppers = await prisma.result.findMany({
    where: {
      examinationId,
      nationalRank: { lte: 3 },
      percentage: { gte: 40 },
    },
    include: {
      student: { select: { id: true, fullName: true, schoolName: true, schoolId: true } },
    },
    orderBy: [{ classLevel: 'asc' }, { nationalRank: 'asc' }],
  });

  let created = 0;
  for (const r of toppers) {
    const rankLabel = `National Rank ${r.nationalRank} (Class ${r.classLevel})`;
    const exists = await prisma.award.findFirst({
      where: {
        examinationId,
        studentId: r.student.id,
        rank: rankLabel,
      },
    });
    if (exists) continue;

    const medal = r.nationalRank === 1 ? 'GOLD' : r.nationalRank === 2 ? 'SILVER' : 'BRONZE';
    await prisma.award.create({
      data: {
        title: r.nationalRank === 1 ? 'National Gold Scholar' : r.nationalRank === 2 ? 'National Silver Scholar' : 'National Bronze Scholar',
        studentName: r.student.fullName,
        studentId: r.student.id,
        schoolName: r.student.schoolName,
        schoolId: r.student.schoolId,
        classLevel: r.classLevel,
        examinationId,
        examinationName: `${exam.shortTitle} ${exam.academicSession}`,
        category: r.nationalRank === 1 ? 'NATIONAL_TOPPER' : 'MEDAL_WINNER',
        rank: rankLabel,
        medal,
        academicSession: exam.academicSession,
        achievementText: `Secured ${r.marksObtained}/${r.totalMarks} (${r.percentage}%) in ${exam.title}.`,
        approved: autoApprove,
        featured: r.nationalRank === 1 && autoApprove,
      },
    });
    created += 1;
  }
  return { created, totalToppers: toppers.length };
}
