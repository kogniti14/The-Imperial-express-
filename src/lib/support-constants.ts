/**
 * Pure browser-safe constants & SLA helpers for THE IMPERIAL EXPRESS
 * AI-Powered Agentic Customer Support System.
 */

export const SUPPORT_AGENT_NAME = 'THE IMPERIAL EXPRESS AI Support';
export const SUPPORT_ADMIN_EMAIL = 'info@theimperialexpress.com';
export const SUPPORT_PHONE = '+91 9217106881';
export const SUPPORT_ADDRESS = 'Greater Noida West, Uttar Pradesh – 201306';
export const SLA_TARGET_HOURS = 48;
export const SLA_APPROACHING_HOURS = 36;
export const MAX_TICKET_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3 MB

export const SUPPORT_WELCOME_MESSAGE =
  'Welcome to THE IMPERIAL EXPRESS Support!\nI am your AI Support Assistant. I am here to help you with school registration, student registration, examination information, payments, results, certificates, and technical issues.\nTell me what problem you are facing. I will try my best to resolve it.';

export const SLA_MESSAGE =
  'Our support team aims to review and resolve complaints within approximately 24 to 48 hours. Complex cases requiring additional verification may take longer. In such cases, the user will be informed about the updated status.';

export const USER_EMAIL_SLA_ACK =
  'Your support request has been successfully registered with THE IMPERIAL EXPRESS. Our support team will review your complaint and work towards resolving it within approximately 24 to 48 hours.';

export const SUPPORT_CATEGORIES = [
  { key: 'SCHOOL_REGISTRATION', label: 'School Registration Support' },
  { key: 'STUDENT_REGISTRATION', label: 'Student Registration Support' },
  { key: 'ASSESSMENT_EXAM', label: 'Assessment and Examination Support' },
  { key: 'PAYMENT_FEE', label: 'Payment and Registration Fee Support' },
  { key: 'RESULTS_CERTIFICATES', label: 'Results and Certificates Support' },
  { key: 'TECHNICAL', label: 'Website and Technical Support' },
  { key: 'GENERAL', label: 'General Information' },
] as const;

export const SUPPORT_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  SUPPORT_CATEGORIES.map((c) => [c.key, c.label])
);
// Backward compatibility for legacy category values
SUPPORT_CATEGORY_LABELS.REGISTRATION = 'Student Registration Support';
SUPPORT_CATEGORY_LABELS.SCHOOL = 'School Registration Support';
SUPPORT_CATEGORY_LABELS.PAYMENT = 'Payment and Registration Fee Support';
SUPPORT_CATEGORY_LABELS.ADMIT_CARD = 'Assessment and Examination Support';
SUPPORT_CATEGORY_LABELS.RESULT = 'Results and Certificates Support';
SUPPORT_CATEGORY_LABELS.CERTIFICATE = 'Results and Certificates Support';

export const USER_CATEGORIES = [
  { key: 'STUDENT', label: 'Student' },
  { key: 'PARENT', label: 'Parent / Guardian' },
  { key: 'SCHOOL', label: 'School' },
  { key: 'OTHER', label: 'Other' },
] as const;

export const TICKET_STATUSES = [
  { key: 'OPEN', label: 'Open' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'AWAITING_USER_RESPONSE', label: 'Awaiting User Response' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'RESOLVED', label: 'Resolved' },
  { key: 'CLOSED', label: 'Closed' },
  { key: 'REOPENED', label: 'Reopened' },
] as const;

export const TICKET_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  TICKET_STATUSES.map((s) => [s.key, s.label])
);

export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

export const SATISFACTION_RATINGS = [
  { key: 'VERY_SATISFIED', label: 'Very Satisfied', score: 5 },
  { key: 'SATISFIED', label: 'Satisfied', score: 4 },
  { key: 'NEUTRAL', label: 'Neutral', score: 3 },
  { key: 'DISSATISFIED', label: 'Dissatisfied', score: 2 },
  { key: 'VERY_DISSATISFIED', label: 'Very Dissatisfied', score: 1 },
] as const;

export const QUICK_ACTIONS = [
  { label: 'School Registration Help', prompt: 'I need help with school registration and UDISE/logo upload.' },
  { label: 'Student Registration Help', prompt: 'I need help with student registration and photograph upload.' },
  { label: 'Payment Issue', prompt: 'My payment failed or money was deducted but registration is not confirmed.' },
  { label: 'Admit Card and Examination', prompt: 'I have a question about admit card, exam date, or syllabus.' },
  { label: 'Results and Certificates', prompt: 'I need help with results, rankings, or certificate download.' },
  { label: 'Technical Support', prompt: 'I am facing a login, OTP, or website error.' },
  { label: 'Track My Ticket', prompt: 'I want to check my existing support ticket status.' },
  { label: 'Talk to Human Support', prompt: 'I want to talk to a human support executive.' },
] as const;

export const ALLOWED_ATTACHMENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

export type SlaState = 'RESOLVED' | 'ON_TRACK' | 'APPROACHING_48H' | 'OVERDUE';

export function getTicketSlaInfo(ticket: {
  createdAt: string | Date;
  status: string;
  resolvedAt?: string | Date | null;
  slaTargetHours?: number | null;
}) {
  const created = new Date(ticket.createdAt).getTime();
  const target = ticket.slaTargetHours || SLA_TARGET_HOURS;
  const isClosed = ticket.status === 'RESOLVED' || ticket.status === 'CLOSED';
  const endMs = isClosed && ticket.resolvedAt ? new Date(ticket.resolvedAt).getTime() : Date.now();
  const elapsedMs = Math.max(0, endMs - created);
  const elapsedHours = elapsedMs / 3600000;

  let state: SlaState = 'ON_TRACK';
  if (isClosed) {
    state = 'RESOLVED';
  } else if (elapsedHours >= target) {
    state = 'OVERDUE';
  } else if (elapsedHours >= SLA_APPROACHING_HOURS) {
    state = 'APPROACHING_48H';
  }

  return {
    state,
    elapsedHours: Number(elapsedHours.toFixed(1)),
    elapsedLabel: formatElapsed(elapsedMs),
    targetHours: target,
    overdueByHours: elapsedHours > target ? Number((elapsedHours - target).toFixed(1)) : 0,
  };
}

export function formatElapsed(ms: number): string {
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h ${mins % 60}m`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h`;
}

export function sanitizeTextInput(input: string, maxLen = 4000): string {
  return String(input || '')
    .replace(/\u0000/g, '')
    .trim()
    .slice(0, maxLen);
}
