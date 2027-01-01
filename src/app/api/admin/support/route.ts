import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import {
  SATISFACTION_RATINGS,
  getTicketSlaInfo,
  sanitizeTextInput,
} from '@/lib/support-constants';
import { dispatchTicketCreatedEmails, dispatchTicketUpdateEmail } from '@/lib/support-emails';

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] as const;

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const search = (url.searchParams.get('q') || '').trim().toLowerCase();
  const status = url.searchParams.get('status') || '';
  const category = url.searchParams.get('category') || '';
  const priority = url.searchParams.get('priority') || '';

  const [allTickets, kbArticles, suggestions, staffUsers] = await Promise.all([
    prisma.supportTicket.findMany({
      include: {
        replies: { orderBy: { createdAt: 'asc' } },
        attachments: { orderBy: { createdAt: 'asc' } },
        history: { orderBy: { createdAt: 'desc' }, take: 30 },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.supportKnowledgeArticle.findMany({ orderBy: { updatedAt: 'desc' } }),
    prisma.supportKnowledgeSuggestion.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.user.findMany({
      where: { role: { in: ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] }, isActive: true },
      select: { id: true, name: true, role: true },
    }),
  ]);

  // Compute live KPIs across all tickets
  const byCategory: Record<string, number> = {};
  let newCount = 0;
  let openCount = 0;
  let inProgressCount = 0;
  let awaitingUserCount = 0;
  let resolvedCount = 0;
  let overdueCount = 0;
  let approachingCount = 0;
  let totalResolvedHours = 0;
  let resolvedWithTime = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  const scoreMap = new Map<string, number>(SATISFACTION_RATINGS.map((r) => [r.key, r.score]));

  for (const t of allTickets) {
    byCategory[t.category] = (byCategory[t.category] || 0) + 1;
    const sla = getTicketSlaInfo(t);
    if (t.status === 'OPEN' || t.status === 'REOPENED') {
      newCount += t.status === 'OPEN' ? 1 : 0;
      openCount += 1;
    } else if (t.status === 'IN_PROGRESS' || t.status === 'ASSIGNED' || t.status === 'UNDER_REVIEW') {
      inProgressCount += 1;
    } else if (t.status === 'AWAITING_USER_RESPONSE') {
      awaitingUserCount += 1;
    } else if (t.status === 'RESOLVED' || t.status === 'CLOSED') {
      resolvedCount += 1;
    }
    if (sla.state === 'OVERDUE') overdueCount += 1;
    if (sla.state === 'APPROACHING_48H') approachingCount += 1;
    if (t.resolvedAt) {
      totalResolvedHours += Math.max(0.1, (t.resolvedAt.getTime() - t.createdAt.getTime()) / 3600000);
      resolvedWithTime += 1;
    }
    if (t.satisfactionRating && scoreMap.has(t.satisfactionRating)) {
      ratingSum += scoreMap.get(t.satisfactionRating)!;
      ratingCount += 1;
    }
  }

  const filtered = allTickets.filter((t) => {
    if (status && t.status !== status) return false;
    if (category && t.category !== category) return false;
    if (priority && t.priority !== priority) return false;
    if (search) {
      const hay = `${t.ticketNumber} ${t.email} ${t.name} ${t.studentCode || ''} ${t.schoolCode || ''} ${t.subject} ${t.message}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return NextResponse.json({
    metrics: {
      total: allTickets.length,
      newTickets: newCount,
      open: openCount,
      inProgress: inProgressCount,
      awaitingUser: awaitingUserCount,
      resolved: resolvedCount,
      overdue: overdueCount,
      approaching48h: approachingCount,
      avgResolutionHours: resolvedWithTime ? Number((totalResolvedHours / resolvedWithTime).toFixed(1)) : 0,
      satisfactionScore: ratingCount ? Number((ratingSum / ratingCount).toFixed(2)) : null,
      satisfactionCount: ratingCount,
      byCategory,
    },
    tickets: filtered,
    kbArticles,
    suggestions,
    staffUsers,
  });
}

const postSchema = z.object({
  action: z.enum([
    'reply',
    'internal_note',
    'status',
    'assign',
    'priority',
    'retry_emails',
    'create_kb',
    'update_kb',
    'delete_kb',
    'approve_suggestion',
    'reject_suggestion',
    'generate_suggestions',
  ]),
  ticketId: z.string().optional(),
  message: z.string().optional(),
  status: z.string().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  assignedToId: z.string().optional(),
  assignedToName: z.string().optional(),
  kbId: z.string().optional(),
  suggestionId: z.string().optional(),
  title: z.string().optional(),
  category: z.string().optional(),
  content: z.string().optional(),
  keywords: z.string().optional(),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const body = await req.json();
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid admin support request.' }, { status: 400 });
  }

  const d = parsed.data;

  // Ticket operations
  if (['reply', 'internal_note', 'status', 'assign', 'priority', 'retry_emails'].includes(d.action)) {
    if (!d.ticketId) return NextResponse.json({ error: 'Ticket ID required.' }, { status: 400 });
    const ticket = await prisma.supportTicket.findUnique({ where: { id: d.ticketId } });
    if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });

    if (d.action === 'reply') {
      const msg = sanitizeTextInput(d.message || '', 4000);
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
      const nextStatus = d.status || ticket.status;
      await prisma.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: nextStatus,
          ...(nextStatus === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
          ...(nextStatus === 'CLOSED' ? { closedAt: new Date() } : {}),
        },
      });
      await prisma.supportTicketHistory.create({
        data: {
          ticketId: ticket.id,
          action: 'REPLY_ADDED',
          previousValue: ticket.status,
          newValue: nextStatus,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          note: 'Admin replied to user.',
        },
      });
      await dispatchTicketUpdateEmail({
        ticketId: ticket.id,
        eventTitle: 'Support Team Reply',
        message: msg,
        newStatus: nextStatus,
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'SUPPORT_TICKET_REPLY',
        entity: 'SupportTicket',
        entityId: ticket.id,
        details: `Replied on ${ticket.ticketNumber} (${nextStatus})`,
      });
      return NextResponse.json({ success: true });
    }

    if (d.action === 'internal_note') {
      const msg = sanitizeTextInput(d.message || '', 3000);
      if (!msg) return NextResponse.json({ error: 'Note text is required.' }, { status: 400 });
      await prisma.supportTicketReply.create({
        data: {
          ticketId: ticket.id,
          userId: session.userId,
          senderName: session.name,
          senderRole: session.role,
          message: msg,
          isInternal: true,
        },
      });
      await prisma.supportTicketHistory.create({
        data: {
          ticketId: ticket.id,
          action: 'INTERNAL_NOTE',
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          note: 'Internal admin note added.',
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'SUPPORT_INTERNAL_NOTE',
        entity: 'SupportTicket',
        entityId: ticket.id,
        details: `Internal note on ${ticket.ticketNumber}`,
      });
      return NextResponse.json({ success: true });
    }

    if (d.action === 'status' && d.status) {
      await prisma.supportTicket.update({
        where: { id: ticket.id },
        data: {
          status: d.status,
          ...(d.status === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
          ...(d.status === 'CLOSED' ? { closedAt: new Date() } : {}),
        },
      });
      await prisma.supportTicketHistory.create({
        data: {
          ticketId: ticket.id,
          action: 'STATUS_CHANGED',
          previousValue: ticket.status,
          newValue: d.status,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          note: d.message ? sanitizeTextInput(d.message, 400) : `Status updated to ${d.status}.`,
        },
      });
      if (d.status !== ticket.status && ['ASSIGNED', 'UNDER_REVIEW', 'AWAITING_USER_RESPONSE', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'REOPENED'].includes(d.status)) {
        await dispatchTicketUpdateEmail({
          ticketId: ticket.id,
          eventTitle: 'Ticket Status Updated',
          message: d.message || `Your ticket status has been updated to ${d.status.replace(/_/g, ' ')}.`,
          previousStatus: ticket.status,
          newStatus: d.status,
        });
      }
      await writeAuditLog({
        userId: session.userId,
        action: 'SUPPORT_TICKET_STATUS',
        entity: 'SupportTicket',
        entityId: ticket.id,
        previousValues: { status: ticket.status },
        newValues: { status: d.status },
        details: `${ticket.ticketNumber}: ${ticket.status} -> ${d.status}`,
      });
      return NextResponse.json({ success: true });
    }

    if (d.action === 'assign') {
      const nextStatus = ticket.status === 'OPEN' ? 'ASSIGNED' : ticket.status;
      await prisma.supportTicket.update({
        where: { id: ticket.id },
        data: {
          assignedToId: d.assignedToId || null,
          assignedToName: d.assignedToName || null,
          status: nextStatus,
        },
      });
      await prisma.supportTicketHistory.create({
        data: {
          ticketId: ticket.id,
          action: 'ASSIGNED',
          previousValue: ticket.assignedToName || 'Unassigned',
          newValue: d.assignedToName || 'Unassigned',
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
        },
      });
      if (d.assignedToName && nextStatus !== ticket.status) {
        await dispatchTicketUpdateEmail({
          ticketId: ticket.id,
          eventTitle: 'Ticket Assigned to Support Team',
          message: `Your support ticket has been assigned to our support team for review.`,
          previousStatus: ticket.status,
          newStatus: nextStatus,
        });
      }
      await writeAuditLog({
        userId: session.userId,
        action: 'SUPPORT_TICKET_ASSIGN',
        entity: 'SupportTicket',
        entityId: ticket.id,
        details: `Assigned ${ticket.ticketNumber} to ${d.assignedToName || 'Unassigned'}`,
      });
      return NextResponse.json({ success: true });
    }

    if (d.action === 'priority' && d.priority) {
      await prisma.supportTicket.update({ where: { id: ticket.id }, data: { priority: d.priority } });
      await prisma.supportTicketHistory.create({
        data: {
          ticketId: ticket.id,
          action: 'PRIORITY_CHANGED',
          previousValue: ticket.priority,
          newValue: d.priority,
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'SUPPORT_TICKET_PRIORITY',
        entity: 'SupportTicket',
        entityId: ticket.id,
        details: `${ticket.ticketNumber} priority: ${ticket.priority} -> ${d.priority}`,
      });
      return NextResponse.json({ success: true });
    }

    if (d.action === 'retry_emails') {
      const res = await dispatchTicketCreatedEmails(ticket.id);
      await prisma.supportTicketHistory.create({
        data: {
          ticketId: ticket.id,
          action: 'EMAIL_RETRY',
          actorId: session.userId,
          actorName: session.name,
          actorRole: session.role,
          note: `User: ${res?.user?.status || 'FAILED'}, Admin: ${res?.admin?.status || 'FAILED'}`,
        },
      });
      return NextResponse.json({ success: true, emailDelivery: res });
    }
  }

  // Self-learning Knowledge Base management (Admin-reviewed ONLY!)
  if (d.action === 'create_kb') {
    const title = sanitizeTextInput(d.title || '', 200);
    const content = sanitizeTextInput(d.content || '', 4000);
    if (!title || !content) return NextResponse.json({ error: 'Title and content required.' }, { status: 400 });
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${Date.now().toString(36)}`;
    const art = await prisma.supportKnowledgeArticle.create({
      data: {
        slug,
        category: d.category || 'GENERAL',
        title,
        content,
        keywords: sanitizeTextInput(d.keywords || '', 400),
        approved: true,
        sourceType: 'ADMIN',
        createdBy: session.name,
        updatedBy: session.name,
      },
    });
    await writeAuditLog({
      userId: session.userId,
      action: 'SUPPORT_KB_CREATE',
      entity: 'SupportKnowledgeArticle',
      entityId: art.id,
      details: `Created KB article: ${title}`,
    });
    return NextResponse.json({ success: true, article: art });
  }

  if (d.action === 'delete_kb' && d.kbId) {
    await prisma.supportKnowledgeArticle.delete({ where: { id: d.kbId } });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'approve_suggestion' && d.suggestionId) {
    const sug = await prisma.supportKnowledgeSuggestion.findUnique({ where: { id: d.suggestionId } });
    if (!sug) return NextResponse.json({ error: 'Suggestion not found.' }, { status: 404 });
    const slug = `kb-${sug.suggestedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}-${Date.now().toString(36)}`;
    await prisma.supportKnowledgeArticle.create({
      data: {
        slug,
        category: d.category || sug.suggestedCategory,
        title: sanitizeTextInput(d.title || sug.suggestedTitle, 200),
        content: sanitizeTextInput(d.content || sug.suggestedAnswer, 4000),
        keywords: sanitizeTextInput(d.keywords || '', 400),
        approved: true,
        sourceType: 'RESOLVED_TICKET',
        createdBy: 'AI Suggestion',
        updatedBy: session.name,
      },
    });
    await prisma.supportKnowledgeSuggestion.update({
      where: { id: sug.id },
      data: { status: 'APPROVED', reviewedBy: session.name, reviewedAt: new Date() },
    });
    await writeAuditLog({
      userId: session.userId,
      action: 'SUPPORT_KB_SUGGESTION_APPROVED',
      entity: 'SupportKnowledgeSuggestion',
      entityId: sug.id,
      details: `Approved KB suggestion: ${sug.suggestedTitle}`,
    });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'reject_suggestion' && d.suggestionId) {
    await prisma.supportKnowledgeSuggestion.update({
      where: { id: d.suggestionId },
      data: { status: 'REJECTED', reviewedBy: session.name, reviewedAt: new Date() },
    });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'generate_suggestions') {
    const resolved = await prisma.supportTicket.findMany({
      where: { status: { in: ['RESOLVED', 'CLOSED'] } },
      include: { replies: { where: { isInternal: false }, orderBy: { createdAt: 'desc' }, take: 1 } },
      orderBy: { updatedAt: 'desc' },
      take: 15,
    });
    let created = 0;
    for (const t of resolved) {
      const answer = t.replies[0]?.message;
      if (!answer || answer.length < 20) continue;
      const exists = await prisma.supportKnowledgeSuggestion.findFirst({ where: { sourceTicketId: t.id } });
      if (exists) continue;
      await prisma.supportKnowledgeSuggestion.create({
        data: {
          sourceTicketId: t.id,
          suggestedCategory: t.category,
          suggestedTitle: t.subject,
          suggestedAnswer: answer,
          reason: `Derived from resolved ticket ${t.ticketNumber}. Requires admin review before AI learns it.`,
          status: 'PENDING',
        },
      });
      created += 1;
    }
    return NextResponse.json({ success: true, created });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
