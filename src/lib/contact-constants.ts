/**
 * Pure browser-safe constants for THE IMPERIAL EXPRESS Contact Us & Enquiries.
 */

export const CONTACT_ADMIN_EMAIL = 'info@theimperialexpress.com';
export const CONTACT_PHONE = '+91 9217106881';
export const CONTACT_ADDRESS = 'Greater Noida West, Uttar Pradesh – 201306';

export const ENQUIRY_CATEGORIES = [
  { key: 'GENERAL', label: 'General Enquiry' },
  { key: 'SCHOOL_REGISTRATION', label: 'School Registration' },
  { key: 'STUDENT_REGISTRATION', label: 'Student Registration' },
  { key: 'ASSESSMENT_INFO', label: 'Assessment Information' },
  { key: 'EXAMINATION', label: 'Examination Related' },
  { key: 'PAYMENT', label: 'Payment Related' },
  { key: 'RESULT', label: 'Result Related' },
  { key: 'CERTIFICATE', label: 'Certificate Related' },
  { key: 'TECHNICAL_SUPPORT', label: 'Technical Support' },
  { key: 'PARTNERSHIP', label: 'Partnership / Collaboration' },
  { key: 'OTHER', label: 'Other' },
] as const;

export const ENQUIRY_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  ENQUIRY_CATEGORIES.map((c) => [c.key, c.label])
);

export const ENQUIRY_STATUSES = [
  { key: 'NEW', label: 'New' },
  { key: 'RECEIVED', label: 'Received' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'AWAITING_RESPONSE', label: 'Awaiting Response' },
  { key: 'RESPONDED', label: 'Responded' },
  { key: 'RESOLVED', label: 'Resolved' },
  { key: 'CLOSED', label: 'Closed' },
] as const;

export const ENQUIRY_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  ENQUIRY_STATUSES.map((s) => [s.key, s.label])
);

export function generateEnquiryNumber(): string {
  const yr = new Date().getFullYear();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `IE-ENQ-${yr}-${ts}${rnd}`;
}
