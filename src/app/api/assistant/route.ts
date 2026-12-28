import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { runSupportAgent, type AgentMessage } from '@/lib/support-agent';
import { sanitizeTextInput } from '@/lib/support-constants';

const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max = 35, windowMs = 60_000): boolean {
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

const askSchema = z.object({
  message: z.string().min(1).max(1200),
  sessionId: z.string().optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1500) }))
    .max(20)
    .optional(),
  feedback: z.enum(['HELPFUL', 'NOT_HELPFUL']).optional(),
  endSession: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anon';
    if (!checkRateLimit(`assistant:${ip}`)) {
      return NextResponse.json(
        { error: 'Too many messages sent too quickly. Please pause for a moment and try again.' },
        { status: 429 }
      );
    }

    const session = await getSession();
    const body = await req.json();
    const parsed = askSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Please enter a valid message.' }, { status: 400 });
    }

    // Handle quick feedback or ending session without calling agent
    if (parsed.data.sessionId && (parsed.data.feedback || parsed.data.endSession)) {
      await prisma.supportSession
        .update({
          where: { id: parsed.data.sessionId },
          data: {
            ...(parsed.data.feedback ? { helpfulFeedback: parsed.data.feedback } : {}),
            ...(parsed.data.endSession ? { status: 'ENDED' } : {}),
          },
        })
        .catch(() => null);
      if (parsed.data.endSession && !parsed.data.message.trim()) {
        return NextResponse.json({ ok: true });
      }
    }

    const cleanMessage = sanitizeTextInput(parsed.data.message, 1200);
    const history: AgentMessage[] = (parsed.data.history || []).map((h) => ({
      role: h.role,
      content: sanitizeTextInput(h.content, 1500),
    }));

    const result = await runSupportAgent({
      message: cleanMessage,
      history,
      sessionUser: session
        ? { userId: session.userId, role: session.role, name: session.name, email: session.email }
        : null,
    });

    // Persist conversation session securely (zero passwords/keys stored)
    let activeSessionId = parsed.data.sessionId || null;
    const updatedMessages = [
      ...history.slice(-16),
      { role: 'user', content: cleanMessage, at: new Date().toISOString() },
      { role: 'assistant', content: result.reply, at: new Date().toISOString() },
    ];

    try {
      if (activeSessionId) {
        const exists = await prisma.supportSession.findUnique({ where: { id: activeSessionId } });
        if (exists && (!exists.userId || exists.userId === session?.userId)) {
          await prisma.supportSession.update({
            where: { id: activeSessionId },
            data: {
              language: result.language,
              messagesJson: JSON.stringify(updatedMessages),
              status: parsed.data.endSession ? 'ENDED' : exists.status,
              ...(parsed.data.feedback ? { helpfulFeedback: parsed.data.feedback } : {}),
            },
          });
        } else {
          activeSessionId = null;
        }
      }
      if (!activeSessionId) {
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
            messagesJson: JSON.stringify(updatedMessages),
          },
        });
        activeSessionId = created.id;
      }
    } catch {
      // Never block chat response if session write fails
    }

    return NextResponse.json({
      sessionId: activeSessionId,
      reply: result.reply,
      language: result.language,
      category: result.category,
      subcategory: result.subcategory,
      priority: result.priority,
      links: result.links,
      askFollowUp: result.askFollowUp,
      showSatisfactionPrompt: result.showSatisfactionPrompt,
      canEscalate: result.shouldEscalate || true,
      shouldEscalate: result.shouldEscalate,
      autoCreateTicket: Boolean(result.autoCreateTicket),
      escalationReason: result.escalationReason,
      actionPerformed: result.actionPerformed,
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
