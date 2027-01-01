import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import {
  ALLOWED_ATTACHMENT_TYPES,
  MAX_TICKET_ATTACHMENT_BYTES,
  SUPPORT_ADMIN_EMAIL,
  sanitizeTextInput,
} from '@/lib/support-constants';
import { sendEmailNotification } from '@/lib/notifications';

const patchSchema = z.object({
  action: z.enum(['reply', 'reopen', 'confirm_resolved', 'feedback', 'attach']),
  message: z.string().max(4000).optional(),
  rating: z.enum(['VERY_SATISFIED', 'SATISFIED', 'NEUTRAL', 'DISSATISFIED', 'VERY_DISSATISFIED']).optional(),
  comment: z.string().max(1000).optional(),
  attachment: z
    .object({
      fileName: z.string().min(1).max(160),
      mimeType: z.string().min(1).max(80),
      sizeBytes: z.number().int().positive().max(MAX_TICKET_ATTACHMENT_BYTES),
      dataUri: z.string().min(20).max(5_000_000),
    })
    .optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  const { id } = await context.params;

  const ticket = await prisma.supportTicket.findFirst({
    where: { OR: [{ id }, { ticketNumber: id }] },
    include: {
      replies: { orderBy: { createdAt: 'asc' } },
      attachments: { orderBy: { createdAt: 'asc' } },
      history: { orderBy: { createdAt: 'desc' } },
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: 'Support ticket not found.' }, { status: 404 });
  }

  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
  if (!isAdmin && ticket.userId !== session.userId) {
    return NextResponse.json({ error: 'You are not authorized to access this ticket.' }, { status: 403 });
  }

  return NextResponse.json({
    ticket: isAdmin
      ? ticket
      : {
          ...ticket,
          replies: ticket.replies.filter((r) => !r.isInternal),
          history: ticket.history.filter((h) => h.action !== 'INTERNAL_NOTE'),
        },
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;
  const { id } = await context.params;

  const ticket = await prisma.supportTicket.findUnique({ where: { id } });
  if (!ticket) {
    return NextResponse.json({ error: 'Support ticket not found.' }, { status: 404 });
  }

  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
  if (!isAdmin && ticket.userId !== session.userId) {
    return NextResponse.json({ error: 'You are not authorized to modify this ticket.' }, { status: 403 });
  }

  const body = await req.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid ticket update.' }, { status: 400 });
  }

  if (parsed.data.action === 'reply') {
    const msg = sanitizeTextInput(parsed.data.message || '', 4000);
    if (!msg) return NextResponse.json({ error: 'Reply message is required.' }, { status: 400 });
    await prisma.supportTicketReply.create({
      data: {
        ticketId: ticket.id,
        userId: session.userId,
        senderName: session.name,
        senderRole: session.role,
        message: msg,
        isInternal: false,
      },
    });
    const nextStatus = ticket.status === 'AWAITING_USER_RESPONSE' ? 'IN_PROGRESS' : ticket.status;
    await prisma.supportTicket.update({
      where: { id: ticket.id },
      data: { status: nextStatus },
    });
    await prisma.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        action: 'REPLY_ADDED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        note: 'Applicant added a reply.',
      },
    });
    return NextResponse.json({ success: true });
  }

  if (parsed.data.action === 'attach') {
    const att = parsed.data.attachment;
    if (!att || !ALLOWED_ATTACHMENT_TYPES.has(att.mimeType) || !att.dataUri.startsWith(`data:${att.mimeType};base64,`)) {
      return NextResponse.json({ error: 'Invalid attachment file (allowed: PNG, JPG, WEBP, PDF up to 3 MB).' }, { status: 400 });
    }
    await prisma.supportTicketAttachment.create({
      data: {
        ticketId: ticket.id,
        fileName: sanitizeTextInput(att.fileName, 160),
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        dataUri: att.dataUri,
        uploadedByRole: session.role,
        uploadedByName: session.name,
      },
    });
    await prisma.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        action: 'REPLY_ADDED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        note: `Uploaded attachment: ${att.fileName}`,
      },
    });
    return NextResponse.json({ success: true });
  }

  if (parsed.data.action === 'reopen') {
    if (!['RESOLVED', 'CLOSED'].includes(ticket.status)) {
      return NextResponse.json({ error: 'Only resolved or closed tickets can be reopened.' }, { status: 400 });
    }
    await prisma.supportTicket.update({
      where: { id: ticket.id },
      data: { status: 'REOPENED', userConfirmedResolved: false },
    });
    await prisma.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        action: 'REOPENED',
        previousValue: ticket.status,
        newValue: 'REOPENED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        note: sanitizeTextInput(parsed.data.message || 'Ticket reopened by user.', 400),
      },
    });
    await sendEmailNotification({
      to: SUPPORT_ADMIN_EMAIL,
      eventType: 'TICKET_REOPENED_ADMIN',
      userType: 'ADMIN',
      relatedEntity: 'SupportTicket',
      relatedId: ticket.ticketNumber,
      subject: `Support Ticket Reopened – ${ticket.ticketNumber} | THE IMPERIAL EXPRESS`,
      message: `Ticket ${ticket.ticketNumber} (${ticket.subject}) has been reopened by ${session.name} (${session.email}).\n\nReason: ${sanitizeTextInput(parsed.data.message || 'User requested further assistance.', 400)}`,
    }).catch(() => {});
    return NextResponse.json({ success: true });
  }

  if (parsed.data.action === 'confirm_resolved') {
    await prisma.supportTicket.update({
      where: { id: ticket.id },
      data: { userConfirmedResolved: true, status: 'CLOSED', closedAt: new Date() },
    });
    await prisma.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        action: 'STATUS_CHANGED',
        previousValue: ticket.status,
        newValue: 'CLOSED',
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        note: 'User confirmed issue was resolved.',
      },
    });
    return NextResponse.json({ success: true });
  }

  if (parsed.data.action === 'feedback') {
    if (!parsed.data.rating) {
      return NextResponse.json({ error: 'Select a satisfaction rating.' }, { status: 400 });
    }
    await prisma.supportTicket.update({
      where: { id: ticket.id },
      data: {
        satisfactionRating: parsed.data.rating,
        satisfactionComment: parsed.data.comment ? sanitizeTextInput(parsed.data.comment, 1000) : null,
      },
    });
    await prisma.supportTicketHistory.create({
      data: {
        ticketId: ticket.id,
        action: 'FEEDBACK',
        newValue: parsed.data.rating,
        actorId: session.userId,
        actorName: session.name,
        actorRole: session.role,
        note: 'User submitted satisfaction feedback.',
      },
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
