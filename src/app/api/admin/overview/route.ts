import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER']);
  if (errorResponse) return errorResponse;

  const now = new Date();
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
  const startOfTodayIst = new Date(
    `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now)}T00:00:00.000+05:30`
  );

  const [
    totalRegistrations,
    newRegistrationsToday,
    totalStudents,
    totalSchools,
    pendingSchools,
    totalExaminations,
    paidRevenueAgg,
    pendingPaymentsCount,
    pendingCashPayments,
    successfulPaymentsCount,
    pendingApprovals,
    admitCardsReleased,
    publishedResults,
    draftResultsPending,
    certificatesGenerated,
    openTickets,
    newEnquiries,
    recentRegistrations,
    examsBreakdown,
  ] = await Promise.all([
    prisma.registration.count(),
    prisma.registration.count({ where: { createdAt: { gte: startOfTodayIst } } }),
    prisma.studentProfile.count(),
    prisma.school.count(),
    prisma.school.count({ where: { status: 'PENDING' } }),
    prisma.examination.count({ where: { status: 'PUBLISHED' } }),
    prisma.payment.aggregate({ _sum: { amount: true }, where: { status: 'SUCCESS' } }),
    prisma.payment.count({ where: { status: { in: ['CREATED', 'FAILED', 'PENDING_CASH_CONFIRMATION'] } } }),
    prisma.payment.count({ where: { status: 'PENDING_CASH_CONFIRMATION' } }),
    prisma.payment.count({ where: { status: 'SUCCESS' } }),
    prisma.registration.count({ where: { status: { in: ['PENDING_APPROVAL', 'HOLD'] } } }),
    prisma.admitCard.count({ where: { published: true } }),
    prisma.result.count({ where: { published: true } }),
    prisma.result.count({ where: { published: false } }),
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
        status: true,
        registrationOpenAt: true,
        registrationCloseAt: true,
        examDate: true,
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

  const regOpen = examsBreakdown.filter(
    (e) => e.status === 'PUBLISHED' && e.registrationOpenAt <= now && e.registrationCloseAt >= now
  ).length;
  const regClosingSoon = examsBreakdown.filter(
    (e) =>
      e.status === 'PUBLISHED' &&
      e.registrationOpenAt <= now &&
      e.registrationCloseAt >= now &&
      e.registrationCloseAt <= sevenDaysFromNow
  ).length;
  const upcomingExams = examsBreakdown.filter(
    (e) => e.status === 'PUBLISHED' && e.examDate >= now
  ).length;

  const isSuper = session.role === 'SUPER_ADMIN';
  const pendingTasks = [
    ...(pendingSchools > 0 ? [{ label: 'Schools pending verification', count: pendingSchools, tab: 'schools', urgent: true }] : []),
    ...(pendingApprovals > 0 ? [{ label: 'Registrations pending approval', count: pendingApprovals, tab: 'registrations', urgent: true }] : []),
    ...(pendingCashPayments > 0 ? [{ label: 'Cash payments awaiting confirmation', count: pendingCashPayments, tab: 'payments', urgent: true }] : []),
    ...(draftResultsPending > 0 ? [{ label: 'Saved results not yet published', count: draftResultsPending, tab: 'results', urgent: false }] : []),
    ...(regClosingSoon > 0 ? [{ label: 'Examination registrations closing within 7 days', count: regClosingSoon, tab: isSuper ? 'global-control' : 'examinations', urgent: true }] : []),
    ...(openTickets > 0 ? [{ label: 'Open AI / Customer Support tickets', count: openTickets, tab: 'tickets', urgent: false }] : []),
    ...(newEnquiries > 0 ? [{ label: 'New Contact Us enquiries', count: newEnquiries, tab: 'enquiries', urgent: false }] : []),
  ];

  const upcomingDeadlines = examsBreakdown
    .filter((e) => e.status === 'PUBLISHED' && (e.registrationCloseAt >= now || e.examDate >= now))
    .slice(0, 6)
    .map((e) => ({
      id: e.id,
      title: e.title,
      shortTitle: e.shortTitle,
      registrationCloseAt: e.registrationCloseAt,
      examDate: e.examDate,
      registrations: e._count.registrations,
      tab: isSuper ? 'global-control' : 'examinations',
    }));

  return NextResponse.json({
    role: session.role,
    analytics: {
      totalRegistrations,
      newRegistrationsToday,
      totalStudents,
      totalSchools,
      pendingSchools,
      totalExaminations,
      regOpen,
      regClosingSoon,
      upcomingExams,
      totalRevenue: paidRevenueAgg._sum.amount || 0,
      pendingPayments: pendingPaymentsCount,
      pendingCashPayments,
      successfulPayments: successfulPaymentsCount,
      pendingApprovals,
      admitCardsReleased,
      publishedResults,
      draftResultsPending,
      certificatesGenerated,
      openTickets,
      newEnquiries,
    },
    pendingTasks,
    upcomingDeadlines,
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
