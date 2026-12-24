import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export async function GET() {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER']);
  if (errorResponse) return errorResponse;

  const [
    totalRegistrations,
    totalStudents,
    totalSchools,
    pendingSchools,
    totalExaminations,
    paidRevenueAgg,
    pendingPaymentsCount,
    successfulPaymentsCount,
    pendingApprovals,
    publishedResults,
    certificatesGenerated,
    openTickets,
    newEnquiries,
    recentRegistrations,
    examsBreakdown,
  ] = await Promise.all([
    prisma.registration.count(),
    prisma.studentProfile.count(),
    prisma.school.count(),
    prisma.school.count({ where: { status: 'PENDING' } }),
    prisma.examination.count({ where: { status: 'PUBLISHED' } }),
    prisma.payment.aggregate({ _sum: { amount: true }, where: { status: 'SUCCESS' } }),
    prisma.payment.count({ where: { status: { in: ['CREATED', 'FAILED'] } } }),
    prisma.payment.count({ where: { status: 'SUCCESS' } }),
    prisma.registration.count({ where: { status: { in: ['PENDING_APPROVAL', 'HOLD'] } } }),
    prisma.result.count({ where: { published: true } }),
    prisma.certificate.count({ where: { revoked: false } }),
    prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    prisma.contactEnquiry.count({ where: { status: 'NEW' } }),
    prisma.registration.findMany({
      include: {
        student: { select: { fullName: true, studentUid: true, schoolName: true } },
        examination: { select: { shortTitle: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.examination.findMany({
      select: {
        id: true,
        shortTitle: true,
        title: true,
        fee: true,
        _count: { select: { registrations: true, results: true, admitCards: true, examQuestions: true } },
      },
      orderBy: { examDate: 'asc' },
    }),
  ]);

  const classStatsRaw = await prisma.studentProfile.groupBy({
    by: ['currentClass'],
    _count: { _all: true },
    orderBy: { currentClass: 'asc' },
  });

  return NextResponse.json({
    role: session.role,
    analytics: {
      totalRegistrations,
      totalStudents,
      totalSchools,
      pendingSchools,
      totalExaminations,
      totalRevenue: paidRevenueAgg._sum.amount || 0,
      pendingPayments: pendingPaymentsCount,
      successfulPayments: successfulPaymentsCount,
      pendingApprovals,
      publishedResults,
      certificatesGenerated,
      openTickets,
      newEnquiries,
    },
    recentRegistrations,
    examsBreakdown: examsBreakdown.map((e) => ({
      id: e.id,
      name: e.shortTitle,
      title: e.title,
      registrations: e._count.registrations,
      results: e._count.results,
      admitCards: e._count.admitCards,
      questions: e._count.examQuestions,
      fee: e.fee,
    })),
    classStats: classStatsRaw.map((c) => ({
      classLevel: `Class ${c.currentClass}`,
      students: c._count._all,
    })),
  });
}
