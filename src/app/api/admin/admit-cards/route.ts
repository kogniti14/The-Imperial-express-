import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { generateRollNumber, randomToken } from '@/lib/utils';
import {
  assertDualBrandingReadyForIssuance,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';
import { dispatchAdmitCardReleaseEmails } from '@/lib/admit-card-emails';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const { action, examinationId, schoolId, admitCardIds, centreId, scope } = body;

    // 1. GENERATE / PREPARE ADMIT CARDS (ALWAYS HIDDEN — NO EMAILS SENT!)
    if (action === 'generate_bulk') {
      if (!examinationId) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });
      const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
      if (!exam) return NextResponse.json({ error: 'Examination not found.' }, { status: 404 });

      const regs = await prisma.registration.findMany({
        where: {
          examinationId,
          status: 'APPROVED',
          paymentStatus: 'PAID',
          ...(schoolId ? { OR: [{ schoolId }, { student: { schoolId } }] } : {}),
        },
        include: {
          student: {
            include: {
              school: { select: { id: true, schoolCode: true, schoolName: true } },
            },
          },
          admitCard: true,
        },
      });

      const centres = await prisma.examCentre.findMany({ where: { isActive: true } });
      let created = 0;
      let seq = (await prisma.admitCard.count({ where: { examinationId } })) + 1;

      for (const r of regs) {
        if (r.admitCard) continue;
        const effSchoolId = r.student.schoolId || r.schoolId;
        const assignedCentreId = centreId || centres[seq % Math.max(centres.length, 1)]?.id || null;
        let rollNumber = generateRollNumber(exam.code, r.classLevel, seq);
        for (let i = 0; i < 10; i++) {
          const exists = await prisma.admitCard.findUnique({ where: { rollNumber } });
          if (!exists) break;
          rollNumber = generateRollNumber(exam.code, r.classLevel, seq + i + 1);
        }

        // CRITICAL: Always create with published: false & AWAITING_RELEASE!
        await prisma.admitCard.create({
          data: {
            rollNumber,
            registrationId: r.id,
            studentId: r.studentId,
            examinationId,
            centreId: assignedCentreId,
            seatNumber: `H-${String(seq).padStart(3, '0')}`,
            qrCodeToken: `IEQ-${exam.code}-${randomToken(8)}`,
            published: false,
            releaseStatus: 'AWAITING_RELEASE',
            studentEmailStatus: 'NOT_SENT',
            schoolEmailStatus: 'NOT_SENT',
            schoolId: effSchoolId,
            issuedSchoolName: r.student.school?.schoolName || r.student.schoolName,
            issuedSchoolCode: r.student.school?.schoolCode || null,
          },
        });
        seq += 1;
        created += 1;
      }

      await writeAuditLog({
        userId: session.userId,
        action: 'ADMIT_CARDS_GENERATED_HIDDEN',
        entity: 'AdmitCard',
        entityId: examinationId,
        details: { created, schoolId: schoolId || 'ALL', published: false, emailsSent: 0 },
      });

      return NextResponse.json({
        success: true,
        created,
        totalEligible: regs.length,
        message: `Prepared ${created} Admit Card(s) in "Awaiting Super Admin Release" status. No emails were sent and cards remain hidden from students and schools.`,
      });
    }

    // 2. OFFICIAL RELEASE — STRICTLY SUPER_ADMIN ONLY!
    if (action === 'release') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin is authorized to release Admit Cards.' },
          { status: 403 }
        );
      }

      let whereClause: Record<string, any> = {};
      if (scope === 'individual' && Array.isArray(admitCardIds) && admitCardIds.length > 0) {
        whereClause = { id: { in: admitCardIds } };
      } else if (scope === 'school' && schoolId) {
        whereClause = {
          ...(examinationId ? { examinationId } : {}),
          OR: [{ schoolId }, { student: { schoolId } }],
        };
      } else if (scope === 'all' && examinationId) {
        whereClause = { examinationId };
      } else {
        return NextResponse.json({ error: 'Select valid release scope (individual, school, or examination).' }, { status: 400 });
      }

      const targets = await prisma.admitCard.findMany({
        where: whereClause,
        include: {
          student: {
            select: {
              schoolId: true,
              schoolName: true,
              school: { select: { schoolCode: true, schoolName: true } },
            },
          },
        },
      });

      if (targets.length === 0) {
        return NextResponse.json({ error: 'No generated Admit Cards found for this selection. Generate them first.' }, { status: 404 });
      }

      const now = new Date();
      const releasedIds: string[] = [];
      const blockedSchools = new Set<string>();

      for (const ac of targets) {
        const effSchoolId = ac.student.schoolId || ac.schoolId;
        let brandingData: Record<string, any> = {};

        // Freeze verified dual-branding snapshot before release when linked to a school
        if (effSchoolId && !ac.schoolLogoData) {
          const check = await assertDualBrandingReadyForIssuance(effSchoolId);
          if (!check.ok) {
            blockedSchools.add(check.branding.schoolName || effSchoolId);
            continue;
          }
          brandingData = {
            schoolId: effSchoolId,
            schoolLogoData: check.branding.logoData,
            schoolLogoVersion: check.branding.logoVersion,
            schoolLogoSha256: check.branding.logoSha256,
            issuedSchoolName: check.branding.schoolName || ac.student.schoolName,
            issuedSchoolCode: check.branding.schoolCode,
          };
        }

        const wasAlreadyReleased = ac.published && ac.releaseStatus === 'RELEASED';
        await prisma.admitCard.update({
          where: { id: ac.id },
          data: {
            published: true,
            releaseStatus: 'RELEASED',
            releasedAt: ac.releasedAt || now,
            releasedById: session.userId,
            releasedByName: session.name,
            ...brandingData,
          },
        });

        // Only email newly released or unsent cards (prevent duplicate release spam!)
        if (!wasAlreadyReleased || ac.studentEmailStatus !== 'SENT') {
          releasedIds.push(ac.id);
        }
      }

      if (examinationId && scope === 'all' && releasedIds.length > 0) {
        await prisma.examination.update({
          where: { id: examinationId },
          data: { admitCardsPublished: true },
        });
      }

      // Trigger Student + School emails ONLY for released cards in this batch
      const emailSummary = await dispatchAdmitCardReleaseEmails(releasedIds);

      await writeAuditLog({
        userId: session.userId,
        action: 'ADMIT_CARDS_RELEASED',
        entity: 'AdmitCard',
        entityId: examinationId || schoolId || 'individual',
        details: {
          scope,
          releasedCount: releasedIds.length,
          blockedSchools: Array.from(blockedSchools),
          emailSummary,
        },
      });

      return NextResponse.json({
        success: true,
        releasedCount: releasedIds.length,
        blockedCount: blockedSchools.size,
        emailSummary,
        ...(blockedSchools.size > 0
          ? { warning: `${SCHOOL_LOGO_PENDING_MESSAGE} for: ${Array.from(blockedSchools).join(', ')}` }
          : {}),
        message: `Released ${releasedIds.length} Admit Card(s). Student emails sent: ${emailSummary.studentsSent}, School notices sent: ${emailSummary.schoolsSent}.`,
      });
    }

    // 3. RETRY FAILED / UNSENT EMAILS ONLY (SUPER_ADMIN ONLY — DUPLICATE-SAFE!)
    if (action === 'retry_emails') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'Only Super Admin may retry release notifications.' }, { status: 403 });
      }
      const ids: string[] = Array.isArray(admitCardIds) && admitCardIds.length > 0
        ? admitCardIds
        : (
            await prisma.admitCard.findMany({
              where: {
                published: true,
                ...(examinationId ? { examinationId } : {}),
                OR: [
                  { studentEmailStatus: { in: ['FAILED', 'LOGGED_NOT_CONFIGURED', 'NOT_SENT'] } },
                  { schoolEmailStatus: { in: ['FAILED', 'LOGGED_NOT_CONFIGURED', 'NOT_SENT'] } },
                ],
              },
              select: { id: true },
            })
          ).map((x) => x.id);

      const emailSummary = await dispatchAdmitCardReleaseEmails(ids);
      await writeAuditLog({
        userId: session.userId,
        action: 'ADMIT_CARD_EMAIL_RETRY',
        entity: 'AdmitCard',
        details: { checkedCount: ids.length, emailSummary },
      });
      return NextResponse.json({ success: true, emailSummary });
    }

    // 4. REISSUE (SUPER_ADMIN ONLY)
    if (action === 'reissue' && body.admitCardId) {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'Only Super Admin may reissue Admit Cards.' }, { status: 403 });
      }
      const updated = await prisma.admitCard.update({
        where: { id: body.admitCardId },
        data: {
          releaseStatus: 'REISSUED',
          releasedAt: new Date(),
          releasedById: session.userId,
          releasedByName: session.name,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'ADMIT_CARD_REISSUED',
        entity: 'AdmitCard',
        entityId: updated.id,
        details: { rollNumber: updated.rollNumber },
      });
      return NextResponse.json({ success: true, admitCard: updated });
    }

    return NextResponse.json({ error: 'Unknown admit card action.' }, { status: 400 });
  } catch (err) {
    console.error('Admit card API error:', err);
    return NextResponse.json({ error: 'Admit card operation failed.' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const examinationId = url.searchParams.get('examinationId') || undefined;
  const schoolId = url.searchParams.get('schoolId') || undefined;

  const [admitCards, registrations, schools, exams] = await Promise.all([
    prisma.admitCard.findMany({
      where: {
        ...(examinationId ? { examinationId } : {}),
        ...(schoolId ? { OR: [{ schoolId }, { student: { schoolId } }] } : {}),
      },
      include: {
        student: { select: { fullName: true, studentUid: true, schoolName: true, schoolId: true } },
        examination: { select: { shortTitle: true, title: true } },
        centre: { select: { name: true, city: true } },
        registration: { select: { regNumber: true, classLevel: true } },
      },
      orderBy: { generatedAt: 'desc' },
      take: 500,
    }),
    prisma.registration.findMany({
      where: {
        status: 'APPROVED',
        paymentStatus: 'PAID',
        admitCard: null,
        ...(examinationId ? { examinationId } : {}),
        ...(schoolId ? { OR: [{ schoolId }, { student: { schoolId } }] } : {}),
      },
      include: {
        student: { select: { fullName: true, studentUid: true, schoolName: true } },
        examination: { select: { shortTitle: true } },
      },
      take: 300,
    }),
    prisma.school.findMany({ select: { id: true, schoolCode: true, schoolName: true }, orderBy: { schoolName: 'asc' } }),
    prisma.examination.findMany({ select: { id: true, shortTitle: true, title: true }, orderBy: { examDate: 'asc' } }),
  ]);

  return NextResponse.json({
    role: session.role,
    admitCards,
    notGenerated: registrations,
    schools,
    exams,
    counts: {
      notGenerated: registrations.length,
      awaitingRelease: admitCards.filter((c) => !c.published).length,
      released: admitCards.filter((c) => c.published).length,
      emailFailed: admitCards.filter(
        (c) => c.published && (c.studentEmailStatus === 'FAILED' || c.schoolEmailStatus === 'FAILED')
      ).length,
    },
  });
}
