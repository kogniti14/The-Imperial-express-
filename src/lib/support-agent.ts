import prisma from './prisma';
import { runOpenAiResponsesAgent } from './openai-support';
import { OFFICIAL_FAQS, getFaqPlainText } from './official-faqs';
import { formatCurrency, formatDate } from './utils';
import { isValidEmail, isValidIndianMobile } from './smart-validation';
import {
  SLA_MESSAGE,
  SUPPORT_ADMIN_EMAIL,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PHONE,
  TICKET_STATUS_LABELS,
} from './support-constants';

export type SupportLang = 'en' | 'hi' | 'hinglish';
export type IntakeStage = 'ASK_NAME' | 'ASK_EMAIL' | 'ASK_MOBILE' | 'CONFIRM_PREFILLED' | 'READY';

export interface IntakeProfile {
  name?: string;
  email?: string;
  phone?: string;
  stage: IntakeStage;
  prefilled?: boolean;
}

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface DialogueContext {
  activeTopic?: string | null;
  followUpSent?: boolean;
  lastRef?: string | null;
  schoolCode?: string | null;
  studentCode?: string | null;
}

export interface AgentReply {
  reply: string;
  language: SupportLang;
  intake: IntakeProfile;
  context: DialogueContext;
  category: string;
  subcategory?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  links: Array<{ label: string; href: string }>;
  showSatisfactionPrompt?: boolean;
  shouldEscalate: boolean;
  autoCreateTicket?: boolean;
  escalationReason?: string;
  actionPerformed?: string;
  summary: string;
  troubleshootingSteps: string;
}

export const EXACT_WELCOME_MESSAGE =
  'Welcome to THE IMPERIAL EXPRESS Support!\nI am your AI Support Assistant. I am here to help you with registration, payments, examinations, results, certificates, and any technical issues related to our website.\nBefore we begin, I would like to know a few details so I can assist you properly.';

export const ASK_NAME_PROMPT = 'May I know your full name, please?';
export const ASK_EMAIL_PROMPT =
  'Thank you! Please share your email address so we can contact you if further assistance is required.';
export const ASK_MOBILE_PROMPT = 'Please share your mobile number.';

export function buildReadyPrompt(name: string): string {
  return `Thank you, ${name}. Your details have been recorded.\nNow, please tell me what issue you are currently facing. You can explain your problem in Hindi or English. I will carefully understand it and try to provide the correct solution.`;
}

const HINDI_CHAR_RE = /[\u0900-\u097F]/;
const HINGLISH_MARKERS = [
  'mera', 'meri', 'mere', 'nahi', 'nhi', 'kya', 'kaise', 'kab', 'kaha', 'kahan',
  'bhai', 'sir', 'madam', 'kripya', 'paise', 'paisa', 'kat', 'gaya', 'gayi',
  'ho', 'raha', 'rahi', 'hoga', 'chahiye', 'batao', 'bata', 'madad', 'baat',
  'karna', 'kar', 'insaan', 'nahin', 'samasya', 'dikkat', 'galat', 'hua', 'hai',
  'hain', 'lekin', 'aur', 'par', 'pe', 'se', 'ko', 'ka', 'ki', 'ke', 'abhi', 'tak',
  'chal', 'khul', 'aa', 'rha', 'rhi', 'hoon', 'hun', 'hu', 'kardo', 'karo', 'mujhe',
  'hamara', 'humara', 'apna', 'sirf', 'bhi', 'mil', 'hoon', 'ya', 'haan', 'han',
];

export function detectLanguage(text: string): SupportLang {
  if (HINDI_CHAR_RE.test(text)) return 'hi';
  const words = text.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean);
  const hits = words.filter((w) => HINGLISH_MARKERS.includes(w)).length;
  if (hits >= 2 || (words.length <= 4 && hits >= 1 && /(nahi|nhi|haan|mera|kat|chal|khul|bata)/.test(text.toLowerCase()))) {
    return 'hinglish';
  }
  return 'en';
}

function pick(lang: SupportLang, en: string, hi: string, hinglish: string): string {
  if (lang === 'hi') return hi;
  if (lang === 'hinglish') return hinglish;
  return en;
}

function containsSensitiveCredentials(text: string): boolean {
  return /\b(otp is|my password|password:|cvv|upi pin|atm pin|card number)\b/i.test(text);
}

function extractIndianMobile(text: string): string | null {
  const cleaned = text.replace(/[^\d+]/g, '');
  const m = cleaned.match(/(?:\+?91|0)?([6-9]\d{9})/);
  if (!m) return null;
  const candidate = m[1];
  return isValidIndianMobile(candidate) ? `+91 ${candidate}` : null;
}

function extractEmail(text: string): string | null {
  const m = text.match(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}/);
  if (!m) return null;
  const candidate = m[0].trim().toLowerCase();
  return isValidEmail(candidate) ? candidate : null;
}

function cleanFullName(text: string): string | null {
  const stripped = text
    .replace(/^(my name is|i am|this is|name:|mera naam|naam)\s+/i, '')
    .replace(/\s+(hai|hoon|hu)$/i, '')
    .trim();
  if (stripped.length < 2 || stripped.length > 80) return null;
  if (/\d{4,}/.test(stripped) || /@/.test(stripped)) return null;
  if (/^(skip|no|nahi|nhi|later|help|hi|hello|hey|none|na|n\/a|test)$/i.test(stripped)) return null;
  if (!/[a-zA-Z\u0900-\u097F]{2,}/.test(stripped)) return null;
  return stripped.replace(/[^\p{L}\p{M}\s.'-]/gu, '').replace(/\s+/g, ' ').trim();
}

export function detectCategory(text: string): { category: string; subcategory: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' } {
  const q = text.toLowerCase();

  if (/(deduct|kat\s*gay|paisa\s*kat|paise\s*kat|duplicate payment|double payment|transaction|payment fail|refund|payment pending|utr|order.?id|razorpay)/.test(q)) {
    const high = /(deduct|kat|duplicate|double|pending|mismatch)/.test(q);
    return {
      category: 'PAYMENT_FEE',
      subcategory: /(duplicate|double)/.test(q) ? 'Duplicate Payment' : /(refund)/.test(q) ? 'Refund Request' : /(deduct|kat|pending)/.test(q) ? 'Amount Deducted / Pending' : 'Payment Failure',
      priority: high ? 'HIGH' : 'MEDIUM',
    };
  }
  if (/(logo.*certificate|certificate.*logo|school.*logo.*nahi|wrong logo|certificate error|wrong marks|incorrect marks|certificate download|scorecard|result|ranking|photo missing)/.test(q)) {
    const high = /(logo|marks|error|missing|correction)/.test(q);
    return {
      category: 'RESULTS_CERTIFICATES',
      subcategory: /logo/.test(q) ? 'School Logo Missing' : /marks/.test(q) ? 'Incorrect Marks' : /download/.test(q) ? 'Certificate Download' : 'Results / Certificate',
      priority: high ? 'HIGH' : 'MEDIUM',
    };
  }
  if (/(udise|school registration|school approval|school verify|school photo|school logo|principal)/.test(q)) {
    return { category: 'SCHOOL_REGISTRATION', subcategory: /udise/.test(q) ? 'UDISE Validation' : /logo/.test(q) ? 'School Logo' : 'School Registration', priority: 'MEDIUM' };
  }
  if (/(registration|register|student id|passport|photo upload|submit button|form submit)/.test(q)) {
    return { category: 'STUDENT_REGISTRATION', subcategory: /photo/.test(q) ? 'Photograph Upload' : 'Registration Issue', priority: 'MEDIUM' };
  }
  if (/(admit card|roll number|syllabus|sample paper|exam date|schedule|attendance|pattern)/.test(q)) {
    return { category: 'ASSESSMENT_EXAM', subcategory: /admit/.test(q) ? 'Admit Card' : 'Examination Query', priority: /admit/.test(q) ? 'HIGH' : 'MEDIUM' };
  }
  if (/(login|password|forgot|otp|website|error|loading|browser|crash|nahi chal|khul nahi|open nahi)/.test(q)) {
    return { category: 'TECHNICAL', subcategory: /otp/.test(q) ? 'OTP Issue' : /password|forgot/.test(q) ? 'Password Issue' : /login/.test(q) ? 'Login Issue' : 'Website Error', priority: 'MEDIUM' };
  }
  if (/(fee|fees|cost|price|kitna|kitni)/.test(q)) {
    return { category: 'PAYMENT_FEE', subcategory: 'Fee Clarification', priority: 'LOW' };
  }
  return { category: 'GENERAL', subcategory: 'General Enquiry', priority: 'LOW' };
}

function isEscalationRequest(text: string): string | null {
  const q = text.toLowerCase();
  if (/(talk to a human|talk to human|speak to human|human support|connect me with support|real person|customer care|insaan se baat|human executive|agent se baat|ticket bana)/.test(q)) {
    return 'User requested human support.';
  }
  if (/(not satisfied|dissatisfied|did not solve|didn't solve|still not resolved|still need help|no, i still need help|nahi hua|solve nahi|abhi bhi nahi|kaam nahi kiya|not resolved)/.test(q)) {
    return 'User reported the issue is still unresolved.';
  }
  return null;
}

function isResolvedConfirmation(text: string): boolean {
  const q = text.toLowerCase().trim();
  return /^(yes,? my issue is resolved|resolved|problem solved|thank you,? resolved|ho gaya|solve ho gaya|thik ho gaya|theek ho gaya|dhanyavaad ho gaya)$/i.test(q);
}

function extractCodes(text: string): { ref?: string; studentCode?: string; schoolCode?: string; ticketNo?: string } {
  const ticketNo = text.match(/\b(IMP-TKT-[A-Z0-9-]+|TKT-[A-Z0-9-]+)\b/i)?.[1]?.toUpperCase();
  const studentCode = text.match(/\b(IE-STU-[A-Z0-9-]+|STU-[A-Z0-9-]+)\b/i)?.[1]?.toUpperCase();
  const schoolCode = text.match(/\b(IE-SCH-[A-Z0-9-]+|SCH-[A-Z0-9-]+)\b/i)?.[1]?.toUpperCase();
  const ref = text.match(/\b(pay_[A-Za-z0-9]+|order_[A-Za-z0-9]+|SBX-[A-Z0-9-]+|IE-ORD-[A-Z0-9-]+|TXN[-A-Z0-9]+|[0-9]{12})\b/i)?.[1];
  return { ref, studentCode, schoolCode, ticketNo };
}

function summarize(history: AgentMessage[], current: string): string {
  const msgs = [...history.filter((m) => m.role === 'user').map((m) => m.content), current]
    .filter((m) => m.trim().length > 0)
    .slice(-8);
  return Array.from(new Set(msgs)).join(' → ').slice(0, 1200);
}

/** Optional real LLM response (activates automatically when GEMINI_API_KEY or OPENAI_API_KEY is set in server env). */
async function callRealLlmIfConfigured(params: {
  message: string;
  history: AgentMessage[];
  intake: IntakeProfile;
  verifiedContext: string;
  kbSnippets: string;
  lang: SupportLang;
}): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) return null;

  const systemPrompt = [
    'You are THE IMPERIAL EXPRESS AI Support, a polite, concise, human-like customer support executive for Merit-Based Scholastic Assessment.',
    `Verified user details already collected: Name="${params.intake.name}", Email="${params.intake.email}", Mobile="${params.intake.phone}". NEVER ask for these again.`,
    `Reply naturally in the user's language (detected: ${params.lang}).`,
    'Rules:',
    '- Respond DIRECTLY to the user’s actual latest message and conversation context.',
    '- NEVER repeat the welcome message.',
    '- NEVER give unrelated FAQ answers, filler, or long lectures.',
    '- If details are unclear, ask ONLY ONE relevant follow-up question.',
    '- NEVER claim you checked a payment, registration, or certificate unless it appears in Verified Live System Info below.',
    '- NEVER ask for passwords, OTPs, UPI PINs, or card details.',
    '- If manual verification is needed, clearly say so and offer a support ticket (24–48 hours SLA).',
    params.verifiedContext ? `Verified Live System Info:\n${params.verifiedContext}` : '',
    params.kbSnippets ? `Relevant Official Knowledge:\n${params.kbSnippets}` : '',
  ].filter(Boolean).join('\n\n');

  if (geminiKey) {
    try {
      const contents = [
        ...params.history.slice(-10).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        { role: 'user', parts: [{ text: params.message }] },
      ];
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.3, maxOutputTokens: 320 },
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return text;
      }
    } catch {
      // fall through cleanly to OpenAI or grounded engine
    }
  }

  if (openaiKey) {
    try {
      const messages = [
        { role: 'system', content: systemPrompt },
        ...params.history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: params.message },
      ];
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
          messages,
          temperature: 0.3,
          max_tokens: 320,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content?.trim();
        if (text) return text;
      }
    } catch {
      // fall through cleanly to grounded engine
    }
  }

  return null;
}

/**
 * Main Conversational & Agentic Support Engine
 * Stage 1: Collect & validate compulsory Full Name -> Email -> Mobile (one question at a time!)
 * Stage 2: Understand the actual issue in English/Hindi/Hinglish with multi-turn context memory
 * Stage 3: Execute auth-scoped DB checks, ask ONE focused follow-up question, or auto-escalate
 */
export async function runSupportAgent(params: {
  message: string;
  history: AgentMessage[];
  intake: IntakeProfile;
  context: DialogueContext;
  sessionUser: { userId: string; role: string; name: string; email: string } | null;
}): Promise<AgentReply> {
  const text = params.message.trim();
  const lang = detectLanguage(text);
  const intake: IntakeProfile = { ...params.intake };
  const ctx: DialogueContext = { ...params.context };
  const baseSummary = summarize(params.history, text);
  const troubleshootingSteps = params.history
    .filter((m) => m.role === 'assistant')
    .slice(-2)
    .map((m) => m.content.split('\n')[0].slice(0, 140))
    .join(' | ');

  // Security check: warn immediately if user pastes sensitive credentials
  if (containsSensitiveCredentials(text)) {
    return {
      reply: pick(
        lang,
        'For your safety, please NEVER share your password, OTP, UPI PIN, or card details here. I only need your issue description or reference number (like Student ID, School ID, or UTR).',
        'आपकी सुरक्षा के लिए कृपया अपना पासवर्ड, OTP, UPI PIN या कार्ड विवरण यहाँ कभी साझा न करें। मुझे केवल आपकी समस्या का विवरण या रेफरेंस नंबर चाहिए।',
        'Aapki security ke liye kripya password, OTP, UPI PIN ya card details kabhi share mat karein. Sirf apna issue ya reference number (Student ID / UTR) batayein.'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'TECHNICAL',
      priority: 'LOW',
      links: [{ label: 'Data Protection Policy', href: '/data-protection' }],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // ===== MANDATORY 3-STEP INTAKE STATE MACHINE =====
  if (intake.stage === 'CONFIRM_PREFILLED') {
    const low = text.toLowerCase();
    if (/^(yes|yeah|yep|correct|haan|han|ha|ok|okay|confirm|sahi hai|सही है|हाँ|हां|theek hai|thik hai)/.test(low)) {
      if (intake.name && intake.email && intake.phone && isValidIndianMobile(intake.phone)) {
        intake.stage = 'READY';
        return {
          reply: buildReadyPrompt(intake.name),
          language: lang,
          intake,
          context: ctx,
          category: 'GENERAL',
          priority: 'LOW',
          links: [],
          shouldEscalate: false,
          summary: baseSummary,
          troubleshootingSteps,
        };
      }
      if (!intake.name) {
        intake.stage = 'ASK_NAME';
        return {
          reply: ASK_NAME_PROMPT,
          language: lang,
          intake,
          context: ctx,
          category: 'GENERAL',
          priority: 'LOW',
          links: [],
          shouldEscalate: false,
          summary: baseSummary,
          troubleshootingSteps,
        };
      }
      if (!intake.email || !isValidEmail(intake.email)) {
        intake.stage = 'ASK_EMAIL';
        return {
          reply: ASK_EMAIL_PROMPT,
          language: lang,
          intake,
          context: ctx,
          category: 'GENERAL',
          priority: 'LOW',
          links: [],
          shouldEscalate: false,
          summary: baseSummary,
          troubleshootingSteps,
        };
      }
      intake.stage = 'ASK_MOBILE';
      return {
        reply: ASK_MOBILE_PROMPT,
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    // User wants to update prefilled details — check if they already gave email/phone/name
    const maybeEmail = extractEmail(text);
    const maybePhone = extractIndianMobile(text);
    if (maybeEmail) intake.email = maybeEmail;
    if (maybePhone) intake.phone = maybePhone;
    if (!maybeEmail && !maybePhone && /^(no|nahi|update|change|wrong|galat|edit)/.test(low)) {
      intake.stage = 'ASK_NAME';
      return {
        reply: `No problem! Let's update your details. ${ASK_NAME_PROMPT}`,
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    if (intake.name && intake.email && intake.phone && isValidIndianMobile(intake.phone)) {
      intake.stage = 'READY';
      return {
        reply: buildReadyPrompt(intake.name),
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    return {
      reply: 'Please reply "Yes" to confirm your prefilled details, or tell me your corrected full name.',
      language: lang,
      intake,
      context: ctx,
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  if (intake.stage === 'ASK_NAME') {
    const validName = cleanFullName(text);
    if (!validName) {
      return {
        reply: `Your full name is required before we proceed so our team can assist you properly. ${ASK_NAME_PROMPT}`,
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    intake.name = validName;
    intake.stage = 'ASK_EMAIL';
    return {
      reply: ASK_EMAIL_PROMPT,
      language: lang,
      intake,
      context: ctx,
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  if (intake.stage === 'ASK_EMAIL') {
    const validEmail = extractEmail(text);
    if (!validEmail) {
      return {
        reply: 'Please enter a valid email address (for example, name@example.com) so we can contact you if further assistance is required.',
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    intake.email = validEmail;
    intake.stage = 'ASK_MOBILE';
    return {
      reply: ASK_MOBILE_PROMPT,
      language: lang,
      intake,
      context: ctx,
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  if (intake.stage === 'ASK_MOBILE') {
    const validPhone = extractIndianMobile(text);
    if (!validPhone) {
      return {
        reply: 'Please enter a valid 10-digit Indian mobile number (with optional +91 country code, e.g. +91 9876543210).',
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    intake.phone = validPhone;
    intake.stage = 'READY';
    return {
      reply: buildReadyPrompt(intake.name || 'there'),
      language: lang,
      intake,
      context: ctx,
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // ===== ALLOW UPDATING DETAILS IN READY STATE =====
  const q = text.toLowerCase();
  if (/(change my email|update email|wrong email|email galat)/.test(q)) {
    const newEmail = extractEmail(text);
    if (newEmail) {
      intake.email = newEmail;
      return {
        reply: `Updated! Your email address is now recorded as ${newEmail}. How can I continue helping with your issue?`,
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    intake.stage = 'ASK_EMAIL';
    return {
      reply: 'Sure! Please share your corrected email address.',
      language: lang,
      intake,
      context: ctx,
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  if (/(change my mobile|update mobile|wrong number|change phone|mobile galat)/.test(q)) {
    const newPhone = extractIndianMobile(text);
    if (newPhone) {
      intake.phone = newPhone;
      return {
        reply: `Updated! Your mobile number is now recorded as ${newPhone}. How can I continue helping with your issue?`,
        language: lang,
        intake,
        context: ctx,
        category: 'GENERAL',
        priority: 'LOW',
        links: [],
        shouldEscalate: false,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    intake.stage = 'ASK_MOBILE';
    return {
      reply: 'Sure! Please share your corrected 10-digit mobile number.',
      language: lang,
      intake,
      context: ctx,
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // ===== STAGE: READY — INTELLIGENT PROBLEM UNDERSTANDING & RESOLUTION =====
  if (isResolvedConfirmation(text)) {
    return {
      reply: pick(
        lang,
        `Thank you, ${intake.name || ''}! I'm glad your issue has been resolved. If you need any help in the future, feel free to reach out to THE IMPERIAL EXPRESS Support.`,
        `धन्यवाद, ${intake.name || ''}! खुशी हुई कि आपकी समस्या का समाधान हो गया। भविष्य में किसी भी सहायता के लिए आप हमसे कभी भी संपर्क कर सकते हैं।`,
        `Dhanyavaad, ${intake.name || ''}! Khushi hui ki aapki problem solve ho gayi. Aage kabhi bhi help chahiye ho to THE IMPERIAL EXPRESS Support par zaroor message karein.`
      ),
      language: lang,
      intake,
      context: { ...ctx, activeTopic: null, followUpSent: false },
      category: 'GENERAL',
      priority: 'LOW',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  const detected = detectCategory(text);
  const codes = extractCodes(text);
  if (codes.ref) ctx.lastRef = codes.ref;
  if (codes.studentCode) ctx.studentCode = codes.studentCode;
  if (codes.schoolCode) ctx.schoolCode = codes.schoolCode;

  // Immediate human escalation / dissatisfaction → AUTO-CREATE ticket using already-collected details!
  const escReason = isEscalationRequest(text);
  if (escReason) {
    return {
      reply: pick(
        lang,
        `I understand your issue is still unresolved, ${intake.name || ''}. I apologise for the inconvenience. I am creating a support ticket right now using the details you already shared (${intake.email}, ${intake.phone}) so our support team can assist you personally.\n\n${SLA_MESSAGE}`,
        `मैं समझ गया, ${intake.name || ''}। आपकी समस्या अभी हल नहीं हुई है, इसके लिए खेद है। मैं आपके पहले से दिए गए विवरण (${intake.email}, ${intake.phone}) का उपयोग करके अभी एक सपोर्ट टिकट बना रहा हूँ।\n\n${SLA_MESSAGE}`,
        `Main samajh gaya, ${intake.name || ''}. Problem abhi solve nahi hui hai, iske liye maafi chahta hoon. Main aapki already di hui details (${intake.email}, ${intake.phone}) se abhi support ticket bana raha hoon taaki hamari team personally help kare.\n\n${SLA_MESSAGE}`
      ),
      language: lang,
      intake,
      context: ctx,
      category: ctx.activeTopic || detected.category,
      subcategory: detected.subcategory,
      priority: detected.priority === 'LOW' ? 'MEDIUM' : detected.priority,
      links: [{ label: 'Contact Support', href: '/contact' }],
      shouldEscalate: true,
      autoCreateTicket: true,
      escalationReason: escReason,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // ===== REAL VERIFIED DB CONTEXT LOOKUPS (Strictly auth-scoped — NEVER leaks others' data!) =====
  let verifiedContext = '';
  let actionPerformed: string | undefined;

  if (codes.ticketNo && params.sessionUser) {
    const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(params.sessionUser.role);
    const t = await prisma.supportTicket.findFirst({
      where: isAdmin ? { ticketNumber: codes.ticketNo } : { ticketNumber: codes.ticketNo, userId: params.sessionUser.userId },
      select: { ticketNumber: true, subject: true, status: true, createdAt: true },
    }).catch(() => null);
    if (t) {
      verifiedContext += `Ticket ${t.ticketNumber}: "${t.subject}", Status: ${TICKET_STATUS_LABELS[t.status] || t.status}, Created: ${formatDate(t.createdAt)}.\n`;
      actionPerformed = `Checked ticket ${t.ticketNumber}`;
    } else {
      verifiedContext += `Ticket ${codes.ticketNo} was not found under this signed-in account.\n`;
      actionPerformed = 'Checked authenticated ticket records';
    }
  }

  if (codes.ref && params.sessionUser) {
    const payment = await prisma.payment.findFirst({
      where: {
        OR: [{ transactionRef: codes.ref }, { orderRef: codes.ref }, { batchRef: codes.ref }],
        registration: { student: { userId: params.sessionUser.userId } },
      },
      select: { orderRef: true, amount: true, status: true, paymentMode: true, createdAt: true },
    }).catch(() => null);
    if (payment) {
      verifiedContext += `Verified Payment ${codes.ref}: Order ${payment.orderRef}, Mode ${payment.paymentMode}, Amount ${formatCurrency(payment.amount)}, Status ${payment.status} (${formatDate(payment.createdAt)}).\n`;
      actionPerformed = `Verified payment ${codes.ref}`;
    } else {
      verifiedContext += `Payment reference ${codes.ref} did NOT match any confirmed transaction under this signed-in account. Manual verification is required.\n`;
      actionPerformed = `Checked payment reference ${codes.ref}`;
    }
  }

  // ===== REAL LLM CALL (If GEMINI_API_KEY / OPENAI_API_KEY is configured on server) =====
  let kbSnippets = '';
  const faqKeywords = q.replace(/[^\w\u0900-\u097F\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  if (faqKeywords.length > 0) {
    const matchedFaqs = OFFICIAL_FAQS.map((f) => {
      const hay = `${f.question} ${getFaqPlainText(f)}`.toLowerCase();
      const score = faqKeywords.reduce((s, w) => s + (hay.includes(w) ? (f.question.toLowerCase().includes(w) ? 2 : 1) : 0), 0);
      return { f, score };
    })
      .filter((x) => x.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    kbSnippets = matchedFaqs.map((m) => `Q: ${m.f.question}\nA: ${getFaqPlainText(m.f)}`).join('\n\n');
  }

  const openAiRes = await runOpenAiResponsesAgent({
    message: text,
    history: params.history,
    intake,
    verifiedContext,
    kbSnippets,
    lang,
    sessionUser: params.sessionUser,
  });
  if (openAiRes.ok) {
    return {
      reply: openAiRes.text,
      language: lang,
      intake,
      context: { ...ctx, activeTopic: detected.category },
      category: detected.category,
      subcategory: detected.subcategory,
      priority: detected.priority,
      links: [],
      showSatisfactionPrompt: true,
      shouldEscalate: detected.priority === 'HIGH',
      escalationReason: detected.priority === 'HIGH' ? `High-priority issue (${detected.subcategory})` : undefined,
      actionPerformed: openAiRes.toolCalls.length
        ? `OpenAI ${openAiRes.model} + tools: ${openAiRes.toolCalls.join(', ')}`
        : actionPerformed || `OpenAI Responses API (${openAiRes.model})`,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  const llmText = await callRealLlmIfConfigured({
    message: text,
    history: params.history,
    intake,
    verifiedContext,
    kbSnippets,
    lang,
  });
  if (llmText) {
    return {
      reply: llmText,
      language: lang,
      intake,
      context: { ...ctx, activeTopic: detected.category },
      category: detected.category,
      subcategory: detected.subcategory,
      priority: detected.priority,
      links: [],
      showSatisfactionPrompt: true,
      shouldEscalate: detected.priority === 'HIGH',
      escalationReason: detected.priority === 'HIGH' ? `High-priority issue (${detected.subcategory})` : undefined,
      actionPerformed: actionPerformed || 'Real AI conversational response',
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // ===== CONTEXT-AWARE CONVERSATIONAL ENGINE (NO generic FAQ dumps! Understands multi-turn replies!) =====

  // Handle Follow-Up Turn: Payment reference submitted after asking for UTR
  if ((ctx.activeTopic === 'PAYMENT_DEDUCTED' || detected.category === 'PAYMENT_FEE') && codes.ref) {
    if (verifiedContext && params.sessionUser) {
      return {
        reply: `${verifiedContext}\n${
          verifiedContext.includes('did NOT match')
            ? pick(
                lang,
                `Since ${codes.ref} is not confirmed automatically under your account, our finance team needs to verify it manually. I am ready to create a priority support ticket with reference ${codes.ref} right now.\n\n${SLA_MESSAGE}`,
                `चूंकि ${codes.ref} स्वचालित रूप से सत्यापित नहीं हुआ है, हमारी वित्त टीम को इसकी मैन्युअल जाँच करनी होगी। मैं अभी ${codes.ref} के साथ प्राथमिकता सपोर्ट टिकट बना रहा हूँ।\n\n${SLA_MESSAGE}`,
                `Kyunki ${codes.ref} auto-confirm nahi hua hai, hamari finance team isey manually verify karegi. Main abhi ${codes.ref} ke saath priority support ticket bana deta hoon.\n\n${SLA_MESSAGE}`
              )
            : pick(
                lang,
                'Was your issue resolved successfully?',
                'क्या आपकी समस्या का समाधान हो गया है?',
                'Kya aapki samasya ka samadhan ho gaya hai?'
              )
        }`,
        language: lang,
        intake,
        context: ctx,
        category: 'PAYMENT_FEE',
        subcategory: 'Amount Deducted / Pending',
        priority: 'HIGH',
        links: [{ label: 'Refund Policy', href: '/refund-policy' }],
        showSatisfactionPrompt: !verifiedContext.includes('did NOT match'),
        shouldEscalate: verifiedContext.includes('did NOT match'),
        autoCreateTicket: verifiedContext.includes('did NOT match'),
        escalationReason: `Manual payment verification requested for reference ${codes.ref}.`,
        actionPerformed,
        summary: baseSummary,
        troubleshootingSteps,
      };
    }
    return {
      reply: pick(
        lang,
        `Thank you for sharing transaction reference ${codes.ref}. Because I cannot directly inspect bank/gateway records for an unauthenticated session, I am creating a priority support ticket with reference ${codes.ref} so our finance team can verify your payment and confirm your registration.\n\n${SLA_MESSAGE}`,
        `ट्रांज़ैक्शन रेफरेंस ${codes.ref} साझा करने के लिए धन्यवाद। मैं बिना लॉगिन के सीधे बैंक/गेटवे रिकॉर्ड नहीं देख सकता, इसलिए मैं अभी ${codes.ref} के साथ प्राथमिकता सपोर्ट टिकट बना रहा हूँ ताकि हमारी टीम भुगतान सत्यापित कर सके।\n\n${SLA_MESSAGE}`,
        `Transaction reference ${codes.ref} dene ke liye dhanyavaad. Login ke bina main directly bank/gateway record verify nahi kar sakta, isliye main abhi ${codes.ref} ke saath priority support ticket bana raha hoon taaki hamari team manually verify kar sake.\n\n${SLA_MESSAGE}`
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'PAYMENT_FEE',
      subcategory: 'Amount Deducted / Pending',
      priority: 'HIGH',
      links: [{ label: 'Refund Policy', href: '/refund-policy' }],
      shouldEscalate: true,
      autoCreateTicket: true,
      escalationReason: `Manual payment verification needed for reference ${codes.ref}.`,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // Handle Follow-Up Turn: School ID + Student ID given for School Logo Missing on Certificate
  if (ctx.activeTopic === 'LOGO_ON_CERT' && (codes.schoolCode || codes.studentCode)) {
    return {
      reply: pick(
        lang,
        `Thank you! I have noted ${codes.schoolCode ? `School ID: ${codes.schoolCode}` : ''}${codes.schoolCode && codes.studentCode ? ' and ' : ''}${codes.studentCode ? `Student ID: ${codes.studentCode}` : ''}. Because official certificate branding must be verified manually by our team, I am creating a high-priority support ticket right now so they can check the school logo mapping.\n\n${SLA_MESSAGE}`,
        `धन्यवाद! मैंने ${codes.schoolCode ? `School ID: ${codes.schoolCode}` : ''}${codes.schoolCode && codes.studentCode ? ' और ' : ''}${codes.studentCode ? `Student ID: ${codes.studentCode}` : ''} नोट कर लिया है। प्रमाण-पत्र लोगो मैपिंग की मैन्युअल जाँच के लिए मैं अभी उच्च-प्राथमिकता सपोर्ट टिकट बना रहा हूँ।\n\n${SLA_MESSAGE}`,
        `Dhanyavaad! Maine ${codes.schoolCode ? `School ID: ${codes.schoolCode}` : ''}${codes.schoolCode && codes.studentCode ? ' aur ' : ''}${codes.studentCode ? `Student ID: ${codes.studentCode}` : ''} note kar liya hai. Official certificate logo mapping ke verification ke liye main abhi high-priority support ticket bana raha hoon.\n\n${SLA_MESSAGE}`
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'RESULTS_CERTIFICATES',
      subcategory: 'School Logo Missing',
      priority: 'HIGH',
      links: [{ label: 'Verify Certificate', href: '/verify' }],
      shouldEscalate: true,
      autoCreateTicket: true,
      escalationReason: `School logo mapping check needed (${codes.schoolCode || 'no School ID'}, ${codes.studentCode || 'no Student ID'}).`,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // Handle Follow-Up Turn: Login branch (wrong password vs OTP)
  if (ctx.activeTopic === 'LOGIN_ISSUE' && /(password|incorrect|wrong|galat|bhool|forgot)/.test(q)) {
    ctx.followUpSent = true;
    return {
      reply: pick(
        lang,
        'For an incorrect password:\n1. Open the Forgot Password page and enter your registered email or mobile number.\n2. Reset using the link/OTP sent to you.\n3. Log in again with the new password.\n\nDid that resolve your login issue?',
        'गलत पासवर्ड की समस्या के लिए:\n1. Forgot Password पेज खोलकर अपना पंजीकृत ईमेल या मोबाइल नंबर दर्ज करें।\n2. प्राप्त लिंक/OTP से नया पासवर्ड सेट करें।\n3. नए पासवर्ड से दोबारा लॉगिन करें।\n\nक्या आपकी समस्या का समाधान हो गया है?',
        'Incorrect password ke liye:\n1. Forgot Password page open karke apna registered email ya mobile daalein.\n2. Link/OTP se naya password set karein.\n3. Naye password se dobara login karein.\n\nKya aapki problem solve ho gayi?'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'TECHNICAL',
      subcategory: 'Password Issue',
      priority: 'MEDIUM',
      links: [{ label: 'Forgot Password', href: '/forgot-password' }, { label: 'Login Page', href: '/login' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  if (ctx.activeTopic === 'LOGIN_ISSUE' && /(otp)/.test(q)) {
    ctx.followUpSent = true;
    return {
      reply: pick(
        lang,
        'If OTP is not arriving:\n1. Wait 60 seconds and check your mobile network and Email Spam/Promotions folder.\n2. Confirm you are entering your registered mobile number (OTP is only sent to registered accounts).\n3. Try requesting a resend once.\n\nIf it still does not arrive, click "No, I Still Need Help" below and I will create a support ticket immediately.',
        'यदि OTP नहीं आ रहा है:\n1. 60 सेकंड प्रतीक्षा करें और नेटवर्क व ईमेल का Spam फ़ोल्डर जाँचें।\n2. सुनिश्चित करें कि आपका मोबाइल नंबर पहले से पंजीकृत है।\n3. एक बार पुनः Resend करें।\n\nयदि फिर भी OTP न आए तो नीचे "No, I Still Need Help" चुनें।',
        'Agar OTP nahi aa raha:\n1. 60 seconds wait karein aur network + Email Spam folder check karein.\n2. Confirm karein ki number registered hai.\n3. Ek baar Resend try karein.\n\nPhir bhi na aaye to niche "No, I Still Need Help" click karein — main ticket bana dunga.'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'TECHNICAL',
      subcategory: 'OTP Issue',
      priority: 'MEDIUM',
      links: [{ label: 'Login Page', href: '/login' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // Handle Follow-Up Turn: Registration branch (error vs submit button stuck)
  if (ctx.activeTopic === 'REG_STUCK' && /(error|red|message|upload|photo|logo|button|submit|click|stuck|nahi ho raha)/.test(q)) {
    ctx.followUpSent = true;
    return {
      reply: pick(
        lang,
        'Try these quick checks on the registration form:\n1. Scroll up to the Completion Progress Bar — any red pill shows a missing mandatory field (e.g. photo ≤2 MB, school logo ≤3 MB, valid 11-digit UDISE, or policy checkboxes).\n2. Wait for image previews to appear before clicking Submit.\n3. If using a slow connection, refresh once and try Chrome/Edge.\n\nIf it still fails, click "No, I Still Need Help" and I will raise a ticket with your details.',
        'कृपया रजिस्ट्रेशन फ़ॉर्म पर ये जाँच करें:\n1. ऊपर दिए गए Completion Bar में कोई भी लाल बिंदु छूटी हुई अनिवार्य जानकारी दर्शाता है (फ़ोटो ≤2 MB, स्कूल लोगो ≤3 MB, 11-अंकों का UDISE, या पॉलिसी चेकबॉक्स)।\n2. Submit दबाने से पहले इमेज प्रीव्यू लोड होने दें।\n3. ज़रूरत हो तो Chrome/Edge पर दोबारा प्रयास करें।\n\nक्या आपकी समस्या का समाधान हो गया है?',
        'Registration form par ye quick check karein:\n1. Upar Completion Progress Bar me red items check karein (photo ≤2 MB, school logo ≤3 MB, 11-digit UDISE, policy checkboxes).\n2. Submit click karne se pehle image preview load hone dein.\n3. Chrome/Edge me ek baar retry karein.\n\nKya problem solve ho gayi? Agar nahi to "No, I Still Need Help" click karein.'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'STUDENT_REGISTRATION',
      subcategory: 'Registration Issue',
      priority: 'MEDIUM',
      links: [{ label: 'Student Registration', href: '/register/student' }, { label: 'School Registration', href: '/register/school' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // Handle Follow-Up Turn: Website loading branch
  if (ctx.activeTopic === 'WEBSITE_DOWN' && /(poori|puri|entire|whole|all|site|only|sirf|registration|page)/.test(q)) {
    const isSinglePage = /(only|sirf|registration|page|login|result|form)/.test(q);
    ctx.followUpSent = true;
    return {
      reply: isSinglePage
        ? pick(
            lang,
            'Thanks for clarifying! For a single page issue: press Ctrl+Shift+R (hard refresh), clear site cache, or test in an Incognito/private window. If that specific page still fails, click "No, I Still Need Help" so our technical team can inspect it.',
            'स्पष्ट करने के लिए धन्यवाद! किसी एक पेज की समस्या के लिए Hard Refresh (Ctrl+Shift+R) करें, कैश साफ़ करें या Incognito विंडो में खोलकर देखें। यदि फिर भी समस्या रहे तो सपोर्ट टिकट बनाएँ।',
            'Batane ke liye thanks! Sirf ek page par issue ke liye Hard Refresh (Ctrl+Shift+R) karein, cache clear karein ya Incognito window me open karein. Phir bhi na chale to "No, I Still Need Help" click karein.'
          )
        : pick(
            lang,
            'If the entire website is not opening: check your internet connection, try switching between Wi-Fi and mobile data, and test in another browser. If it is still unreachable, click "No, I Still Need Help" so we can log a technical incident right away.',
            'यदि पूरी वेबसाइट नहीं खुल रही है: अपना इंटरनेट कनेक्शन जाँचें, Wi-Fi/मोबाइल डेटा बदलकर देखें और दूसरे ब्राउज़र में प्रयास करें। यदि फिर भी समस्या बनी रहे तो "No, I Still Need Help" चुनें।',
            'Agar poori website open nahi ho rahi: internet connection check karein, Wi-Fi/mobile data switch karein aur doosre browser me try karein. Phir bhi na khule to "No, I Still Need Help" click karein.'
          ),
      language: lang,
      intake,
      context: ctx,
      category: 'TECHNICAL',
      subcategory: 'Website Error',
      priority: 'HIGH',
      links: [],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // Handle Follow-Up Turn: Certificate download branch
  if (ctx.activeTopic === 'CERT_DOWNLOAD' && /(error|button|click|blank|fail|nahi|kaam)/.test(q)) {
    ctx.followUpSent = true;
    return {
      reply: pick(
        lang,
        'For certificate download issues:\n1. Ensure pop-ups/downloads are allowed in your browser.\n2. Confirm you are logged in to your own account (or use the Verify Certificate page).\n3. Try downloading on Chrome/Safari.\n\nIf the PDF still does not download, click "No, I Still Need Help" and I will create a support ticket with your details.',
        'सर्टिफिकेट डाउनलोड समस्या के लिए:\n1. ब्राउज़र में डाउनलोड/पॉप-अप की अनुमति दें।\n2. सुनिश्चित करें कि आप अपने खाते में लॉगिन हैं।\n3. Chrome या Safari पर प्रयास करें।\n\nयदि फिर भी डाउनलोड न हो तो "No, I Still Need Help" चुनें।',
        'Certificate download ke liye:\n1. Browser me pop-ups/downloads allow karein.\n2. Apne account me login confirm karein.\n3. Chrome ya Safari se try karein.\n\nPhir bhi download na ho to "No, I Still Need Help" click karein — main ticket bana dunga.'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'RESULTS_CERTIFICATES',
      subcategory: 'Certificate Download',
      priority: 'MEDIUM',
      links: [{ label: 'Verify Certificate', href: '/verify' }, { label: 'Student Login', href: '/login/student' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // ===== INITIAL SPECIFIC INTENT MATCHING (Matches exact prompt quality!) =====

  // 1. Payment deducted / pending
  if (/(deduct|kat\s*gay|paisa\s*kat|paise\s*kat|payment.*pending|not confirmed|double payment|duplicate payment)/.test(q)) {
    ctx.activeTopic = 'PAYMENT_DEDUCTED';
    return {
      reply: pick(
        lang,
        'I understand—your payment was deducted but registration still shows pending. Please share your payment transaction reference / UTR number so I can help verify the payment status.',
        'समझ गया। आपका payment deduct हो गया है लेकिन registration अभी pending दिख रहा है। कृपया अपना payment transaction reference number बताएं। मैं payment status verify करने में आपकी मदद करता हूँ।',
        'Samajh gaya. Aapka payment deduct ho gaya hai lekin registration abhi pending dikh raha hai. Kripya apna payment transaction reference / UTR number batayein — main verify karne me madad karta hoon.'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'PAYMENT_FEE',
      subcategory: 'Amount Deducted / Pending',
      priority: 'HIGH',
      links: [],
      shouldEscalate: true,
      escalationReason: 'Payment deducted while registration pending.',
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 2. School logo missing on certificate
  if (/logo/.test(q) && /(cert|card|admit|result|mark|missing|nahi aa|nhi aa|wrong|galat)/.test(q)) {
    ctx.activeTopic = 'LOGO_ON_CERT';
    return {
      reply: pick(
        lang,
        'Understood—this looks like a school logo mapping issue. Please share your School ID and the related Student ID so our team can inspect it accurately.',
        'समझ गया। यह school logo mapping से संबंधित समस्या हो सकती है। कृपया अपना School ID और संबंधित Student ID बताएं ताकि समस्या को सही तरीके से जाँचा जा सके।',
        'Samajh gaya. Ye school logo mapping se judi problem ho sakti hai. Kripya apna School ID aur Student ID batayein taaki hum isey sahi tarah check kar sakein.'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'RESULTS_CERTIFICATES',
      subcategory: 'School Logo Missing',
      priority: 'HIGH',
      links: [],
      shouldEscalate: true,
      escalationReason: 'School logo missing or incorrect on official document.',
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 3. Certificate download error
  if (/certificate/.test(q) && /(download|nahi ho|nhi ho|error|fail|open|nahi mil)/.test(q)) {
    ctx.activeTopic = 'CERT_DOWNLOAD';
    return {
      reply: pick(
        lang,
        'I can help with that. Are you seeing an error message while downloading the certificate, or is the download button not responding?',
        'मैं आपकी मदद करता हूँ। क्या आपको certificate download करते समय कोई error दिखाई दे रहा है, या download button काम नहीं कर रहा?',
        'Main aapki madad karta hoon. Kya certificate download karte waqt koi error dikh raha hai, ya download button kaam nahi kar raha?'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'RESULTS_CERTIFICATES',
      subcategory: 'Certificate Download',
      priority: 'MEDIUM',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 4. Registration incomplete / stuck
  if (/(registration|register|form)/.test(q) && /(complete nahi|nahi ho raha|nhi ho raha|error|stuck|submit|fail|dikkat|problem)/.test(q)) {
    ctx.activeTopic = 'REG_STUCK';
    return {
      reply: pick(
        lang,
        'I can help with that. Are you seeing an error message while submitting the registration form, or does nothing happen after clicking Submit?',
        'मैं आपकी मदद करता हूँ। क्या registration form submit करते समय कोई error दिखाई दे रहा है, या Submit button पर click करने के बाद भी registration complete नहीं हो रहा?',
        'Main aapki madad karta hoon. Kya registration form submit karte waqt koi error dikh raha hai, ya Submit click karne ke baad bhi complete nahi ho raha?'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'STUDENT_REGISTRATION',
      subcategory: 'Registration Issue',
      priority: 'MEDIUM',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 5. Login / OTP / Password
  if (/(login|sign in|log in)/.test(q) && /(nahi ho|nhi ho|fail|error|problem|dikkat|unable|can'?t)/.test(q)) {
    ctx.activeTopic = 'LOGIN_ISSUE';
    return {
      reply: pick(
        lang,
        'Are you getting an incorrect password error, or are you not receiving the OTP?',
        'क्या आपको incorrect password का error मिल रहा है या OTP प्राप्त नहीं हो रहा है?',
        'Kya aapko incorrect password ka error aa raha hai, ya OTP nahi mil raha?'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'TECHNICAL',
      subcategory: 'Login Issue',
      priority: 'MEDIUM',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 6. Website not working / loading
  if (/(website|site|portal)/.test(q) && /(nahi chal|nhi chal|not working|down|khul nahi|open nahi|loading|blank)/.test(q)) {
    ctx.activeTopic = 'WEBSITE_DOWN';
    return {
      reply: pick(
        lang,
        'Is the entire website not opening, or is the issue only on a specific page like registration or login?',
        'क्या पूरी website open नहीं हो रही, या केवल registration page में समस्या आ रही है?',
        'Kya poori website open nahi ho rahi, ya sirf kisi specific page (jaise registration) me problem aa rahi hai?'
      ),
      language: lang,
      intake,
      context: ctx,
      category: 'TECHNICAL',
      subcategory: 'Website Error',
      priority: 'HIGH',
      links: [],
      shouldEscalate: false,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 7. Live Exam Fees / Schedule queries
  if (/(fee|fees|cost|price|kitna|kitni)/.test(q)) {
    const exams = await prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      select: { shortTitle: true, title: true, fee: true },
      orderBy: { examDate: 'asc' },
    }).catch(() => []);
    const lines = exams.length
      ? exams.map((e) => `• ${e.shortTitle} (${e.title}): ${formatCurrency(e.fee)}`).join('\n')
      : 'Fees are displayed on the Fees & Registration pages for each published assessment.';
    return {
      reply: `${lines}\n\n${pick(lang, 'Note: Individual student registrations accept online payment only; schools may pay online or record cash via the School Portal.', 'नोट: व्यक्तिगत छात्र पंजीकरण में केवल ऑनलाइन भुगतान स्वीकार्य है।', 'Note: Individual registration me sirf Online Payment hota hai; School Portal se Online ya Cash dono allowed hain.')}`,
      language: lang,
      intake,
      context: { ...ctx, activeTopic: 'PAYMENT_FEE' },
      category: 'PAYMENT_FEE',
      subcategory: 'Fee Clarification',
      priority: 'LOW',
      links: [{ label: 'Registration Fees', href: '/fees' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      actionPerformed: exams.length ? 'Retrieved live published exam fees' : undefined,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  if (/(exam date|schedule|kab hai|last date|deadline)/.test(q)) {
    const exams = await prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      select: { shortTitle: true, examDate: true, examTimeSlot: true, registrationCloseAt: true },
      orderBy: { examDate: 'asc' },
    }).catch(() => []);
    const lines = exams.length
      ? exams.map((e) => `• ${e.shortTitle}: ${formatDate(e.examDate)} (${e.examTimeSlot}) | Last date: ${formatDate(e.registrationCloseAt)}`).join('\n')
      : 'Official examination dates will appear on the Schedule page once published.';
    return {
      reply: lines,
      language: lang,
      intake,
      context: { ...ctx, activeTopic: 'ASSESSMENT_EXAM' },
      category: 'ASSESSMENT_EXAM',
      subcategory: 'Schedule',
      priority: 'LOW',
      links: [{ label: 'Exam Schedule', href: '/schedule' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      actionPerformed: exams.length ? 'Retrieved live exam schedule' : undefined,
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 8. High-relevance Approved Knowledge Base / Official FAQ match ONLY (never random!)
  if (kbSnippets) {
    return {
      reply: kbSnippets.split('\n\n')[0].replace(/^Q:\s*/, '').replace(/\nA:\s*/, '\n\n'),
      language: lang,
      intake,
      context: { ...ctx, activeTopic: detected.category },
      category: detected.category,
      subcategory: detected.subcategory,
      priority: detected.priority,
      links: [{ label: 'View All FAQs', href: '/faq' }],
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      actionPerformed: 'Matched verified official FAQ knowledge',
      summary: baseSummary,
      troubleshootingSteps,
    };
  }

  // 9. Honest, focused clarifying question (ZERO filler, ZERO fake claims!)
  return {
    reply: pick(
      lang,
      `I want to make sure I understand your exact issue, ${intake.name || ''}. Could you share the exact error message you're seeing or which page this is happening on? If you prefer personal assistance, reply "Talk to human" and I will create a support ticket using your recorded details.`,
      `मैं आपकी सटीक समस्या समझना चाहता हूँ, ${intake.name || ''}। कृपया बताएं कि आपको ठीक कौन सा error दिख रहा है या यह किस पेज पर हो रहा है? यदि आप हमारी टीम से सीधे सहायता चाहते हैं तो "Talk to human" लिखें।`,
      `Main aapka exact issue samajhna chahta hoon, ${intake.name || ''}. Kya aap bata sakte hain exact error message kya aa raha hai ya kis page par issue hai? Agar direct team help chahiye to "Talk to human" likh dein — main ticket bana dunga.`
    ),
    language: lang,
    intake,
    context: ctx,
    category: detected.category,
    subcategory: detected.subcategory,
    priority: detected.priority,
    links: [],
    shouldEscalate: true,
    escalationReason: 'Clarification needed or unmatched query.',
    summary: baseSummary,
    troubleshootingSteps,
  };
}
