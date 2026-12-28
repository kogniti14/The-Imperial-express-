import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { dispatchContactEnquiryEmails, dispatchEnquiryReplyEmail } from '@/lib/contact-emails';
import { ENQUIRY_CATEGORY_LABELS } from '@/lib/contact-constants';

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] as const;

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const category = url.searchParams.get('category') || '';
  const status = url.searchParams.get('status') || '';
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const format = url.searchParams.get('format');

  const [all, staffUsers] = await Promise.all([
    prisma.contactEnquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 }),
    prisma.user.findMany({
      where: { role: { in: ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] }, isActive: true },
      select: { id: true, name: true, role: true },
    }),
  ]);

  const fromDt = from ? new Date(`${from}T00:00:00Z`) : null;
  const toDt = to ? new Date(`${to}T23:59:59Z`) : null;

  const filtered = all.filter((e) => {
    if (category && category !== 'ALL' && e.category !== category) return false;
    if (status && status !== 'ALL' && e.status !== status) return false;
    if (fromDt && e.createdAt < fromDt) return false;
    if (toDt && e.createdAt > toDt) return false;
    if (q) {
      const hay = `${e.enquiryNumber || e.id} ${e.name} ${e.email} ${e.phone || ''} ${e.subject} ${e.message}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (format === 'csv') {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['Enquiry ID', 'Name', 'Email', 'Mobile', 'School', 'Category', 'Subject', 'Status', 'Admin Email', 'Visitor Email', 'Assigned To', 'Created At'].map(esc).join(','),
      ...filtered.map((e) =>
        [
          e.enquiryNumber || e.id,
          e.name,
          e.email,
          e.phone || '',
          e.school || '',
          ENQUIRY_CATEGORY_LABELS[e.category] || e.category,
          e.subject,
          e.status,
          e.adminEmailStatus,
          e.visitorEmailStatus,
          e.assignedToName || '',
          e.createdAt.toISOString(),
        ]
          .map(esc)
          .join(',')
      ),
    ];
    return new NextResponse(rows.join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="imperial-contact-enquiries.csv"',
      },
    });
  }

  return NextResponse.json({
    counts: {
      total: all.length,
      newCount: all.filter((e) => e.status === 'NEW' || e.status === 'RECEIVED').length,
      inProgress: all.filter((e) => e.status === 'IN_PROGRESS' || e.status === 'UNDER_REVIEW').length,
      resolved: all.filter((e) => e.status === 'RESOLVED' || e.status === 'CLOSED').length,
    },
    enquiries: filtered,
    staffUsers,
  });
}

const postSchema = z.object({
  action: z.enum(['reply', 'status', 'assign', 'notes', 'retry_emails']),
  enquiryId: z.string().min(1),
  reply: z.string().max(4000).optional(),
  status: z.string().optional(),
  assignedToId: z.string().optional(),
  assignedToName: z.string().optional(),
  internalNotes: z.string().max(3000).optional(),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'Invalid enquiry action.' }, { status: 400 });

  const d = parsed.data;
  const eq = await prisma.contactEnquiry.findUnique({ where: { id: d.enquiryId } });
  if (!eq) return NextResponse.json({ error: 'Enquiry not found.' }, { status: 404 });

  if (d.action === 'reply') {
    const text = (d.reply || '').trim();
    if (!text) return NextResponse.json({ error: 'Reply text is required.' }, { status: 400 });
    await prisma.contactEnquiry.update({
      where: { id: eq.id },
      data: {
        reply: text,
        repliedAt: new Date(),
        status: d.status || 'RESPONDED',
      },
    });
    const emailRes = await dispatchEnquiryReplyEmail({ enquiryId: eq.id, replyText: text });
    await writeAuditLog({
      userId: session.userId,
      action: 'CONTACT_ENQUIRY_REPLY',
      entity: 'ContactEnquiry',
      entityId: eq.id,
      details: { enquiryNumber: eq.enquiryNumber, emailStatus: emailRes?.status },
    });
    return NextResponse.json({ success: true, emailStatus: emailRes?.status || 'PENDING' });
  }

  if (d.action === 'status' && d.status) {
    await prisma.contactEnquiry.update({ where: { id: eq.id }, data: { status: d.status } });
    await writeAuditLog({
      userId: session.userId,
      action: 'CONTACT_ENQUIRY_STATUS',
      entity: 'ContactEnquiry',
      entityId: eq.id,
      details: `${eq.enquiryNumber || eq.id}: ${eq.status} -> ${d.status}`,
    });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'assign') {
    await prisma.contactEnquiry.update({
      where: { id: eq.id },
      data: { assignedToId: d.assignedToId || null, assignedToName: d.assignedToName || null },
    });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'notes') {
    await prisma.contactEnquiry.update({
      where: { id: eq.id },
      data: { internalNotes: d.internalNotes || null },
    });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'retry_emails') {
    const res = await dispatchContactEnquiryEmails(eq.id);
    return NextResponse.json({ success: true, emailDelivery: res });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
