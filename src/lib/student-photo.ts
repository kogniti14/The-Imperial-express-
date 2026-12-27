export interface DecodedPhoto {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  buffer: Buffer;
}

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB strict upload limit

/**
 * Validates a data URI image strictly by MIME type, decoded byte size (<= 2 MB),
 * AND real binary magic bytes (prevents spoofed SVG/HTML/EXE payloads).
 */
export function decodePhotoDataUri(raw?: string | null): DecodedPhoto | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) return null;

  const declared = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const b64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(b64, 'base64');

  if (buffer.length < 32 || buffer.length > MAX_PHOTO_BYTES) return null;

  // Verify real file magic bytes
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

  if (declared === 'image/jpeg' && isJpeg) return { mime: 'image/jpeg', buffer };
  if (declared === 'image/png' && isPng) return { mime: 'image/png', buffer };
  if (declared === 'image/webp' && isWebp) return { mime: 'image/webp', buffer };
  return null;
}

export function validatePhotoDataUri(raw?: string | null): {
  valid: boolean;
  error?: string;
  mime?: string;
  sizeBytes?: number;
} {
  if (!raw || typeof raw !== 'string' || raw.trim().length === 0) {
    return { valid: false, error: 'Passport Size Photograph is Required.' };
  }
  const trimmed = raw.trim();
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(trimmed)) {
    return { valid: false, error: 'Only JPG, JPEG, PNG, and WEBP passport photographs are accepted.' };
  }
  const decoded = decodePhotoDataUri(trimmed);
  if (!decoded) {
    return { valid: false, error: 'Invalid or oversized image file (maximum size 2 MB).' };
  }
  return { valid: true, mime: decoded.mime, sizeBytes: decoded.buffer.length };
}

/**
 * Returns the canonical Single-Source-of-Truth URL linked strictly to the student's unique Student UID.
 */
export function getStudentPhotoUrl(
  studentUid?: string | null,
  hasPhoto?: boolean | string | null,
  photoUpdatedAt?: Date | string | null
): string | null {
  if (!studentUid || !hasPhoto) return null;
  const ver = photoUpdatedAt ? new Date(photoUpdatedAt).getTime() : 1;
  return `/api/students/${encodeURIComponent(studentUid)}/photo?v=${Number.isNaN(ver) ? 1 : ver}`;
}
