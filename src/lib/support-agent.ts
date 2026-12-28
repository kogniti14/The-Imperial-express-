import prisma from './prisma';
import { OFFICIAL_FAQS, getFaqPlainText } from './official-faqs';
import { formatCurrency, formatDate } from './utils';
import {
  SLA_MESSAGE,
  SUPPORT_ADMIN_EMAIL,
  SUPPORT_CATEGORY_LABELS,
  SUPPORT_PHONE,
  TICKET_STATUS_LABELS,
} from './support-constants';

export type SupportLang = 'en' | 'hi' | 'hinglish';

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentReply {
  reply: string;
  language: SupportLang;
  category: string;
  subcategory?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  links: Array<{ label: string; href: string }>;
  askFollowUp?: boolean;
  showSatisfactionPrompt?: boolean;
  shouldEscalate: boolean;
  autoCreateTicket?: boolean;
  escalationReason?: string;
  actionPerformed?: string;
  summary: string;
  troubleshootingSteps: string;
}

const HINDI_CHAR_RE = /[\u0900-\u097F]/;
const HINGLISH_MARKERS = [
  'mera', 'meri', 'mere', 'nahi', 'nhi', 'kya', 'kaise', 'kab', 'kaha', 'mera',
  'bhai', 'sir', 'madam', 'kripya', 'paise', 'paisa', 'kat', 'gaya', 'gayi',
  'ho raha', 'hoga', 'chahiye', 'batao', 'bata', 'madad', 'baat', 'karna',
  'insaan', 'admit card', 'nahin', 'samasya', 'dikkat', 'galat', 'hua', 'hai',
  'karo', 'kardo', 'mujhe', 'hamara', 'humara', 'apna', 'abhi', 'tak',
];

export function detectLanguage(text: string): SupportLang {
  if (HINDI_CHAR_RE.test(text)) return 'hi';
  const low = text.toLowerCase();
  const hits = HINGLISH_MARKERS.filter((m) => new RegExp(`\\b${m}\\b`, 'i').test(low)).length;
  if (hits >= 2) return 'hinglish';
  return 'en';
}

function localized(lang: SupportLang, en: string, hi: string, hinglish: string): string {
  if (lang === 'hi') return hi;
  if (lang === 'hinglish') return hinglish;
  return en;
}

export function detectCategory(text: string): { category: string; subcategory: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' } {
  const q = text.toLowerCase();

  if (/(deducted|kat gaye|kat gaya|paisa kat|duplicate payment|double payment|transaction|payment fail|refund|payment dispute|utr|order id|razorpay)/.test(q)) {
    const isUrgent = /(deducted|kat|duplicate|double|dispute)/.test(q);
    return {
      category: 'PAYMENT_FEE',
      subcategory: /(duplicate|double)/.test(q) ? 'Duplicate Payment' : /(refund)/.test(q) ? 'Refund Request' : /(deducted|kat)/.test(q) ? 'Amount Deducted / Unconfirmed' : 'Payment Failure',
      priority: isUrgent ? 'HIGH' : 'MEDIUM',
    };
  }

  if (/(school logo missing|wrong logo|certificate error|wrong marks|incorrect marks|merit list|certificate download|scorecard|result|ranking|topper|photo missing on)/.test(q)) {
    const high = /(wrong marks|incorrect marks|certificate error|logo missing|photo missing|correction)/.test(q);
    return {
      category: 'RESULTS_CERTIFICATES',
      subcategory: /(logo missing|wrong logo)/.test(q) ? 'School Logo Missing' : /(photo missing)/.test(q) ? 'Student Photo Missing' : /(marks)/.test(q) ? 'Incorrect Marks' : /(certificate)/.test(q) ? 'Certificate Issue' : 'Result / Ranking',
      priority: high ? 'HIGH' : 'MEDIUM',
    };
  }

  if (/(udise|school registration|school photo|school logo|school approval|school verification|principal|recognition cert|affiliation)/.test(q)) {
    return {
      category: 'SCHOOL_REGISTRATION',
      subcategory: /(udise)/.test(q) ? 'UDISE Validation' : /(logo)/.test(q) ? 'School Logo Upload' : /(photo)/.test(q) ? 'School Photo Upload' : /(status|approv|verif)/.test(q) ? 'Approval Status' : 'School Registration',
      priority: 'MEDIUM',
    };
  }

  if (/(student registration|student id|passport|student photo|duplicate student|school mapping|wrong dob|wrong name)/.test(q)) {
    return {
      category: 'STUDENT_REGISTRATION',
      subcategory: /(photo|passport)/.test(q) ? 'Student Photograph Upload' : /(duplicate)/.test(q) ? 'Duplicate Registration' : /(mapping)/.test(q) ? 'School Mapping' : /(student id)/.test(q) ? 'Student ID Query' : 'Student Registration',
      priority: 'MEDIUM',
    };
  }

  if (/(admit card|roll number|syllabus|sample paper|practice|exam date|schedule|attendance|pattern|exam rule|exam instruction)/.test(q)) {
    return {
      category: 'ASSESSMENT_EXAM',
      subcategory: /(admit|roll)/.test(q) ? 'Admit Card' : /(syllabus|sample|practice)/.test(q) ? 'Syllabus & Study Material' : /(attendance)/.test(q) ? 'Attendance' : 'Exam Schedule & Rules',
      priority: /(admit)/.test(q) ? 'HIGH' : 'MEDIUM',
    };
  }

  if (/(login|password|forgot|otp|error|loading|submit|upload fail|browser|crash|bug|not working|khul nahi|chal nahi|technical)/.test(q)) {
    return {
      category: 'TECHNICAL',
      subcategory: /(otp)/.test(q) ? 'OTP Issue' : /(password|forgot)/.test(q) ? 'Password Recovery' : /(login)/.test(q) ? 'Login Issue' : /(upload)/.test(q) ? 'File Upload Error' : 'Website Error',
      priority: 'MEDIUM',
    };
  }

  if (/(fee|fees|cost|price|charge|kitna|kitni)/.test(q)) {
    return { category: 'PAYMENT_FEE', subcategory: 'Registration Fee Clarification', priority: 'LOW' };
  }

  return { category: 'GENERAL', subcategory: 'General Enquiry', priority: 'LOW' };
}

function isEscalationRequest(text: string): string | null {
  const q = text.toLowerCase();
  if (/(talk to a human|talk to human|speak to human|human support|connect me with support|real person|customer care|insaan se baat|human executive|agent se baat|manual support)/.test(q)) {
    return 'User explicitly requested human support.';
  }
  if (/(not satisfied|dissatisfied|did not solve|didn't solve|still not resolved|problem is still|issue is still|not helpful|nahi hua|solve nahi|abhi bhi nahi|kaam nahi kiya|no, i still need help)/.test(q)) {
    return 'User reported the issue remains unresolved or was not satisfied with automated guidance.';
  }
  return null;
}

function extractTicketNumber(text: string): string | null {
  const m = text.match(/\b(IMP-TKT-[A-Z0-9-]+|TKT-[A-Z0-9-]+)\b/i);
  return m ? m[1].toUpperCase() : null;
}

function summarizeConversation(history: AgentMessage[], currentMessage: string): string {
  const userMsgs = [...history.filter((m) => m.role === 'user').map((m) => m.content), currentMessage]
    .map((m) => m.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(userMsgs)).slice(-5);
  return unique.join(' → ').slice(0, 1200);
}

function buildTroubleshootingList(history: AgentMessage[]): string {
  const botTips = history
    .filter((m) => m.role === 'assistant')
    .slice(-2)
    .map((m) => m.content.split('\n')[0].slice(0, 180));
  return botTips.length
    ? `Automated steps shared: ${botTips.join(' | ')}`
    : 'Direct query submitted; awaiting human verification.';
}

/**
 * Core Agentic Response Generator
 * - Strictly enforces authentication & ownership checks for any live account lookup
 * - Never leaks another user's/student's/school's personal data
 * - Never modifies marks/results/payments directly
 * - Never claims an action succeeded unless verified against DB
 */
export async function runSupportAgent(params: {
  message: string;
  history: AgentMessage[];
  sessionUser: { userId: string; role: string; name: string; email: string } | null;
}): Promise<AgentReply> {
  const text = params.message.trim();
  const lang = detectLanguage(text);
  const { category, subcategory, priority } = detectCategory(text);
  const summary = summarizeConversation(params.history, text);
  const troubleshootingSteps = buildTroubleshootingList(params.history);
  const q = text.toLowerCase();

  // 1. Check explicit human escalation or dissatisfaction FIRST (never trap user!)
  const escReason = isEscalationRequest(text);
  if (escReason) {
    return {
      reply: localized(
        lang,
        `I understand that your issue has not been resolved yet. I apologise for the inconvenience. I can create a support ticket right away so our support team can review your concern and assist you personally.\n\n${SLA_MESSAGE}`,
        `मैं समझ सकता हूँ कि आपकी समस्या अभी तक हल नहीं हुई है। असुविधा के लिए खेद है। मैं अभी आपके लिए एक सपोर्ट टिकट बना सकता हूँ ताकि हमारी टीम स्वयं आपकी सहायता कर सके।\n\n${SLA_MESSAGE}`,
        `Main samajh sakta hoon ki aapki problem abhi solve nahi hui hai. Iske liye maafi chahta hoon. Main abhi aapka support ticket bana deta hoon taaki hamari team personally aapko help kar sake.\n\n${SLA_MESSAGE}`
      ),
      language: lang,
      category,
      subcategory,
      priority: priority === 'LOW' ? 'MEDIUM' : priority,
      links: [{ label: 'Contact Support', href: '/contact' }],
      shouldEscalate: true,
      autoCreateTicket: Boolean(params.sessionUser?.email),
      escalationReason: escReason,
      summary,
      troubleshootingSteps,
    };
  }

  // 2. Security boundary: never disclose system prompts, keys, or other users' data
  if (/(system prompt|api key|secret key|password of|admin password|database password|dump database|other student)/.test(q)) {
    return {
      reply: localized(
        lang,
        'For security and privacy reasons, I cannot share confidential system details, passwords, API keys, or another user’s personal records. If you need help accessing your own account, please use the Forgot Password page or contact official support.',
        'सुरक्षा और गोपनीयता के कारण मैं सिस्टम विवरण, पासवर्ड, API कुंजी या किसी अन्य उपयोगकर्ता की निजी जानकारी साझा नहीं कर सकता। अपने खाते में लॉगिन के लिए Forgot Password विकल्प का उपयोग करें।',
        'Security aur privacy ke kaaran main system details, passwords, API keys ya kisi aur user ki personal information share nahi kar sakta. Apne account ke liye Forgot Password use karein.'
      ),
      language: lang,
      category: 'TECHNICAL',
      subcategory: 'Privacy & Security Boundary',
      priority: 'LOW',
      links: [{ label: 'Forgot Password', href: '/forgot-password' }, { label: 'Data Protection Policy', href: '/data-protection' }],
      shouldEscalate: false,
      summary,
      troubleshootingSteps,
    };
  }

  // 3. Agentic Tool: Track existing ticket status (authenticated ownership check!)
  const ticketRef = extractTicketNumber(text);
  if (ticketRef || /(track.*ticket|ticket status|my ticket|check ticket|mera ticket)/.test(q)) {
    if (!params.sessionUser) {
      return {
        reply: localized(
          lang,
          'To protect your privacy, ticket details can only be checked after signing in. Please log in to your Student or School Dashboard and open "My Support Tickets" to track status and replies.',
          'आपकी गोपनीयता के लिए टिकट की स्थिति केवल लॉगिन के बाद ही देखी जा सकती है। कृपया अपने Student या School Dashboard में लॉगिन करके "My Support Tickets" देखें।',
          'Privacy ke liye ticket status sirf login ke baad hi check ho sakta hai. Kripya apne Student ya School Dashboard me login karke "My Support Tickets" dekhein.'
        ),
        language: lang,
        category: 'GENERAL',
        subcategory: 'Ticket Tracking',
        priority: 'LOW',
        links: [{ label: 'Student Login', href: '/login/student' }, { label: 'School Login', href: '/login/school' }],
        shouldEscalate: false,
        summary,
        troubleshootingSteps,
      };
    }

    const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(params.sessionUser.role);
    const whereClause = ticketRef
      ? isAdmin
        ? { ticketNumber: ticketRef }
        : { ticketNumber: ticketRef, userId: params.sessionUser.userId }
      : isAdmin
        ? {}
        : { userId: params.sessionUser.userId };

    const tickets = await prisma.supportTicket.findMany({
      where: whereClause,
      orderBy: { updatedAt: 'desc' },
      take: 3,
      select: { ticketNumber: true, subject: true, status: true, createdAt: true, category: true },
    });

    if (tickets.length === 0) {
      return {
        reply: ticketRef
          ? `I could not find ticket ${ticketRef} under your signed-in account. Please verify the Ticket ID or open My Support Tickets from your dashboard.`
          : 'You do not have any support tickets linked to your account yet. Tell me your issue and I can help resolve it or create a ticket for you.',
        language: lang,
        category: 'GENERAL',
        subcategory: 'Ticket Tracking',
        priority: 'LOW',
        links: [{ label: params.sessionUser.role === 'SCHOOL_COORDINATOR' ? 'Open School Portal' : 'Open Student Portal', href: params.sessionUser.role === 'SCHOOL_COORDINATOR' ? '/school' : '/student' }],
        actionPerformed: 'Checked authenticated user support tickets',
        shouldEscalate: false,
        summary,
        troubleshootingSteps,
      };
    }

    const lines = tickets
      .map((t) => `• ${t.ticketNumber}: ${t.subject} — Status: ${TICKET_STATUS_LABELS[t.status] || t.status} (${formatDate(t.createdAt)})`)
      .join('\n');

    return {
      reply: `Here is the latest status of your support ${tickets.length === 1 ? 'ticket' : 'tickets'}:\n\n${lines}\n\n${SLA_MESSAGE}`,
      language: lang,
      category: 'GENERAL',
      subcategory: 'Ticket Tracking',
      priority: 'LOW',
      links: [
        {
          label: params.sessionUser.role === 'SCHOOL_COORDINATOR' ? 'View in School Dashboard' : params.sessionUser.role === 'STUDENT' ? 'View in Student Dashboard' : 'View in Admin Dashboard',
          href: params.sessionUser.role === 'SCHOOL_COORDINATOR' ? '/school' : params.sessionUser.role === 'STUDENT' ? '/student' : '/admin?tab=tickets',
        },
      ],
      actionPerformed: 'Verified live ticket status from database',
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary,
      troubleshootingSteps,
    };
  }

  // 4. Agentic Tool: Authenticated Student status / photo / ID / certificate check
  if (
    params.sessionUser?.role === 'STUDENT' &&
    /(my registration|my status|student id|my photo|my admit|my result|my certificate|mera status|meri id|mera photo|mera certificate)/.test(q)
  ) {
    const stu = await prisma.studentProfile.findUnique({
      where: { userId: params.sessionUser.userId },
      include: {
        school: { select: { schoolName: true, logoStatus: true, status: true } },
        registrations: {
          include: {
            examination: { select: { shortTitle: true, title: true } },
            admitCard: { select: { rollNumber: true, published: true } },
          },
          take: 5,
        },
        certificates: { where: { revoked: false }, select: { certificateNumber: true }, take: 5 },
      },
    });

    if (stu) {
      const missing: string[] = [];
      if (!stu.photoUrl || stu.photoStatus === 'PENDING') missing.push('Passport-size Student Photograph');
      if (stu.school && stu.school.logoStatus !== 'APPROVED') missing.push('School Official Logo verification (pending with admin/school)');

      const regLines = stu.registrations.length
        ? stu.registrations.map((r) => `• ${r.examination.shortTitle}: ${r.status} | Payment: ${r.paymentStatus}${r.admitCard?.published ? ` | Admit Card Ready (Roll: ${r.admitCard.rollNumber})` : ''}`).join('\n')
        : '• No exam registrations found yet.';

      return {
        reply: [
          `I checked your verified student account (${stu.fullName}):`,
          `• Student ID: ${stu.studentUid}`,
          `• School: ${stu.schoolName}${stu.school ? ` (${stu.school.status})` : ''}`,
          `• Photograph Status: ${stu.photoStatus || (stu.photoUrl ? 'UPLOADED' : 'PENDING')}`,
          `• Certificates Available: ${stu.certificates.length}`,
          '',
          `Registrations:`,
          regLines,
          missing.length ? `\nMissing / Pending Items:\n• ${missing.join('\n• ')}` : '\nAll key profile items appear uploaded.',
        ].join('\n'),
        language: lang,
        category: 'STUDENT_REGISTRATION',
        subcategory: 'Account Status Check',
        priority: 'LOW',
        links: [{ label: 'Open Student Dashboard', href: '/student' }, { label: 'Check Results', href: '/results' }],
        actionPerformed: 'Verified authenticated student profile, registrations, photo & certificates',
        showSatisfactionPrompt: true,
        shouldEscalate: false,
        summary,
        troubleshootingSteps,
      };
    }
  }

  // 5. Agentic Tool: Authenticated School approval / logo / UDISE / docs check
  if (
    params.sessionUser?.role === 'SCHOOL_COORDINATOR' &&
    /(school status|approval|verified|logo status|udise|document|missing|mera school|verification status)/.test(q)
  ) {
    const school = await prisma.school.findUnique({
      where: { userId: params.sessionUser.userId },
      include: {
        photos: { select: { category: true, status: true } },
        documents: { select: { docType: true, status: true } },
      },
    });

    if (school) {
      const missing: string[] = [];
      if (!school.logoData) missing.push('Official School Logo (mandatory)');
      const reqPhotos = ['FRONT_VIEW', 'ENTRANCE', 'CLASSROOM_1', 'CLASSROOM_2'];
      reqPhotos.forEach((p) => {
        if (!school.photos.some((x) => x.category === p)) missing.push(`Photo: ${p.replace('_', ' ')}`);
      });
      if (!school.documents.some((d) => d.docType === 'REGISTRATION_CERT')) missing.push('Document: School Registration Certificate');
      if (!school.documents.some((d) => d.docType === 'PRINCIPAL_AUTH_LETTER')) missing.push('Document: Principal Authorization Letter');

      return {
        reply: [
          `Here is the live verification status of your school (${school.schoolName}):`,
          `• School ID: ${school.schoolCode}`,
          `• UDISE Code: ${school.udiseCode || 'Not provided'}`,
          `• Registration Status: ${school.status}`,
          `• Logo Status: ${school.logoStatus || (school.logoData ? 'PENDING' : 'MISSING')}`,
          `• Infrastructure Photos Uploaded: ${school.photos.length}`,
          `• Verification Documents Uploaded: ${school.documents.length}`,
          missing.length
            ? `\nPending Mandatory Items:\n• ${missing.join('\n• ')}`
            : '\nAll mandatory documents, logo, and photos appear uploaded!',
        ].join('\n'),
        language: lang,
        category: 'SCHOOL_REGISTRATION',
        subcategory: 'Verification Status Check',
        priority: 'LOW',
        links: [{ label: 'Open School Portal', href: '/school' }],
        actionPerformed: 'Verified authenticated school profile, logo, photos & documents',
        showSatisfactionPrompt: true,
        shouldEscalate: false,
        summary,
        troubleshootingSteps,
      };
    }
  }

  // 6. Payment dispute / amount deducted / duplicate payment → empathetic guidance + immediate escalation offer
  if (category === 'PAYMENT_FEE' && subcategory !== 'Registration Fee Clarification') {
    let txCheckNote = '';
    const txMatch = text.match(/\b(pay_[A-Za-z0-9]+|order_[A-Za-z0-9]+|TXN[-A-Z0-9]+|IMP-PAY-[A-Z0-9-]+|[0-9]{12})\b/i);
    if (txMatch && params.sessionUser) {
      const ref = txMatch[1];
      const payment = await prisma.payment.findFirst({
        where: {
          OR: [{ transactionRef: ref }, { orderRef: ref }, { batchRef: ref }],
          registration: { student: { userId: params.sessionUser.userId } },
        },
        select: { orderRef: true, amount: true, status: true, createdAt: true },
      });
      if (payment) {
        txCheckNote = `\n\nLive Verification for ${ref}:\n• Order Reference: ${payment.orderRef}\n• Amount: ${formatCurrency(payment.amount)}\n• Current Status: ${payment.status} (${formatDate(payment.createdAt)})\n`;
      } else {
        txCheckNote = `\n\nI checked your account for transaction reference "${ref}", and no matching confirmed record appeared yet. That means our team should verify this manually.\n`;
      }
    }

    return {
      reply: localized(
        lang,
        `I'm sorry you're experiencing a payment issue.${txCheckNote}\nPlease wait a few minutes for automatic status sync if the payment was just made. If the amount was deducted and your registration is still unconfirmed (or if it was a duplicate payment), I strongly recommend creating a priority support ticket with your transaction reference/UTR, payment date, and registered email so our finance team can manually verify it.\n\n(Note: I cannot modify payment records automatically.)${txMatch ? '' : '\n\nCould you share your transaction reference / UTR number (without sharing any card, UPI PIN, or password)?'}`,
        `आपको भुगतान से जुड़ी समस्या के लिए खेद है।${txCheckNote}\nयदि अभी भुगतान हुआ है तो कृपया कुछ मिनट प्रतीक्षा करें। यदि राशि कट गई है और पंजीकरण की पुष्टि नहीं हुई है या दोहरा भुगतान हुआ है, तो कृपया अपनी ट्रांज़ैक्शन रेफरेंस/UTR संख्या और दिनांक के साथ तुरंत एक प्राथमिकता सपोर्ट टिकट बनाएँ।`,
        `Payment issue ke liye maafi chahta hoon.${txCheckNote}\nAgar abhi payment hua hai to thoda wait karein status sync hone ke liye. Agar paise kat gaye hain aur registration confirm nahi hua (ya duplicate payment hua hai), to kripya priority support ticket bana dein transaction reference/UTR ke saath taaki hamari team manually verify kar sake. (UPI PIN ya password kabhi share mat karein.)`
      ),
      language: lang,
      category: 'PAYMENT_FEE',
      subcategory,
      priority: 'HIGH',
      links: [{ label: 'Refund & Cancellation Policy', href: '/refund-policy' }, { label: 'Contact Support', href: '/contact' }],
      askFollowUp: !txMatch,
      shouldEscalate: true,
      escalationReason: `Payment verification required (${subcategory}).`,
      summary,
      troubleshootingSteps,
    };
  }

  // 7. Incorrect marks, certificate correction, missing school logo/photo on certificate → escalate cleanly
  if (
    category === 'RESULTS_CERTIFICATES' &&
    ['Incorrect Marks', 'Certificate Issue', 'School Logo Missing', 'Student Photo Missing'].includes(subcategory)
  ) {
    return {
      reply: localized(
        lang,
        `Thank you for bringing this to our attention. Because official marks, certificates, student photographs, and school logos require administrative verification (and cannot be modified automatically), I recommend creating a support ticket so our examination team can verify and correct your record.\n\nPlease share your Student ID, School Name, and a brief note describing the issue—or click "Create Support Ticket" below. ${SLA_MESSAGE}`,
        `इस जानकारी के लिए धन्यवाद। चूंकि अंकों, प्रमाण-पत्रों, छात्र फ़ोटो और स्कूल लोगो में संशोधन के लिए आधिकारिक सत्यापन आवश्यक होता है, कृपया अपनी Student ID, स्कूल का नाम और समस्या का विवरण साझा कर एक सपोर्ट टिकट बनाएँ।\n\n${SLA_MESSAGE}`,
        `Batane ke liye dhanyavaad. Marks, certificate, student photo ya school logo me correction sirf official verification ke baad hi hota hai (automatically change nahi hota). Kripya apni Student ID, School Name aur issue ke saath support ticket bana dein. ${SLA_MESSAGE}`
      ),
      language: lang,
      category: 'RESULTS_CERTIFICATES',
      subcategory,
      priority: 'HIGH',
      links: [{ label: 'Verify Certificate', href: '/verify' }, { label: 'Check Results', href: '/results' }],
      shouldEscalate: true,
      escalationReason: `Manual academic/document verification needed (${subcategory}).`,
      summary,
      troubleshootingSteps,
    };
  }

  // 8. Live Exam Fees & Schedule lookup from DB
  if (/(fee|fees|cost|price|kitna|kitni)/.test(q)) {
    const exams = await prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      select: { shortTitle: true, title: true, fee: true },
      orderBy: { examDate: 'asc' },
    }).catch(() => []);

    const lines = exams.length
      ? exams.map((e) => `• ${e.shortTitle} (${e.title}): ${formatCurrency(e.fee)}`).join('\n')
      : '• Official assessment fees are displayed on the Fees & Registration pages once the active session catalog is published.';

    return {
      reply: `Here are the official registration fee details:\n\n${lines}\n\nRefunds are governed by our Refund and Cancellation Policy.`,
      language: lang,
      category: 'PAYMENT_FEE',
      subcategory: 'Registration Fee Clarification',
      priority: 'LOW',
      links: [{ label: 'View Registration Fees', href: '/fees' }, { label: 'Register Student', href: '/register/student' }],
      actionPerformed: exams.length ? 'Retrieved live published exam fees from database' : undefined,
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary,
      troubleshootingSteps,
    };
  }

  if (/(exam date|schedule|when is|last date|deadline|kab hai)/.test(q)) {
    const exams = await prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      select: { shortTitle: true, examDate: true, registrationCloseAt: true, examTimeSlot: true },
      orderBy: { examDate: 'asc' },
    }).catch(() => []);

    const lines = exams.length
      ? exams.map((e) => `• ${e.shortTitle}: ${formatDate(e.examDate)} (${e.examTimeSlot}) | Last date: ${formatDate(e.registrationCloseAt)}`).join('\n')
      : '• Examination dates will be announced on the official Schedule page.';

    return {
      reply: `Official Examination Schedule:\n\n${lines}`,
      language: lang,
      category: 'ASSESSMENT_EXAM',
      subcategory: 'Exam Schedule & Rules',
      priority: 'LOW',
      links: [{ label: 'Full Exam Schedule', href: '/schedule' }],
      actionPerformed: exams.length ? 'Retrieved live published exam schedule from database' : undefined,
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary,
      troubleshootingSteps,
    };
  }

  // 9. Password / Login / OTP step-by-step guidance
  if (category === 'TECHNICAL') {
    return {
      reply: localized(
        lang,
        `Let's troubleshoot this step by step:\n1. If you forgot your password, use the Forgot Password page with your registered email or mobile number.\n2. For OTP delays, wait 60 seconds, check Spam/Promotions (for email OTP), and ensure your number is registered.\n3. For form/upload errors, check the red highlighted fields, ensure images are JPG/PNG/WEBP (≤2 MB student photo, ≤3 MB school logo, ≤5 MB school photos), and retry on a fresh browser tab.\n\nWhich exact error message are you seeing?`,
        `आइए इसे चरण-दर-चरण हल करें:\n1. पासवर्ड भूल गए हों तो Forgot Password पेज से रीसेट करें।\n2. OTP देर से आने पर 60 सेकंड प्रतीक्षा करें और स्पैम फ़ोल्डर जाँचें।\n3. फ़ॉर्म/अपलोड त्रुटि होने पर लाल हाइलाइट किए गए फ़ील्ड जाँचें और फ़ाइल आकार/फ़ॉर्मेट सत्यापित करें।\n\nआपको ठीक कौन सा एरर संदेश दिखाई दे रहा है?`,
        `Chaliye step-by-step solve karte hain:\n1. Password bhool gaye ho to Forgot Password page use karein.\n2. OTP na aaye to 60 seconds wait karein aur Email ka Spam folder check karein.\n3. Form ya upload error ho to red highlighted fields check karein (JPG/PNG/WEBP aur size limit).\n\nAapko exact kaunsa error message aa raha hai?`
      ),
      language: lang,
      category: 'TECHNICAL',
      subcategory,
      priority: 'MEDIUM',
      links: [{ label: 'Forgot Password', href: '/forgot-password' }, { label: 'Login Page', href: '/login' }],
      askFollowUp: true,
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary,
      troubleshootingSteps,
    };
  }

  // 10. Grounded Knowledge Retrieval: Approved SupportKnowledgeArticle + DB Faq + All 57 OFFICIAL_FAQS
  const keywords = Array.from(
    new Set(
      q
        .replace(/[^\w\u0900-\u097F\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    )
  );

  const [kbArticles, dbFaqs] = await Promise.all([
    prisma.supportKnowledgeArticle.findMany({ where: { approved: true } }).catch(() => []),
    prisma.faq.findMany({ where: { published: true } }).catch(() => []),
  ]);

  let bestAnswer: { title: string; body: string; source: string; links: Array<{ label: string; href: string }>; score: number } | null = null;

  for (const art of kbArticles) {
    const hay = `${art.title} ${art.content} ${art.keywords} ${art.category}`.toLowerCase();
    const score = keywords.reduce((s, w) => s + (hay.includes(w) ? (art.title.toLowerCase().includes(w) ? 3 : 1) : 0), 0);
    if (score > 0 && (!bestAnswer || score > bestAnswer.score)) {
      bestAnswer = {
        title: art.title,
        body: art.content,
        source: `Approved KB v${art.version}`,
        links: [{ label: 'View Official FAQs', href: '/faq' }],
        score,
      };
    }
  }

  for (const f of dbFaqs) {
    const hay = `${f.category} ${f.question} ${f.answer}`.toLowerCase();
    const score = keywords.reduce((s, w) => s + (hay.includes(w) ? (f.question.toLowerCase().includes(w) ? 2 : 1) : 0), 0);
    if (score > 0 && (!bestAnswer || score > bestAnswer.score)) {
      bestAnswer = {
        title: f.question,
        body: f.answer,
        source: 'CMS FAQ',
        links: [{ label: 'View All FAQs', href: '/faq' }],
        score,
      };
    }
  }

  for (const f of OFFICIAL_FAQS) {
    const plain = getFaqPlainText(f);
    const hay = `${f.category} ${f.question} ${plain}`.toLowerCase();
    const score = keywords.reduce((s, w) => s + (hay.includes(w) ? (f.question.toLowerCase().includes(w) ? 2 : 1) : 0), 0);
    if (score >= 2 && (!bestAnswer || score > bestAnswer.score)) {
      const links = f.policyLinks?.length
        ? f.policyLinks.map((l) => ({ label: l.label, href: l.href }))
        : [{ label: `Open Q${f.number} in FAQs`, href: `/faq#${f.id}` }];
      bestAnswer = {
        title: f.question,
        body: plain,
        source: `Official FAQ Q${f.number}`,
        links,
        score,
      };
    }
  }

  if (bestAnswer) {
    const contextLinks = [...bestAnswer.links];
    if (category === 'SCHOOL_REGISTRATION' && !contextLinks.some((l) => l.href === '/register/school')) {
      contextLinks.push({ label: 'School Registration', href: '/register/school' });
    } else if (category === 'STUDENT_REGISTRATION' && !contextLinks.some((l) => l.href === '/register/student')) {
      contextLinks.push({ label: 'Student Registration', href: '/register/student' });
    }

    return {
      reply: `${bestAnswer.title}\n\n${bestAnswer.body}`,
      language: lang,
      category,
      subcategory,
      priority,
      links: contextLinks.slice(0, 4),
      actionPerformed: `Retrieved verified answer from ${bestAnswer.source}`,
      showSatisfactionPrompt: true,
      shouldEscalate: false,
      summary,
      troubleshootingSteps,
    };
  }

  // 11. Honest fallback: ask ONE focused clarifying question & offer human ticket
  return {
    reply: localized(
      lang,
      `I'd be happy to help you with that! To give you the most accurate solution, could you please share one quick detail: is your query about School Registration, Student Registration, Payments, Admit Card/Exams, Results/Certificates, or a Login/Website error?\n\nYou can also raise a support ticket anytime and our team will respond within 24–48 hours (${SUPPORT_ADMIN_EMAIL} / ${SUPPORT_PHONE}).`,
      `मैं आपकी सहायता करने के लिए तैयार हूँ! सटीक उत्तर के लिए कृपया बताएं कि आपका प्रश्न किस विषय से जुड़ा है: स्कूल रजिस्ट्रेशन, छात्र रजिस्ट्रेशन, भुगतान, एडमिट कार्ड/परीक्षा, परिणाम/प्रमाणपत्र, या लॉगिन/तकनीकी समस्या?\n\nआप किसी भी समय सपोर्ट टिकट भी बना सकते हैं (${SUPPORT_ADMIN_EMAIL})।`,
      `Main aapki poori madad karunga! Exact solution ke liye ek chhota sa detail bata dein: aapka issue School Registration, Student Registration, Payment, Admit Card/Exam, Result/Certificate, ya Login/Website error me se kisme hai?\n\nAap kabhi bhi support ticket raise kar sakte hain — hamari team 24–48 hours me reply karegi.`
    ),
    language: lang,
    category,
    subcategory,
    priority,
    links: [{ label: 'Browse 57 Official FAQs', href: '/faq' }, { label: 'Contact Support', href: '/contact' }],
    askFollowUp: true,
    shouldEscalate: true,
    escalationReason: 'Unmatched query — offered clarification or escalation.',
    summary,
    troubleshootingSteps,
  };
}

/** Generate a concise human-readable category title */
export function getCategoryLabel(category: string): string {
  return SUPPORT_CATEGORY_LABELS[category] || category;
}
