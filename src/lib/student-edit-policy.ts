export const SCHOOL_EDITABLE_STUDENT_FIELDS = [
  'fullName',
  'dateOfBirth',
  'gender',
  'parentName',
  'parentMobile',
  'currentClass',
  'section',
  'schoolAddress',
  'city',
  'district',
  'state',
  'pinCode',
] as const;

export const SUPER_ADMIN_ONLY_STUDENT_FIELDS = [
  'schoolId',
  'schoolName',
  'board',
  'academicSession',
] as const;

export const ALL_REQUESTABLE_STUDENT_FIELDS = [
  ...SCHOOL_EDITABLE_STUDENT_FIELDS,
  ...SUPER_ADMIN_ONLY_STUDENT_FIELDS,
] as const;

export const STUDENT_FIELD_LABELS: Record<string, string> = {
  fullName: 'Full Name',
  dateOfBirth: 'Date of Birth',
  gender: 'Gender',
  parentName: 'Parent / Guardian Name',
  parentMobile: 'Parent Mobile',
  currentClass: 'Class',
  section: 'Section',
  schoolAddress: 'Address',
  city: 'City',
  district: 'District',
  state: 'State',
  pinCode: 'PIN Code',
  schoolId: 'Assigned School (School Transfer)',
  schoolName: 'School Name',
  board: 'Education Board',
  academicSession: 'Academic Session',
};

export function hasSuperAdminOnlyField(changes: Record<string, any>): boolean {
  const lockedSet = new Set<string>(SUPER_ADMIN_ONLY_STUDENT_FIELDS);
  return Object.keys(changes).some((k) => lockedSet.has(k));
}

export function sanitizeStudentFieldValue(field: string, raw: unknown): string | Date | null | undefined {
  if (raw === undefined) return undefined;
  const val = String(raw ?? '').trim();
  if (field === 'dateOfBirth') {
    if (!val) return undefined;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  if (field === 'parentMobile') {
    const digits = val.replace(/\D/g, '').slice(-10);
    return /^\d{10}$/.test(digits) ? digits : undefined;
  }
  if (field === 'pinCode') {
    const digits = val.replace(/\D/g, '').slice(0, 6);
    return /^\d{6}$/.test(digits) ? digits : undefined;
  }
  if (!val) return undefined;
  return val.slice(0, 200);
}
