export type IdentityVerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'IN_PROGRESS'
  | 'ADDITIONAL_INFO_REQUIRED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'REVIEW_REQUIRED';

export const IDENTITY_VERIFICATION_STATUS_META: Record<
  IdentityVerificationStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    bannerClass: string;
    studentHint: string;
  }
> = {
  PENDING_VERIFICATION: {
    label: 'Pending Verification',
    shortLabel: 'Pending',
    badgeClass: 'inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 text-[11px] font-bold',
    bannerClass: 'rounded-xl bg-amber-50 border border-amber-300 p-4 text-xs text-amber-950',
    studentHint:
      'Your student account is active and you can use the Student Portal and submit examination registration forms. Your identity and school association are awaiting verification by your selected school or Super Admin.',
  },
  IN_PROGRESS: {
    label: 'Verification In Progress',
    shortLabel: 'In Progress',
    badgeClass: 'inline-flex items-center gap-1 rounded-full bg-sky-100 text-sky-900 border border-sky-300 px-2.5 py-0.5 text-[11px] font-bold',
    bannerClass: 'rounded-xl bg-sky-50 border border-sky-300 p-4 text-xs text-sky-950',
    studentHint:
      'Your selected school or council team is currently reviewing your identity and school association. Your account remains active in the meantime.',
  },
  ADDITIONAL_INFO_REQUIRED: {
    label: 'Additional Information Required',
    shortLabel: 'Info Needed',
    badgeClass: 'inline-flex items-center gap-1 rounded-full bg-orange-100 text-orange-900 border border-orange-300 px-2.5 py-0.5 text-[11px] font-bold',
    bannerClass: 'rounded-xl bg-orange-50 border border-orange-300 p-4 text-xs text-orange-950',
    studentHint:
      'Additional information has been requested to complete your school identity verification. Please review the note below and submit clarification. Your account remains active.',
  },
  VERIFIED: {
    label: 'Verified',
    shortLabel: 'Verified',
    badgeClass: 'inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-bold',
    bannerClass: 'rounded-xl bg-emerald-50 border border-emerald-300 p-4 text-xs text-emerald-950',
    studentHint:
      'Your identity and school association have been officially verified. You have full verified scholar status.',
  },
  REJECTED: {
    label: 'Verification Rejected',
    shortLabel: 'Rejected',
    badgeClass: 'inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-900 border border-rose-300 px-2.5 py-0.5 text-[11px] font-bold',
    bannerClass: 'rounded-xl bg-rose-50 border border-rose-300 p-4 text-xs text-rose-950',
    studentHint:
      'Your school identity verification could not be approved. Your Student Account has NOT been deleted or blocked — please review the reason below or contact support / Super Admin for re-verification.',
  },
  REVIEW_REQUIRED: {
    label: 'Verification Review Required',
    shortLabel: 'Review Required',
    badgeClass: 'inline-flex items-center gap-1 rounded-full bg-purple-100 text-purple-900 border border-purple-300 px-2.5 py-0.5 text-[11px] font-bold',
    bannerClass: 'rounded-xl bg-purple-50 border border-purple-300 p-4 text-xs text-purple-950',
    studentHint:
      'Your verification record is queued for administrative review. Your Student Account remains active.',
  },
};

export const DEFAULT_IDENTITY_SLA_HOURS = 72;

export const IDENTITY_SCHOOL_CONFIRMATION_TEXT =
  'I confirm that I have reviewed this student’s details and verified that they genuinely belong to our school.';

export const COMMON_IDENTITY_REJECTION_REASONS = [
  'Student is not enrolled at our school',
  'Class / section does not match school records',
  'Student name or date of birth mismatch',
  'School ID card or photograph is unclear or invalid',
  'Duplicate student record under this school',
];

export function normalizeIdentityStatus(raw?: string | null): IdentityVerificationStatus {
  const s = String(raw || '').toUpperCase();
  if (
    s === 'PENDING_VERIFICATION' ||
    s === 'IN_PROGRESS' ||
    s === 'ADDITIONAL_INFO_REQUIRED' ||
    s === 'VERIFIED' ||
    s === 'REJECTED' ||
    s === 'REVIEW_REQUIRED'
  ) {
    return s;
  }
  return 'PENDING_VERIFICATION';
}
