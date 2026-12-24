import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { generateRollNumber, randomToken } from '@/lib/utils';
import { sendEmailNotification } from '@/lib/notifications';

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
        include: { student: { include: { user: true } }, admitCard: true },
      });

      const centres = await prisma.examCentre.findMany({ where: { isActive: true } });
      let created = 0;
      let seq = (await prisma.admitCard.count({ where: { examinationId } })) + 1;

      for (const r of regs) {
        if (r.admitCard) {
          if (publish !== undefined) {
            await prisma.admitCard.update({ where: { id: r.admitCard.id }, data: { published: Boolean(publish) } });
          }
          continue;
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
        details: { created, publish },
      });

      return NextResponse.json({ success: true, created, totalEligible: regs.length });
    }

    if (action === 'toggle_publish' && body.admitCardId) {
      const updated = await prisma.admitCard.update({
        where: { id: body.admitCardId },
        data: { published: Boolean(publish) },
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
      student: { select: { fullName: true, studentUid: true, schoolName: true } },
      examination: { select: { shortTitle: true, title: true } },
      centre: { select: { name: true, city: true } },
      registration: { select: { regNumber: true, classLevel: true } },
    },
    orderBy: { generatedAt: 'desc' },
    take: 300,
  });
  return NextResponse.json({ admitCards });
}
