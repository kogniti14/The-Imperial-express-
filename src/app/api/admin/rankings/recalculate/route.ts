import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { recalculateRanksForExamination, syncToppersAwardsForExamination } from '@/lib/ranking';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const { examinationId, tieBreaker, syncToppers, autoApproveToppers } = await req.json();
  if (!examinationId) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });

  if (tieBreaker === 'dob_younger' || tieBreaker === 'standard') {
    await prisma.systemSetting.upsert({
      where: { key: 'ranking_tie_breaker' },
      update: { value: tieBreaker },
      create: { key: 'ranking_tie_breaker', value: tieBreaker, group: 'RANKING', description: 'Tie-breaker policy' },
    });
  }

  const res = await recalculateRanksForExamination(examinationId);
  let toppersSynced = 0;
  if (syncToppers) {
    const tRes = await syncToppersAwardsForExamination(examinationId, Boolean(autoApproveToppers && session.role === 'SUPER_ADMIN'));
    toppersSynced = tRes.created;
  }

  await writeAuditLog({
    userId: session.userId,
    action: 'RANKINGS_RECALCULATED',
    entity: 'Result',
    entityId: examinationId,
    details: { updated: res.updated, tieBreaker, toppersSynced },
  });

  return NextResponse.json({ success: true, ...res, toppersSynced });
}
