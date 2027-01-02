import prisma from '@/lib/prisma';
import { SCHOOL_EDITABLE_STUDENT_FIELDS } from '@/lib/student-edit-policy';

export const SCHOOL_EDITABLE_FIELDS_SETTING_KEY = 'school_editable_student_fields';

/**
 * Returns the live Super Admin-configured list of student fields that School Admins
 * are authorised to edit directly (NEVER includes schoolId, schoolName, board, studentUid, scores, or payments!).
 */
export async function getAuthorizedSchoolEditableFields(): Promise<string[]> {
  const allowedPool = new Set<string>(SCHOOL_EDITABLE_STUDENT_FIELDS);
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: SCHOOL_EDITABLE_FIELDS_SETTING_KEY },
      select: { value: true },
    });
    if (setting?.value) {
      const parsed = JSON.parse(setting.value);
      if (Array.isArray(parsed)) {
        return parsed.filter((f) => typeof f === 'string' && allowedPool.has(f));
      }
    }
  } catch {}
  return [...SCHOOL_EDITABLE_STUDENT_FIELDS];
}
