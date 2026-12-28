/**
 * Browser-safe personalisation & validation helpers for
 * MODULE 9: Super Admin – Custom Official Email Campaigns.
 */

export const STUDENT_PLACEHOLDERS = [
  '{{student_name}}',
  '{{student_id}}',
  '{{school_name}}',
  '{{school_id}}',
  '{{examination_name}}',
  '{{official_website}}',
] as const;

export const SCHOOL_PLACEHOLDERS = [
  '{{school_name}}',
  '{{school_id}}',
  '{{school_email}}',
  '{{total_registered_students}}',
  '{{examination_name}}',
  '{{official_website}}',
] as const;

export const ALL_VALID_PLACEHOLDERS = new Set<string>([
  ...STUDENT_PLACEHOLDERS,
  ...SCHOOL_PLACEHOLDERS,
]);

export type CampaignAudience = 'STUDENTS' | 'SCHOOLS' | 'BOTH';

export function findUnknownPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{[^}]+\}\}/g) || [];
  const unknown = new Set<string>();
  for (const m of matches) {
    const normalized = m.trim().toLowerCase();
    if (!ALL_VALID_PLACEHOLDERS.has(normalized)) {
      unknown.add(m);
    }
  }
  return Array.from(unknown);
}

export function renderPersonalizedTemplate(
  template: string,
  vars: Record<string, string | number | null | undefined>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    const k = String(key).toLowerCase();
    if (!(k in vars)) return match;
    const val = vars[k];
    return val === null || val === undefined || String(val).trim() === '' ? '' : String(val);
  });
}

export function buildStudentVars(student: {
  fullName?: string | null;
  studentUid?: string | null;
  schoolName?: string | null;
  schoolCode?: string | null;
  examinationName?: string | null;
}): Record<string, string> {
  return {
    student_name: student.fullName?.trim() || 'Student',
    student_id: student.studentUid?.trim() || 'N/A',
    school_name: student.schoolName?.trim() || 'your school',
    school_id: student.schoolCode?.trim() || 'N/A',
    examination_name: student.examinationName?.trim() || 'Merit-Based Scholastic Assessment',
    official_website: 'https://theimperialexpress.com',
  };
}

export function buildSchoolVars(school: {
  schoolName?: string | null;
  schoolCode?: string | null;
  schoolEmail?: string | null;
  totalRegisteredStudents?: number | null;
  examinationName?: string | null;
}): Record<string, string | number> {
  return {
    school_name: school.schoolName?.trim() || 'Partner School',
    school_id: school.schoolCode?.trim() || 'N/A',
    school_email: school.schoolEmail?.trim() || '',
    total_registered_students: school.totalRegisteredStudents ?? 0,
    examination_name: school.examinationName?.trim() || 'Merit-Based Scholastic Assessment',
    official_website: 'https://theimperialexpress.com',
  };
}

export function generateCampaignCode(): string {
  const yr = new Date().getFullYear();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `IE-CMP-${yr}-${ts}${rnd}`;
}
