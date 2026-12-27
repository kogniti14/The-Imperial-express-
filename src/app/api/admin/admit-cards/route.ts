import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { generateRollNumber, randomToken } from '@/lib/utils';
import { sendEmailNotification } from '@/lib/notifications';
import {
  assertDualBrandingReadyForIssuance,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const { action, examinationId, publish, centreId } = body;

    if (action === 'generate_bulk') {
      if (!examinationId) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });
      const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
      if (!exam) return NextResponse.json({ error: 'Examination not found.' }, { status: 404 });

      const regs = await prisma.registration.findMany({
        where: { examinationId, status: 'APPROVED', paymentStatus: 'PAID' },
        include: {
          student: {
            include: {
              user: true,
              school: { select: { id: true, schoolCode: true, schoolName: true } },
            },
          },
          admitCard: true,
        },
      });

      const centres = await prisma.examCentre.findMany({ where: { isActive: true } });
      let created = 0;
      const blockedSchools = new Set<string>();
      let seq = (await prisma.admitCard.count({ where: { examinationId } })) + 1;

      for (const r of regs) {
        const effSchoolId = r.student.schoolId || r.schoolId;

        if (r.admitCard) {
          if (publish !== undefined) {
            if (Boolean(publish) && effSchoolId && !r.admitCard.schoolLogoData) {
              const check = await assertDualBrandingReadyForIssuance(effSchoolId);
              if (!check.ok) {
                blockedSchools.add(check.branding.schoolName || effSchoolId);
                continue;
              }
              await prisma.admitCard.update({
                where: { id: r.admitCard.id },
                data: {
                  published: true,
                  schoolId: effSchoolId,
                  schoolLogoData: check.branding.logoData,
                  schoolLogoVersion: check.branding.logoVersion,
                  schoolLogoSha256: check.branding.logoSha256,
                  issuedSchoolName: r.student.school?.schoolName || r.student.schoolName,
                  issuedSchoolCode: r.student.school?.schoolCode || null,
                },
              });
            } else {
              await prisma.admitCard.update({
                where: { id: r.admitCard.id },
                data: { published: Boolean(publish) },
              });
            }
          }
          continue;
        }

        // Strict dual-branding check before generating/publishing new admit cards
        let snap: {
          schoolId: string | null;
          schoolLogoData: string | null;
          schoolLogoVersion: number | null;
          schoolLogoSha256: string | null;
          issuedSchoolName: string | null;
          issuedSchoolCode: string | null;
        } = {
          schoolId: effSchoolId,
          schoolLogoData: null,
          schoolLogoVersion: null,
          schoolLogoSha256: null,
          issuedSchoolName: r.student.school?.schoolName || r.student.schoolName,
          issuedSchoolCode: r.student.school?.schoolCode || null,
        };

        if (effSchoolId && Boolean(publish)) {
          const check = await assertDualBrandingReadyForIssuance(effSchoolId);
          if (!check.ok) {
            blockedSchools.add(check.branding.schoolName || effSchoolId);
            continue;
          }
          snap = {
            schoolId: effSchoolId,
            schoolLogoData: check.branding.logoData,
            schoolLogoVersion: check.branding.logoVersion,
            schoolLogoSha256: check.branding.logoSha256,
            issuedSchoolName: check.branding.schoolName || r.student.schoolName,
            issuedSchoolCode: check.branding.schoolCode,
          };
        }

        const assignedCentreId = centreId || centres[seq % Math.max(centres.length, 1)]?.id || null;
        const rollNumber = generateRollNumber(exam.code, r.classLevel, seq);
        await prisma.admitCard.create({
          data: {
            rollNumber,
            registrationId: r.id,
            studentId: r.studentId,
            examinationId,
            centreId: assignedCentreId,
            seatNumber: `H-${String(seq).padStart(3, '0')}`,
            qrCodeToken: `IEQ-${exam.code}-${randomToken(8)}`,
            published: Boolean(publish),
            ...snap,
          },
        });
        seq += 1;
        created += 1;

        if (publish) {
          await sendEmailNotification({
            to: r.student.user.email,
            templateCode: 'ADMIT_READY',
            vars: { name: r.student.fullName, examTitle: exam.title, rollNumber },
          });
        }
      }

      if (publish !== undefined) {
        await prisma.examination.update({ where: { id: examinationId }, data: { admitCardsPublished: Boolean(publish) } });
      }

      await writeAuditLog({
        userId: session.userId,
        action: 'ADMIT_CARDS_GENERATED',
        entity: 'AdmitCard',
        entityId: examinationId,
        details: { created, publish, blockedSchools: Array.from(blockedSchools) },
      });

      return NextResponse.json({
        success: true,
        created,
        totalEligible: regs.length,
        blockedCount: blockedSchools.size,
        ...(blockedSchools.size > 0
          ? { warning: `${SCHOOL_LOGO_PENDING_MESSAGE} for: ${Array.from(blockedSchools).join(', ')}` }
          : {}),
      });
    }

    if (action === 'toggle_publish' && body.admitCardId) {
      const existing = await prisma.admitCard.findUnique({
        where: { id: body.admitCardId },
        include: { student: { select: { schoolId: true, schoolName: true } } },
      });
      if (!existing) return NextResponse.json({ error: 'Admit card not found.' }, { status: 404 });

      let extra: Record<string, any> = {};
      if (Boolean(publish) && (existing.student.schoolId || existing.schoolId) && !existing.schoolLogoData) {
        const effSchoolId = existing.student.schoolId || existing.schoolId;
        const check = await assertDualBrandingReadyForIssuance(effSchoolId);
        if (!check.ok) {
          return NextResponse.json(
            { error: check.error, code: 'SCHOOL_LOGO_PENDING_VERIFICATION' },
            { status: check.status }
          );
        }
        extra = {
          schoolId: effSchoolId,
          schoolLogoData: check.branding.logoData,
          schoolLogoVersion: check.branding.logoVersion,
          schoolLogoSha256: check.branding.logoSha256,
          issuedSchoolName: check.branding.schoolName || existing.student.schoolName,
          issuedSchoolCode: check.branding.schoolCode,
        };
      }

      const updated = await prisma.admitCard.update({
        where: { id: body.admitCardId },
        data: { published: Boolean(publish), ...extra },
      });
      return NextResponse.json({ success: true, admitCard: updated });
    }

    return NextResponse.json({ error: 'Unknown admit card action.' }, { status: 400 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Admit card operation failed.' }, { status: 500 });
  }
}

export async function GET() {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;
  const admitCards = await prisma.admitCard.findMany({
    include: {
      student: { select: { fullName: true, studentUid: true, schoolName: true, schoolId: true } },
      examination: { select: { shortTitle: true, title: true } },
      centre: { select: { name: true, city: true } },
      registration: { select: { regNumber: true, classLevel: true } },
    },
    orderBy: { generatedAt: 'desc' },
    take: 300,
  });
  return NextResponse.json({ admitCards });
}
