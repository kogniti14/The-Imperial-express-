import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const sp = new URL(req.url).searchParams;
  const sourceFilter = (sp.get('source') || '').toUpperCase();
  const schoolFilter = (sp.get('schoolId') || '').trim();
  const examFilter = (sp.get('examinationId') || '').trim();
  const classFilter = (sp.get('classLevel') || '').trim();
  const statusFilter = (sp.get('status') || '').toUpperCase();
  const paymentFilter = (sp.get('paymentStatus') || '').toUpperCase();
  const q = (sp.get('q') || '').trim().toLowerCase();

  const [registrations, schools, exams] = await Promise.all([
    prisma.registration.findMany({
      include: {
        student: {
          select: {
            id: true,
            studentUid: true,
            fullName: true,
            currentClass: true,
            section: true,
            schoolName: true,
            identityVerificationStatus: true,
          },
        },
        school: { select: { id: true, schoolCode: true, schoolName: true } },
        examination: { select: { id: true, code: true, shortTitle: true, title: true } },
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { orderRef: true, status: true, paymentMode: true, cashReceiptNumber: true, amount: true },
        },
        verificationEvents: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 600,
    }),
    prisma.school.findMany({
      select: { id: true, schoolCode: true, schoolName: true },
      orderBy: { schoolName: 'asc' },
    }),
    prisma.examination.findMany({
      select: { id: true, code: true, shortTitle: true, title: true },
      orderBy: { examDate: 'desc' },
    }),
  ]);

  const normalized = registrations.map((r) => {
    const src =
      r.registrationSource ||
      (r.mode === 'INDIVIDUAL' ? 'STUDENT_PORTAL' : 'SCHOOL_PORTAL');
    return {
      id: r.id,
      regNumber: r.regNumber,
      mode: r.mode,
      batchRef: r.batchRef,
      registrationSource: src,
      initiatedByUserId: r.initiatedByUserId,
      initiatedByName: r.initiatedByName || (src === 'STUDENT_PORTAL' ? r.student?.fullName : r.school?.schoolName) || '—',
      initiatedByRole: r.initiatedByRole || (src === 'STUDENT_PORTAL' ? 'STUDENT' : 'SCHOOL_COORDINATOR'),
      isResumedDraft: r.isResumedDraft,
      classLevel: r.classLevel,
      section: r.section,
      academicSession: r.academicSession,
      finalFee: r.finalFee,
      status: r.status,
      paymentStatus: r.paymentStatus,
      remarks: r.remarks,
      submittedAt: r.submittedAt || r.createdAt,
      createdAt: r.createdAt,
      student: r.student,
      school: r.school,
      examination: r.examination,
      payment: r.payments[0] || null,
      events: r.verificationEvents,
    };
  });

  const summary = {
    total: normalized.length,
    studentPortal: normalized.filter((r) => r.registrationSource === 'STUDENT_PORTAL').length,
    schoolPortal: normalized.filter((r) => r.registrationSource === 'SCHOOL_PORTAL').length,
    superAdminPortal: normalized.filter((r) => r.registrationSource === 'SUPER_ADMIN_PORTAL').length,
    paid: normalized.filter((r) => r.paymentStatus === 'PAID').length,
    unpaid: normalized.filter((r) => r.paymentStatus !== 'PAID').length,
    approved: normalized.filter((r) => r.status === 'APPROVED').length,
  };

  const filtered = normalized.filter((r) => {
    if (sourceFilter && r.registrationSource !== sourceFilter) return false;
    if (schoolFilter && r.school?.id !== schoolFilter) return false;
    if (examFilter && r.examination?.id !== examFilter) return false;
    if (classFilter && String(r.classLevel) !== classFilter) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (paymentFilter && r.paymentStatus !== paymentFilter) return false;
    if (q) {
      const hay = [
        r.regNumber,
        r.student?.fullName || '',
        r.student?.studentUid || '',
        r.school?.schoolName || r.student?.schoolName || '',
        r.school?.schoolCode || '',
        r.examination?.title || '',
        r.initiatedByName || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return NextResponse.json({
    summary,
    schools,
    exams,
    registrations: filtered,
  });
}

const patchSchema = z.object({
  registrationId: z.string().min(1),
  status: z.enum(['PENDING_PAYMENT', 'PENDING_APPROVAL', 'APPROVED', 'HOLD', 'REJECTED', 'CANCELLED']).optional(),
  section: z.string().max(10).optional(),
  remarks: z.string().max(500).optional(),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid update.' }, { status: 400 });
  }
  const { registrationId, status, section, remarks } = parsed.data;

  const existing = await prisma.registration.findUnique({ where: { id: registrationId } });
  if (!existing) {
    return NextResponse.json({ error: 'Registration record not found.' }, { status: 404 });
  }

  const updated = await prisma.registration.update({
    where: { id: registrationId },
    data: {
      ...(status ? { status, approvedAt: status === 'APPROVED' ? new Date() : existing.approvedAt } : {}),
      ...(typeof section === 'string' && section.trim() ? { section: section.trim() } : {}),
      ...(typeof remarks === 'string' ? { remarks: remarks.trim() || null } : {}),
    },
  });

  await prisma.registrationVerificationEvent.create({
    data: {
      registrationId: existing.id,
      schoolId: existing.schoolId,
      actorUserId: session.userId,
      actorName: session.name || session.role,
      actorRole: session.role,
      action: status ? `ADMIN_STATUS_${status}` : 'ADMIN_UPDATED',
      previousStatus: existing.status,
      newStatus: updated.status,
      remarks: remarks?.trim() || `Updated by ${session.name || session.role}.`,
      isOverride: true,
    },
  });

  await writeAuditLog({
    userId: session.userId,
    action: 'ADMIN_REGISTRATION_UPDATED',
    entity: 'Registration',
    entityId: existing.id,
    details: { regNumber: existing.regNumber, previousStatus: existing.status, newStatus: updated.status, remarks },
  });

  return NextResponse.json({ success: true, registration: updated });
}
