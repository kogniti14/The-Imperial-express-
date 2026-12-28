import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { generateTicketNumber } from '@/lib/utils';
import {
  ASK_NAME_PROMPT,
  EXACT_WELCOME_MESSAGE,
  runSupportAgent,
  type AgentMessage,
  type DialogueContext,
  type IntakeProfile,
} from '@/lib/support-agent';
import { SLA_MESSAGE, USER_EMAIL_SLA_ACK, sanitizeTextInput } from '@/lib/support-constants';
import { dispatchTicketCreatedEmails } from '@/lib/support-emails';

const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max = 45, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateMap.get(key);
  if (!entry || now > entry.resetAt) {
    rateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

interface StoredSessionState {
  messages: Array<{ role: 'user' | 'assistant'; content: string; at: string }>;
  intake: IntakeProfile;
  context: DialogueContext;
}

function parseSessionState(raw: string | null | undefined, fallback: IntakeProfile): StoredSessionState {
  if (!raw) return { messages: [], intake: fallback, context: {} };
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { messages: parsed, intake: fallback, context: {} };
    }
    return {
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      intake: parsed.intake?.stage ? parsed.intake : fallback,
      context: parsed.context || {},
    };
  } catch {
    return { messages: [], intake: fallback, context: {} };
  }
}

async function getPrefilledIntake(session: Awaited<ReturnType<typeof getSession>>): Promise<IntakeProfile> {
  if (!session) return { stage: 'ASK_NAME' };

  let phone: string | undefined;
  try {
    const u = await prisma.user.findUnique({ where: { id: session.userId }, select: { mobile: true } });
    if (u?.mobile) phone = u.mobile;
    if (!phone && session.role === 'STUDENT') {
      const stu = await prisma.studentProfile.findUnique({ where: { userId: session.userId }, select: { parentMobile: true } });
      if (stu?.parentMobile) phone = stu.parentMobile;
    }
    if (!phone && session.role === 'SCHOOL_COORDINATOR') {
      const sch = await prisma.school.findUnique({ where: { userId: session.userId }, select: { schoolContactNumber: true } });
      if (sch?.schoolContactNumber) phone = sch.schoolContactNumber;
    }
  } catch {
    // ignore lookup error gracefully
  }

  return {
    name: session.name || undefined,
    email: session.email || undefined,
    phone,
    stage: session.name && session.email ? 'CONFIRM_PREFILLED' : 'ASK_NAME',
    prefilled: Boolean(session.name && session.email),
  };
}

/**
 * GET /api/assistant — Returns welcome message + mandatory initial prompt
 * (or verified prefill confirmation if logged in!)
 */
export async function GET() {
  const session = await getSession();
  const intake = await getPrefilledIntake(session);

  let initialPrompt = ASK_NAME_PROMPT;
  if (intake.stage === 'CONFIRM_PREFILLED') {
    initialPrompt = [
      'I found your verified account details:',
      `• Full Name: ${intake.name}`,
      `• Email: ${intake.email}`,
      `• Mobile: ${intake.phone || 'Not on file yet (we will ask next)'}`,
      '',
      'Are these details correct? Reply "Yes" to continue, or tell me what you would like to update.',
    ].join('\n');
  }

  return NextResponse.json({
    welcomeMessage: EXACT_WELCOME_MESSAGE,
    initialPrompt,
    intake,
    authenticatedUser: session
      ? { name: session.name, email: session.email, role: session.role }
      : null,
  });
}

const askSchema = z.object({
  message: z.string().min(1).max(1500),
  sessionId: z.string().optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1500) }))
    .max(30)
    .optional(),
  intake: z
    .object({
      name: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
      stage: z.enum(['ASK_NAME', 'ASK_EMAIL', 'ASK_MOBILE', 'CONFIRM_PREFILLED', 'READY']),
      prefilled: z.boolean().optional(),
    })
    .optional(),
  context: z
    .object({
      activeTopic: z.string().nullable().optional(),
      followUpSent: z.boolean().optional(),
      lastRef: z.string().nullable().optional(),
      schoolCode: z.string().nullable().optional(),
      studentCode: z.string().nullable().optional(),
    })
    .optional(),
  feedback: z.enum(['HELPFUL', 'NOT_HELPFUL']).optional(),
  endSession: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
    if (!checkRateLimit(`assistant:${ip}`)) {
      return NextResponse.json(
        { error: 'Too many messages sent too quickly. Please pause a moment and try again.' },
        { status: 429 }
      );
    }

    const session = await getSession();
    const body = await req.json();
    const parsed = askSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Please enter a valid message.' }, { status: 400 });
    }

    if (parsed.data.sessionId && parsed.data.endSession) {
      await prisma.supportSession
        .update({ where: { id: parsed.data.sessionId }, data: { status: 'ENDED' } })
        .catch(() => null);
      return NextResponse.json({ ok: true });
    }

    if (parsed.data.sessionId && parsed.data.feedback && parsed.data.message === 'feedback') {
      await prisma.supportSession
        .update({ where: { id: parsed.data.sessionId }, data: { helpfulFeedback: parsed.data.feedback } })
        .catch(() => null);
      return NextResponse.json({ ok: true });
    }

    const cleanMessage = sanitizeTextInput(parsed.data.message, 1500);
    const defaultIntake = await getPrefilledIntake(session);

    // Load authoritative persisted session state when sessionId exists
    let existingRecord: { id: string; userId: string | null; messagesJson: string; status: string } | null = null;
    if (parsed.data.sessionId) {
      const found = await prisma.supportSession.findUnique({
        where: { id: parsed.data.sessionId },
        select: { id: true, userId: true, messagesJson: true, status: true },
      }).catch(() => null);
      if (found && (!found.userId || found.userId === session?.userId)) {
        existingRecord = found;
      }
    }

    const stored = parseSessionState(existingRecord?.messagesJson, parsed.data.intake || defaultIntake);
    const activeIntake: IntakeProfile = existingRecord ? stored.intake : (parsed.data.intake || defaultIntake);
    const activeContext: DialogueContext = existingRecord ? stored.context : (parsed.data.context || {});
    const history: AgentMessage[] = stored.messages.length
      ? stored.messages.slice(-16).map((m) => ({ role: m.role, content: m.content }))
      : (parsed.data.history || []).map((h) => ({ role: h.role, content: sanitizeTextInput(h.content, 1500) }));

    const result = await runSupportAgent({
      message: cleanMessage,
      history,
      intake: activeIntake,
      context: activeContext,
      sessionUser: session
        ? { userId: session.userId, role: session.role, name: session.name, email: session.email }
        : null,
    });

    // Save full conversation + intake + context state back into DB
    const updatedMessages = [
      ...stored.messages.slice(-24),
      { role: 'user' as const, content: cleanMessage, at: new Date().toISOString() },
      { role: 'assistant' as const, content: result.reply, at: new Date().toISOString() },
    ];

    const statePayload: StoredSessionState = {
      messages: updatedMessages,
      intake: result.intake,
      context: result.context,
    };

    let activeSessionId = existingRecord?.id || null;
    try {
      if (activeSessionId) {
        await prisma.supportSession.update({
          where: { id: activeSessionId },
          data: {
            language: result.language,
            messagesJson: JSON.stringify(statePayload),
          },
        });
      } else {
        const created = await prisma.supportSession.create({
          data: {
            userId: session?.userId || null,
            language: result.language,
            userCategory:
              session?.role === 'STUDENT'
                ? 'STUDENT'
                : session?.role === 'SCHOOL_COORDINATOR'
                  ? 'SCHOOL'
                  : 'OTHER',
            messagesJson: JSON.stringify(statePayload),
          },
        });
        activeSessionId = created.id;
      }
    } catch {
      // Never block chat response if persistence fails
    }

    // ===== AUTOMATIC REAL SUPPORT TICKET CREATION (ZERO RE-ENTRY!) =====
    let createdTicketInfo: { ticketNumber: string; emailDelivery: { user: string; admin: string }; acknowledgement: string } | null = null;
    if (result.autoCreateTicket && result.intake.name && result.intake.email && result.intake.phone) {
      const subject = sanitizeTextInput(
        `${result.subcategory || result.category}: ${cleanMessage.slice(0, 80)}`,
        180
      );
      const transcript = updatedMessages
        .map((m) => `${m.role === 'user' ? result.intake.name || 'User' : 'AI Support'}: ${m.content}`)
        .join('\n')
        .slice(0, 3800);

      const dedupeKey = crypto
        .createHash('sha256')
        .update(`${result.intake.email}|${result.category}|${cleanMessage.slice(0, 120)}`)
        .digest('hex')
        .slice(0, 24);

      const recentDup = await prisma.supportTicket.findFirst({
        where: { dedupeKey, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
        select: { ticketNumber: true, userEmailStatus: true, adminEmailStatus: true },
      }).catch(() => null);

      if (recentDup) {
        createdTicketInfo = {
          ticketNumber: recentDup.ticketNumber,
          emailDelivery: { user: recentDup.userEmailStatus, admin: recentDup.adminEmailStatus },
          acknowledgement: USER_EMAIL_SLA_ACK,
        };
      } else {
        try {
          const ticket = await prisma.supportTicket.create({
            data: {
              ticketNumber: generateTicketNumber(),
              userId: session?.userId || null,
              role: session?.role || 'PUBLIC',
              userCategory:
                session?.role === 'STUDENT'
                  ? 'STUDENT'
                  : session?.role === 'SCHOOL_COORDINATOR'
                    ? 'SCHOOL'
                    : 'OTHER',
              name: result.intake.name,
              email: result.intake.email,
              phone: result.intake.phone,
              studentCode: result.context.studentCode || null,
              schoolCode: result.context.schoolCode || null,
              category: result.category,
              subcategory: result.subcategory || null,
              priority: result.priority,
              subject,
              message: transcript,
              aiSummary: result.summary,
              troubleshootingSteps: result.troubleshootingSteps || null,
              escalationReason: result.escalationReason || 'Auto-escalated from AI Support conversation.',
              sessionId: activeSessionId,
              status: 'OPEN',
              slaTargetHours: 48,
              dedupeKey,
              history: {
                create: {
                  action: 'CREATED',
                  newValue: 'OPEN',
                  actorId: session?.userId || null,
                  actorName: result.intake.name,
                  actorRole: session?.role || 'PUBLIC',
                  note: result.escalationReason || 'Auto-created from AI Support.',
                },
              },
            },
          });

          if (activeSessionId) {
            await prisma.supportSession
              .update({
                where: { id: activeSessionId },
                data: { status: 'ESCALATED', escalatedTicketId: ticket.id },
              })
              .catch(() => null);
          }

          const emailRes = await dispatchTicketCreatedEmails(ticket.id);
          createdTicketInfo = {
            ticketNumber: ticket.ticketNumber,
            emailDelivery: {
              user: emailRes?.user?.status || 'PENDING',
              admin: emailRes?.admin?.status || 'PENDING',
            },
            acknowledgement: USER_EMAIL_SLA_ACK,
          };
        } catch (err) {
          console.error('[api/assistant] Auto-ticket error:', err instanceof Error ? err.message : err);
        }
      }
    }

    return NextResponse.json({
      sessionId: activeSessionId,
      reply: createdTicketInfo
        ? `${result.reply}\n\nTicket ID: ${createdTicketInfo.ticketNumber}`
        : result.reply,
      language: result.language,
      intake: result.intake,
      context: result.context,
      category: result.category,
      subcategory: result.subcategory,
      priority: result.priority,
      links: result.links,
      showSatisfactionPrompt: result.showSatisfactionPrompt,
      canEscalate: result.intake.stage === 'READY',
      shouldEscalate: result.shouldEscalate,
      actionPerformed: result.actionPerformed,
      createdTicket: createdTicketInfo,
      slaMessage: SLA_MESSAGE,
      summary: result.summary,
      troubleshootingSteps: result.troubleshootingSteps,
      authenticatedUser: session
        ? { name: session.name, email: session.email, role: session.role }
        : null,
    });
  } catch (err) {
    console.error('[api/assistant] Error:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Support assistant temporarily unavailable. Please try again or contact info@theimperialexpress.com.' },
      { status: 500 }
    );
  }
}
