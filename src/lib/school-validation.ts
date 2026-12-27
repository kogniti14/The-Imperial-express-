export const MAX_SCHOOL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB max per image/document
export const MAX_SCHOOL_LOGO_BYTES = 3 * 1024 * 1024; // 3 MB max per official school logo
export const SCHOOL_LOGO_MANDATORY_MESSAGE =
  "Uploading your school's official logo is mandatory. This logo will automatically appear alongside THE IMPERIAL EXPRESS branding on all applicable documents issued to your school's students.";
export const SCHOOL_LOGO_PENDING_MESSAGE = 'School Logo Pending Verification';

export const SCHOOL_CATEGORIES = ['Government', 'Private', 'Government Aided', 'Other'] as const;

export const SCHOOL_MANAGEMENT_TYPES = [
  'State Government',
  'Central Government / KV / NVS',
  'Private Unaided',
  'Private Aided',
  'Trust / Society Managed',
  'Missionary / Minority Institution',
  'Other',
] as const;

export const SCHOOL_STATUS_META: Record<string, { label: string; badge: string }> = {
  PENDING: { label: 'Pending Verification', badge: 'badge-amber' },
  UNDER_REVIEW: { label: 'Under Review', badge: 'badge-navy' },
  APPROVED: { label: 'Verified', badge: 'badge-emerald' },
  REJECTED: { label: 'Rejected', badge: 'badge-rose' },
  ADDITIONAL_DOCS_REQUIRED: { label: 'Additional Documents Required', badge: 'badge-amber' },
  SUSPENDED: { label: 'Suspended', badge: 'badge-rose' },
};

export interface UploadSlotMeta {
  key: string;
  label: string;
  description: string;
  required: boolean;
}

export const SCHOOL_PHOTO_SLOTS: UploadSlotMeta[] = [
  { key: 'FRONT_VIEW', label: 'School Front View', description: 'Clear photograph of the main school building from outside', required: true },
  { key: 'ENTRANCE', label: 'School Entrance / Name Board', description: 'Main entrance gate with clearly visible school name board', required: true },
  { key: 'CLASSROOM_1', label: 'Classroom Photograph 1', description: 'Actual classroom showing desks, benches, and learning environment', required: true },
  { key: 'CLASSROOM_2', label: 'Classroom Photograph 2', description: 'Second classroom or another class section', required: true },
  { key: 'CAMPUS', label: 'School Campus', description: 'General overview of the school campus', required: false },
  { key: 'COMPUTER_LAB', label: 'Computer Laboratory', description: 'Computer lab, if available', required: false },
  { key: 'LIBRARY', label: 'Library', description: 'School library, if available', required: false },
  { key: 'SCIENCE_LAB', label: 'Science Laboratory', description: 'Science laboratory, if available', required: false },
  { key: 'PLAYGROUND', label: 'Playground', description: 'School playground or sports area, if available', required: false },
];

export const SCHOOL_DOC_SLOTS: UploadSlotMeta[] = [
  { key: 'REGISTRATION_CERT', label: 'School Registration / Recognition Certificate', description: 'Official registration or recognition certificate (PDF/JPG/PNG)', required: true },
  { key: 'PRINCIPAL_AUTH_LETTER', label: 'Principal / Headmaster Authorization Letter', description: 'Signed institutional authorization letter on school letterhead', required: true },
  { key: 'UDISE_SUPPORT', label: 'UDISE Supporting Document', description: 'UDISE+ profile slip or supporting document, if available', required: false },
  { key: 'AFFILIATION_CERT', label: 'School Affiliation Certificate', description: 'Board affiliation certificate (CBSE/ICSE/State), where applicable', required: false },
  { key: 'OTHER', label: 'Other Supporting Institutional Document', description: 'Any additional official proof or recognition document', required: false },
];

export const REQUIRED_PHOTO_KEYS = SCHOOL_PHOTO_SLOTS.filter((s) => s.required).map((s) => s.key);
export const REQUIRED_DOC_KEYS = SCHOOL_DOC_SLOTS.filter((s) => s.required).map((s) => s.key);

export function isValidUdiseCode(code?: string | null): boolean {
  if (!code) return false;
  return /^\d{11}$/.test(code.trim());
}

export function decodeBinaryDataUri(
  raw?: string | null,
  allowPdf = false
): { mime: string; buffer: Buffer } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const mimePattern = allowPdf
    ? 'data:(application\\/pdf|image\\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\\s]+)'
    : 'data:(image\\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\\s]+)';
  const m = new RegExp(`^${mimePattern}$`, 'i').exec(trimmed);
  if (!m) return null;

  const declared = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length < 32 || buffer.length > MAX_SCHOOL_FILE_BYTES) return null;

  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';

  if (declared === 'image/jpeg' && isJpeg) return { mime: 'image/jpeg', buffer };
  if (declared === 'image/png' && isPng) return { mime: 'image/png', buffer };
  if (declared === 'image/webp' && isWebp) return { mime: 'image/webp', buffer };
  if (allowPdf && declared === 'application/pdf' && isPdf) return { mime: 'application/pdf', buffer };
  return null;
}
