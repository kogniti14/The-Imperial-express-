/**
 * Pure browser-safe constants & helpers for Study Material & PDF Management.
 */

export const MAX_STUDY_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export const RESOURCE_CATEGORIES = [
  { key: 'SYLLABUS', label: 'Official Syllabus' },
  { key: 'SAMPLE_PAPER', label: 'Sample Question Papers' },
  { key: 'PREVIOUS_PAPER', label: 'Previous Year Question Papers' },
  { key: 'PRACTICE_SET', label: 'Practice Sets' },
  { key: 'MODEL_PAPER', label: 'Model Question Papers' },
  { key: 'GUIDELINES', label: 'Examination Guidelines' },
  { key: 'INSTRUCTIONS', label: 'Assessment Instructions' },
  { key: 'PREPARATION', label: 'Preparation Materials' },
  { key: 'ANSWER_KEY', label: 'Answer Keys' },
  { key: 'STUDY_NOTES', label: 'Study Notes' },
  { key: 'ANNOUNCEMENT_PDF', label: 'Important Announcements in PDF' },
  { key: 'OTHER', label: 'Other Educational Resources' },
] as const;

export const RESOURCE_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  RESOURCE_CATEGORIES.map((c) => [c.key, c.label])
);

export const RESOURCE_CLASSES = ['ALL', '5', '6', '7', '8', '9', '10', '4', '11', '12'] as const;

export const RESOURCE_SUBJECTS = [
  'Mathematics',
  'Science',
  'English',
  'Hindi',
  'General Knowledge',
  'Logical Reasoning',
  'Mental Ability',
  'All Subjects',
  'Other',
] as const;

export const RESOURCE_LANGUAGES = ['English', 'Hindi', 'Bilingual (English + Hindi)'] as const;

export const RESOURCE_STATUSES = [
  { key: 'DRAFT', label: 'Draft' },
  { key: 'UPLOADED', label: 'Uploaded' },
  { key: 'UNDER_REVIEW', label: 'Under Review' },
  { key: 'PUBLISHED', label: 'Published' },
  { key: 'ARCHIVED', label: 'Archived' },
] as const;

export const RESOURCE_AUDIENCES = [
  { key: 'PUBLIC', label: 'Public (Website + Students + Schools)' },
  { key: 'STUDENTS', label: 'Students Only (Class-Restricted)' },
  { key: 'SCHOOLS', label: 'Schools Only' },
  { key: 'BOTH', label: 'Both Students & Schools (Login Required)' },
  { key: 'ADMIN_ONLY', label: 'Admin Only (Private)' },
] as const;

export const RESOURCE_AUDIENCE_LABELS: Record<string, string> = Object.fromEntries(
  RESOURCE_AUDIENCES.map((a) => [a.key, a.label])
);

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function generateDocCode(): string {
  const yr = new Date().getFullYear();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `IE-DOC-${yr}-${ts}${rnd}`;
}

/**
 * Validate actual PDF magic bytes (%PDF-) so renamed executables/HTML/JS are strictly rejected.
 */
export function isValidPdfBuffer(buf: Uint8Array): boolean {
  if (!buf || buf.length < 5) return false;
  return buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d;
}
