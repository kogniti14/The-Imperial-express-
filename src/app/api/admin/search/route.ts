import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export interface GlobalSearchHit {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  tab: string;
}

/**
 * GET /api/admin/search?q=...
 * Role-protected Super Admin & Staff Global Search across 10 live modules.
 */
export async function GET(req: NextRequest) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER']);
  if (errorResponse) return errorResponse;

  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const isSuperOrAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(session.role);
  const results: GlobalSearchHit[] = [];

  const [schools, students, exams, regs, certs, resources, announcements, tickets, enquiries, payments] =
    await Promise.all([
      prisma.school.findMany({
        where: {
          OR: [
            { schoolName: { contains: q } },
            { schoolCode: { contains: q } },
            { udiseCode: { contains: q } },
            { schoolEmail: { contains: q } },
          ],
        },
        select: { id: true, schoolName: true, schoolCode: true, city: true, status: true },
        take: 6,
      }),
      prisma.studentProfile.findMany({
        where: {
          OR: [
            { fullName: { contains: q } },
            { studentUid: { contains: q } },
            { schoolName: { contains: q } },
            { parentMobile: { contains: q } },
          ],
        },
        select: { id: true, fullName: true, studentUid: true, currentClass: true, schoolName: true },
        take: 6,
      }),
      prisma.examination.findMany({
        where: {
          OR: [
            { title: { contains: q } },
            { code: { contains: q } },
            { subject: { contains: q } },
          ],
        },
        select: { id: true, title: true, code: true, status: true, academicSession: true },
        take: 5,
      }),
      prisma.registration.findMany({
        where: { regNumber: { contains: q } },
        select: { id: true, regNumber: true, status: true, student: { select: { fullName: true } } },
        take: 5,
      }),
      prisma.certificate.findMany({
        where: {
          OR: [
            { certificateNumber: { contains: q } },
            { recipientName: { contains: q } },
          ],
        },
        select: { id: true, certificateNumber: true, recipientName: true, category: true },
        take: 5,
      }),
      prisma.resource.findMany({
        where: {
          OR: [
            { title: { contains: q } },
            { category: { contains: q } },
            { docCode: { contains: q } },
          ],
        },
        select: { id: true, title: true, category: true, status: true },
        take: 5,
      }),
      prisma.announcement.findMany({
        where: { title: { contains: q } },
        select: { id: true, title: true, category: true, published: true },
        take: 5,
      }),
      prisma.supportTicket.findMany({
        where: {
          OR: [
            { ticketNumber: { contains: q } },
            { subject: { contains: q } },
            { email: { contains: q } },
          ],
        },
        select: { id: true, ticketNumber: true, subject: true, status: true },
        take: 5,
      }),
      isSuperOrAdmin
        ? prisma.contactEnquiry.findMany({
            where: {
              OR: [
                { enquiryNumber: { contains: q } },
                { subject: { contains: q } },
                { email: { contains: q } },
              ],
            },
            select: { id: true, enquiryNumber: true, subject: true, status: true },
            take: 5,
          })
        : Promise.resolve([]),
      isSuperOrAdmin
        ? prisma.payment.findMany({
            where: {
              OR: [
                { orderRef: { contains: q } },
                { transactionRef: { contains: q } },
                { cashReceiptNumber: { contains: q } },
              ],
            },
            select: { id: true, orderRef: true, amount: true, status: true, paymentMode: true },
            take: 5,
          })
        : Promise.resolve([]),
    ]);

  schools.forEach((s) =>
    results.push({ type: 'School', id: s.id, title: s.schoolName, subtitle: `${s.schoolCode} • ${s.city}`, badge: s.status, tab: 'schools' })
  );
  students.forEach((s) =>
    results.push({ type: 'Student', id: s.id, title: s.fullName, subtitle: `${s.studentUid} • Class ${s.currentClass} • ${s.schoolName}`, badge: 'STUDENT', tab: session.role === 'SUPER_ADMIN' ? 'database' : 'students' })
  );
  exams.forEach((e) =>
    results.push({ type: 'Exam', id: e.id, title: e.title, subtitle: `${e.code} • ${e.academicSession}`, badge: e.status, tab: session.role === 'SUPER_ADMIN' ? 'global-control' : 'examinations' })
  );
  regs.forEach((r) =>
    results.push({ type: 'Registration', id: r.id, title: r.regNumber, subtitle: r.student?.fullName || 'Student', badge: r.status, tab: 'registrations' })
  );
  payments.forEach((p) =>
    results.push({ type: 'Payment', id: p.id, title: p.orderRef, subtitle: `₹${p.amount} • ${p.paymentMode}`, badge: p.status, tab: 'payments' })
  );
  certs.forEach((c) =>
    results.push({ type: 'Certificate', id: c.id, title: c.certificateNumber, subtitle: `${c.recipientName} • ${c.category}`, badge: 'CERT', tab: 'certificates' })
  );
  resources.forEach((r) =>
    results.push({ type: 'Material', id: r.id, title: r.title, subtitle: r.category, badge: r.status, tab: session.role === 'SUPER_ADMIN' ? 'global-control' : 'resources' })
  );
  announcements.forEach((a) =>
    results.push({ type: 'Announcement', id: a.id, title: a.title, subtitle: a.category, badge: a.published ? 'LIVE' : 'DRAFT', tab: session.role === 'SUPER_ADMIN' ? 'global-control' : 'announcements' })
  );
  tickets.forEach((t) =>
    results.push({ type: 'Ticket', id: t.id, title: `${t.ticketNumber}: ${t.subject}`, subtitle: 'Support Ticket', badge: t.status, tab: 'tickets' })
  );
  enquiries.forEach((e) =>
    results.push({ type: 'Enquiry', id: e.id, title: e.subject, subtitle: e.enquiryNumber || 'Contact Enquiry', badge: e.status, tab: 'enquiries' })
  );

  return NextResponse.json({ results });
}
