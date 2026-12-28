import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { getSession, requireAuth } from '@/lib/auth';
import { generateTicketNumber } from '@/lib/utils';
import {
  ALLOWED_ATTACHMENT_TYPES,
  MAX_TICKET_ATTACHMENT_BYTES,
  SLA_MESSAGE,
  USER_EMAIL_SLA_ACK,
  sanitizeTextInput,
} from '@/lib/support-constants';
import { dispatchTicketCreatedEmails } from '@/lib/support-emails';

const attachmentSchema = z.object({
  fileName: z.string().min(1).max(160),
  mimeType: z.string().min(1).max(80),
  sizeBytes: z.number().int().positive().max(MAX_TICKET_ATTACHMENT_BYTES),
  dataUri: z.string().min(20).max(5_000_000),
});

const createSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  email: z.string().email().max(180).optional(),
  phone: z.string().max(25).optional(),
  userCategory: z.enum(['STUDENT', 'PARENT', 'SCHOOL', 'OTHER']).optional(),
  studentCode: z.string().max(60).optional(),
  schoolCode: z.string().max(60).optional(),
  schoolName: z.string().max(180).optional(),
  category: z.string().max(60).default('GENERAL'),
  subcategory: z.string().max(100).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  subject: z.string().min(3, 'Subject is required').max(200),
  message: z.string().min(5, 'Describe your question or issue').max(4000),
  aiSummary: z.string().max(1800).optional(),
  troubleshootingSteps: z.string().max(1800).optional(),
  aiProposedSolution: z.string().max(1800).optional(),
  escalationReason: z.string().max(600).optional(),
  sessionId: z.string().max(100).optional(),
  attachments: z.array(attachmentSchema).max(3).optional(),
});

export async function GET() {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
  const tickets = await prisma.supportTicket.findMany({
    where: isAdmin ? {} : { userId: session.userId },
    include: {
      replies: {
        where: isAdmin ? {} : { isInternal: false },
        orderBy: { createdAt: 'asc' },
      },
      attachments: {
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          uploadedByRole: true,
          uploadedByName: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      },
      history: {
        where: isAdmin ? {} : { action: { notIn: ['INTERNAL_NOTE'] } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return NextResponse.json({ tickets });
}

export async function POST(req: Request) {
  try {
    const session = await getSession();
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid ticket details' },
        { status: 400 }
      );
    }

    const name = sanitizeTextInput(session?.name || parsed.data.name || '', 120);
    const email = sanitizeTextInput(session?.email || parsed.data.email || '', 180).toLowerCase();
    if (!name || !email) {
      return NextResponse.json(
        { error: 'Name and registered email address are required to create a support ticket.' },
        { status: 400 }
      );
    }

    // Validate attachments server-side
    const cleanAttachments = parsed.data.attachments || [];
    for (const att of cleanAttachments) {
      if (!ALLOWED_ATTACHMENT_TYPES.has(att.mimeType)) {
        return NextResponse.json(
          { error: `Attachment "${att.fileName}" has an unsupported file type. Allowed: PNG, JPG, WEBP, PDF.` },
          { status: 400 }
        );
      }
      if (!att.dataUri.startsWith(`data:${att.mimeType};base64,`)) {
        return NextResponse.json(
          { error: `Attachment "${att.fileName}" failed integrity verification.` },
          { status: 400 }
        );
      }
    }

    const subject = sanitizeTextInput(parsed.data.subject, 200);
    const message = sanitizeTextInput(parsed.data.message, 4000);

    // Prevent duplicate ticket submissions within 10 minutes
    const dedupeKey = crypto
      .createHash('sha256')
      .update(`${email}|${parsed.data.category}|${subject.toLowerCase()}|${message.toLowerCase().slice(0, 200)}`)
      .digest('hex')
      .slice(0, 24);

    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recentDup = await prisma.supportTicket.findFirst({
      where: { dedupeKey, createdAt: { gte: tenMinAgo } },
      select: { id: true, ticketNumber: true, status: true, createdAt: true },
    });
    if (recentDup) {
      return NextResponse.json({
        success: true,
        duplicatePrevented: true,
        ticket: recentDup,
        message: `A matching ticket (${recentDup.ticketNumber}) was already submitted recently. Our team is reviewing it within 24–48 hours.`,
      });
    }

    // Enrich automatically from authenticated user's verified student/school profile
    let studentCode = parsed.data.studentCode ? sanitizeTextInput(parsed.data.studentCode, 60) : null;
    let schoolCode = parsed.data.schoolCode ? sanitizeTextInput(parsed.data.schoolCode, 60) : null;
    let schoolName = parsed.data.schoolName ? sanitizeTextInput(parsed.data.schoolName, 180) : null;
    let phone = parsed.data.phone ? sanitizeTextInput(parsed.data.phone, 25) : null;
    let userCategory = parsed.data.userCategory || 'OTHER';

    if (session?.role === 'STUDENT') {
      userCategory = parsed.data.userCategory || 'STUDENT';
      const stu = await prisma.studentProfile.findUnique({
        where: { userId: session.userId },
        select: {
          studentUid: true,
          schoolName: true,
          parentMobile: true,
          school: { select: { schoolCode: true } },
        },
      }).catch(() => null);
      if (stu) {
        studentCode = studentCode || stu.studentUid;
        schoolName = schoolName || stu.schoolName;
        schoolCode = schoolCode || stu.school?.schoolCode || null;
        phone = phone || stu.parentMobile || null;
      }
    } else if (session?.role === 'SCHOOL_COORDINATOR') {
      userCategory = 'SCHOOL';
      const school = await prisma.school.findUnique({
        where: { userId: session.userId },
        select: { schoolCode: true, schoolName: true, schoolContactNumber: true },
      }).catch(() => null);
      if (school) {
        schoolCode = schoolCode || school.schoolCode;
        schoolName = schoolName || school.schoolName;
        phone = phone || school.schoolContactNumber || null;
      }
    }

    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber: generateTicketNumber(),
        userId: session?.userId || null,
        role: session?.role || 'PUBLIC',
        userCategory,
        name,
        email,
        phone,
        studentCode,
        schoolCode,
        schoolName,
        category: sanitizeTextInput(parsed.data.category, 60),
        subcategory: parsed.data.subcategory ? sanitizeTextInput(parsed.data.subcategory, 100) : null,
        priority: parsed.data.priority,
        subject,
        message,
        aiSummary: parsed.data.aiSummary ? sanitizeTextInput(parsed.data.aiSummary, 1800) : null,
        troubleshootingSteps: parsed.data.troubleshootingSteps ? sanitizeTextInput(parsed.data.troubleshootingSteps, 1800) : null,
        aiProposedSolution: parsed.data.aiProposedSolution ? sanitizeTextInput(parsed.data.aiProposedSolution, 1800) : null,
        escalationReason: parsed.data.escalationReason ? sanitizeTextInput(parsed.data.escalationReason, 600) : null,
        sessionId: parsed.data.sessionId || null,
        status: 'OPEN',
        slaTargetHours: 48,
        dedupeKey,
        attachments: cleanAttachments.length
          ? {
              create: cleanAttachments.map((att) => ({
                fileName: sanitizeTextInput(att.fileName, 160),
                mimeType: att.mimeType,
                sizeBytes: att.sizeBytes,
                dataUri: att.dataUri,
                uploadedByRole: session?.role || 'PUBLIC',
                uploadedByName: name,
              })),
            }
          : undefined,
        history: {
          create: {
            action: 'CREATED',
            newValue: 'OPEN',
            actorId: session?.userId || null,
            actorName: name,
            actorRole: session?.role || 'PUBLIC',
            note: parsed.data.escalationReason || 'Support ticket submitted.',
          },
        },
      },
    });

    // Link AI conversation session if provided
    if (parsed.data.sessionId) {
      await prisma.supportSession
        .update({
          where: { id: parsed.data.sessionId },
          data: { status: 'ESCALATED', escalatedTicketId: ticket.id },
        })
        .catch(() => null);
    }

    // Dispatch BOTH mandatory emails (user acknowledgement + info@theimperialexpress.com)
    // Ticket remains saved even if SMTP/Resend fails or is not yet configured!
    const emailResults = await dispatchTicketCreatedEmails(ticket.id);

    return NextResponse.json({
      success: true,
      ticket: {
        ...ticket,
        userEmailStatus: emailResults?.user?.status || 'PENDING',
        adminEmailStatus: emailResults?.admin?.status || 'PENDING',
      },
      acknowledgement: USER_EMAIL_SLA_ACK,
      slaMessage: SLA_MESSAGE,
      emailDelivery: {
        user: emailResults?.user?.status || 'PENDING',
        admin: emailResults?.admin?.status || 'PENDING',
      },
    });
  } catch (err) {
    console.error('[api/support] Create failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Unable to create support ticket.' }, { status: 500 });
  }
}
