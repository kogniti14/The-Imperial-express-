import prisma from '@/lib/prisma';

export interface OpenAiSupportConfigStatus {
  configured: boolean;
  enabled: boolean;
  model: string;
  vectorStoreConfigured: boolean;
  maxOutputTokens: number;
  timeoutMs: number;
  dailyLimit: number;
  dailyRequestsToday: number;
  totalTokensToday: number;
  lastError: string | null;
  lastSuccessAt: string | null;
}

const dailyUsage = {
  date: new Date().toISOString().slice(0, 10),
  requests: 0,
  inputTokens: 0,
  outputTokens: 0,
  errors: 0,
  lastError: null as string | null,
  lastSuccessAt: null as string | null,
};

function rolloverDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (dailyUsage.date !== today) {
    dailyUsage.date = today;
    dailyUsage.requests = 0;
    dailyUsage.inputTokens = 0;
    dailyUsage.outputTokens = 0;
    dailyUsage.errors = 0;
  }
}

export function getOpenAiSupportStatus(): OpenAiSupportConfigStatus {
  rolloverDay();
  const key = (process.env.OPENAI_API_KEY || '').trim();
  const enabledFlag = (process.env.AI_SUPPORT_ENABLED || 'true').trim().toLowerCase();
  const enabled = enabledFlag !== 'false' && enabledFlag !== '0';
  const model = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  const vectorStoreConfigured = Boolean((process.env.OPENAI_VECTOR_STORE_ID || '').trim());
  const maxOutputTokens = Math.min(2000, Math.max(150, Number(process.env.OPENAI_MAX_OUTPUT_TOKENS || 600) || 600));
  const timeoutMs = Math.min(60000, Math.max(5000, Number(process.env.OPENAI_TIMEOUT || 25000) || 25000));
  const dailyLimit = Math.max(10, Number(process.env.AI_SUPPORT_DAILY_LIMIT || 500) || 500);

  return {
    configured: Boolean(key),
    enabled,
    model,
    vectorStoreConfigured,
    maxOutputTokens,
    timeoutMs,
    dailyLimit,
    dailyRequestsToday: dailyUsage.requests,
    totalTokensToday: dailyUsage.inputTokens + dailyUsage.outputTokens,
    lastError: dailyUsage.lastError,
    lastSuccessAt: dailyUsage.lastSuccessAt,
  };
}

/**
 * Strictly RBAC-scoped read-only backend tools callable by OpenAI Responses API Function Calling.
 * NEVER exposes passwords, OTPs, secrets, or another user's private records.
 * NEVER modifies marks, approvals, payments, refunds, or certificates.
 */
const OPENAI_TOOLS = [
  {
    type: 'function',
    name: 'get_student_profile',
    description: 'Fetch the currently signed-in student profile (Student ID, name, class, school, verification status).',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    type: 'function',
    name: 'get_school_profile',
    description: 'Fetch the currently signed-in school coordinator institution profile.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    type: 'function',
    name: 'get_registration_and_payment_status',
    description: 'Fetch the signed-in student examination registrations, school verification status, payment status, admit card status, and refund status.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    type: 'function',
    name: 'get_practice_progress',
    description: 'Fetch the signed-in student PYQ and sequential Practice Set completion progress and scores.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    type: 'function',
    name: 'get_support_ticket_status',
    description: 'Check status of a support ticket owned by the signed-in user (optional ticketNumber).',
    parameters: {
      type: 'object',
      properties: { ticketNumber: { type: 'string', description: 'Optional IE-TKT-XXXX ticket ID' } },
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'get_published_announcements',
    description: 'Fetch latest official published announcements from THE IMPERIAL EXPRESS.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    type: 'function',
    name: 'get_approved_knowledge',
    description: 'Search approved published Support Knowledge Base articles and official policies.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Keywords to search' } },
      required: ['query'],
      additionalProperties: false,
    },
  },
] as const;

async function executeAuthorizedTool(
  toolName: string,
  args: Record<string, any>,
  sessionUser: { userId: string; role: string; name: string; email: string } | null
): Promise<string> {
  try {
    if (toolName === 'get_published_announcements') {
      const anns = await prisma.announcement.findMany({
        where: { published: true },
        select: { title: true, content: true, publishedAt: true },
        orderBy: { publishedAt: 'desc' },
        take: 5,
      });
      return JSON.stringify({ announcements: anns });
    }

    if (toolName === 'get_approved_knowledge') {
      const q = String(args.query || '').trim().toLowerCase();
      const words = q.split(/\s+/).filter((w) => w.length > 2).slice(0, 6);
      const articles = await prisma.supportKnowledgeArticle.findMany({
        where: { approved: true },
        select: { title: true, category: true, content: true, keywords: true },
        take: 50,
      });
      const matched = articles
        .map((a) => {
          const hay = `${a.title} ${a.keywords || ''} ${a.content}`.toLowerCase();
          const score = words.reduce((s, w) => s + (hay.includes(w) ? 1 : 0), 0);
          return { a, score };
        })
        .filter((x) => x.score > 0 || !q)
        .sort((x, y) => y.score - x.score)
        .slice(0, 4)
        .map((x) => x.a);
      return JSON.stringify({ articles: matched });
    }

    // All remaining tools strictly require an authenticated user session!
    if (!sessionUser) {
      return JSON.stringify({
        error: 'USER_NOT_SIGNED_IN',
        message: 'Please ask the user to log in to their Student or School Portal to check private account records.',
      });
    }

    if (toolName === 'get_student_profile') {
      const stu = await prisma.studentProfile.findFirst({
        where: { userId: sessionUser.userId },
        select: {
          studentUid: true,
          fullName: true,
          currentClass: true,
          section: true,
          schoolName: true,
          photoStatus: true,
          school: { select: { schoolCode: true, schoolName: true, status: true } },
        },
      });
      return JSON.stringify(stu || { message: 'No student profile found for this signed-in account.' });
    }

    if (toolName === 'get_school_profile') {
      const sch = await prisma.school.findFirst({
        where: { userId: sessionUser.userId },
        select: {
          schoolCode: true,
          schoolName: true,
          udiseCode: true,
          status: true,
          logoStatus: true,
          city: true,
          state: true,
        },
      });
      return JSON.stringify(sch || { message: 'No school profile found for this signed-in account.' });
    }

    if (toolName === 'get_registration_and_payment_status') {
      const stu = await prisma.studentProfile.findFirst({
        where: { userId: sessionUser.userId },
        select: { id: true },
      });
      if (!stu) return JSON.stringify({ message: 'No student registrations found for this account.' });
      const regs = await prisma.registration.findMany({
        where: { studentId: stu.id },
        select: {
          regNumber: true,
          status: true,
          paymentStatus: true,
          schoolVerificationStatus: true,
          applicationStatus: true,
          rejectionReason: true,
          correctionNote: true,
          finalFee: true,
          examination: { select: { title: true, code: true, examDate: true, admitCardsPublished: true } },
          admitCard: { select: { rollNumber: true, published: true } },
          result: { select: { published: true, percentage: true, totalMarks: true } },
          refundRequests: { select: { refundRef: true, status: true, amount: true }, take: 1 },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      // Never expose unpublished marks!
      return JSON.stringify({
        registrations: regs.map((r) => ({
          ...r,
          result: r.result?.published ? r.result : { published: false },
          admitCard: r.admitCard?.published ? r.admitCard : { published: false, status: 'Not Released Yet' },
        })),
      });
    }

    if (toolName === 'get_practice_progress') {
      const stu = await prisma.studentProfile.findFirst({ where: { userId: sessionUser.userId }, select: { id: true } });
      if (!stu) return JSON.stringify({ message: 'No student profile found.' });
      const attempts = await prisma.practiceAttempt.findMany({
        where: { studentId: stu.id },
        select: {
          status: true,
          marksObtained: true,
          totalMarks: true,
          percentage: true,
          submittedAt: true,
          practiceSet: { select: { title: true, setType: true, sequenceNumber: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
      });
      return JSON.stringify({ attempts });
    }

    if (toolName === 'get_support_ticket_status') {
      const ticketNumber = String(args.ticketNumber || '').trim().toUpperCase();
      const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(sessionUser.role);
      const tickets = await prisma.supportTicket.findMany({
        where: {
          ...(isAdmin ? {} : { userId: sessionUser.userId }),
          ...(ticketNumber ? { ticketNumber } : {}),
        },
        select: { ticketNumber: true, subject: true, status: true, category: true, updatedAt: true },
        orderBy: { updatedAt: 'desc' },
        take: 5,
      });
      return JSON.stringify({ tickets });
    }

    return JSON.stringify({ error: 'UNKNOWN_TOOL' });
  } catch (err) {
    return JSON.stringify({ error: 'TOOL_ERROR', message: err instanceof Error ? err.message : 'Lookup failed' });
  }
}

/**
 * Calls the official OpenAI Responses API (/v1/responses) with multi-turn context,
 * optional File Search (when OPENAI_VECTOR_STORE_ID is set), and authorised Function Calling.
 */
export async function runOpenAiResponsesAgent(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  intake: { name?: string; email?: string; phone?: string };
  verifiedContext: string;
  kbSnippets: string;
  lang: string;
  sessionUser: { userId: string; role: string; name: string; email: string } | null;
}): Promise<{ ok: true; text: string; model: string; tokensUsed: number; toolCalls: string[] } | { ok: false; reason: string }> {
  const status = getOpenAiSupportStatus();
  if (!status.configured) return { ok: false, reason: 'OPENAI_API_KEY not configured' };
  if (!status.enabled) return { ok: false, reason: 'AI_SUPPORT_ENABLED is false' };
  if (dailyUsage.requests >= status.dailyLimit) {
    return { ok: false, reason: 'Daily AI support request limit reached' };
  }

  const key = (process.env.OPENAI_API_KEY || '').trim();
  const vectorStoreId = (process.env.OPENAI_VECTOR_STORE_ID || '').trim();

  // Pull up to 6 approved Knowledge Base titles/snippets for grounding
  let approvedKbText = params.kbSnippets || '';
  try {
    const articles = await prisma.supportKnowledgeArticle.findMany({
      where: { approved: true },
      select: { title: true, content: true },
      orderBy: { updatedAt: 'desc' },
      take: 8,
    });
    if (articles.length > 0) {
      approvedKbText += `\n\nApproved Knowledge Base:\n${articles.map((a) => `### ${a.title}\n${a.content.slice(0, 600)}`).join('\n\n')}`;
    }
  } catch {}

  const instructions = [
    'You are THE IMPERIAL EXPRESS AI Support — a helpful, accurate, human-like customer support executive for THE IMPERIAL EXPRESS (Merit-Based Scholastic Assessment, https://theimperialexpress.com, support email info@theimperialexpress.com).',
    `Verified user identity: Name="${params.intake.name || 'User'}", Email="${params.intake.email || ''}", Mobile="${params.intake.phone || ''}". Do NOT ask for these again.`,
    `Language: Reply naturally in the user's language (detected: ${params.lang} — supports English, Hindi, and Hinglish).`,
    'Strict Rules:',
    '1. Use official website information and tool outputs. NEVER invent exam dates, fees, results, refund statuses, or policies.',
    '2. NEVER ask for passwords, OTPs, UPI PINs, or full card numbers.',
    '3. NEVER claim you modified marks, approved school verification, issued a certificate, or completed a refund.',
    '4. For private account checks, call the appropriate tool. If not signed in, politely ask them to log in.',
    '5. If the issue cannot be solved immediately or requires manual review, offer to create a support ticket (target response: 24–48 hours).',
    '6. Keep simple answers concise and step-by-step for complex issues. Never repeat welcome greetings.',
    params.verifiedContext ? `Verified Session Context:\n${params.verifiedContext}` : '',
    approvedKbText ? `Official Knowledge Snippets:\n${approvedKbText.slice(0, 5000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const tools: any[] = [...OPENAI_TOOLS];
  if (vectorStoreId) {
    tools.push({ type: 'file_search', vector_store_ids: [vectorStoreId] });
  }

  let input: any[] = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: [{ type: 'input_text', text: m.content }],
    })),
    { role: 'user', content: [{ type: 'input_text', text: params.message }] },
  ];

  const usedTools: string[] = [];
  let totalTokens = 0;

  // Up to 3 tool-call roundtrips
  for (let round = 0; round < 3; round += 1) {
    try {
      dailyUsage.requests += 1;
      const res = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: status.model,
          instructions,
          input,
          tools,
          max_output_tokens: status.maxOutputTokens,
          temperature: 0.3,
        }),
        signal: AbortSignal.timeout(status.timeoutMs),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        dailyUsage.errors += 1;
        dailyUsage.lastError = `HTTP ${res.status}: ${errText.slice(0, 160)}`;
        return { ok: false, reason: dailyUsage.lastError };
      }

      const json = await res.json();
      dailyUsage.inputTokens += Number(json?.usage?.input_tokens || 0);
      dailyUsage.outputTokens += Number(json?.usage?.output_tokens || 0);
      totalTokens += Number(json?.usage?.total_tokens || 0);
      dailyUsage.lastSuccessAt = new Date().toISOString();
      dailyUsage.lastError = null;

      const outputItems: any[] = Array.isArray(json?.output) ? json.output : [];
      const functionCalls = outputItems.filter((item) => item?.type === 'function_call');

      if (functionCalls.length > 0 && round < 2) {
        input = [...input, ...outputItems];
        for (const fc of functionCalls) {
          let args: Record<string, any> = {};
          try {
            args = fc.arguments ? JSON.parse(fc.arguments) : {};
          } catch {}
          usedTools.push(String(fc.name || 'tool'));
          const result = await executeAuthorizedTool(String(fc.name || ''), args, params.sessionUser);
          input.push({
            type: 'function_call_output',
            call_id: fc.call_id,
            output: result,
          });
        }
        continue;
      }

      const outputText =
        typeof json?.output_text === 'string' && json.output_text.trim()
          ? json.output_text.trim()
          : outputItems
              .flatMap((it) => (Array.isArray(it?.content) ? it.content : []))
              .map((c) => (typeof c?.text === 'string' ? c.text : ''))
              .join('\n')
              .trim();

      if (outputText) {
        return {
          ok: true,
          text: outputText,
          model: status.model,
          tokensUsed: totalTokens,
          toolCalls: usedTools,
        };
      }
      return { ok: false, reason: 'Empty response from OpenAI' };
    } catch (err) {
      dailyUsage.errors += 1;
      dailyUsage.lastError = err instanceof Error ? err.message : 'OpenAI request failed';
      return { ok: false, reason: dailyUsage.lastError };
    }
  }

  return { ok: false, reason: 'Exceeded tool call roundtrips' };
}
