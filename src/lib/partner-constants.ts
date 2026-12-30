export const PARTNER_CATEGORIES = [
  { key: 'INDUSTRY_PARTNER', label: 'Industry Partners' },
  { key: 'INSTITUTIONAL_PARTNER', label: 'Institutional Partners' },
  { key: 'STRATEGIC_PARTNER', label: 'Strategic Partners' },
  { key: 'KNOWLEDGE_PARTNER', label: 'Knowledge Partners' },
  { key: 'ACADEMIC_COLLABORATOR', label: 'Academic Collaborators' },
  { key: 'TECHNOLOGY_PARTNER', label: 'Technology Partners' },
  { key: 'SUPPORTING_ORGANISATION', label: 'Supporting Organisations' },
  { key: 'OTHER_COLLABORATOR', label: 'Other Collaborators' },
] as const;

export const PARTNER_CATEGORY_MAP = new Map<string, string>(
  PARTNER_CATEGORIES.map((c) => [c.key, c.label])
);

export const MAX_PARTNER_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

export function validatePartnerWebsiteUrl(raw?: string | null): { ok: true; url: string | null } | { ok: false; error: string } {
  const s = String(raw || '').trim();
  if (!s) return { ok: true, url: null };
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Website URL must start with https:// or http://' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Please enter a valid website URL (e.g. https://example.org).' };
  }
}

export function validatePartnerLogoDataUri(
  raw: string
): { ok: true; dataUri: string; mimeType: string; sizeBytes: number } | { ok: false; error: string } {
  const s = String(raw || '').trim();
  const match = s.match(/^data:(image\/[a-z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return { ok: false, error: 'Invalid logo image format. Upload PNG, JPG, JPEG, WebP, or safe SVG.' };
  }
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_MIME_TYPES.has(rawMime)) {
    return { ok: false, error: 'Unsupported logo format. Allowed: PNG, JPG, JPEG, WebP, SVG.' };
  }

  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0) return { ok: false, error: 'Logo file is empty.' };
  if (buf.length > MAX_PARTNER_LOGO_BYTES) {
    return { ok: false, error: 'Logo exceeds the 2 MB maximum file size limit.' };
  }

  // Verify actual content magic bytes
  if (mimeType === 'image/png') {
    const pngSig = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (!pngSig) return { ok: false, error: 'File content is not a valid PNG image.' };
  } else if (mimeType === 'image/jpeg') {
    const jpgSig = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!jpgSig) return { ok: false, error: 'File content is not a valid JPEG image.' };
  } else if (mimeType === 'image/webp') {
    const webpSig =
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!webpSig) return { ok: false, error: 'File content is not a valid WebP image.' };
  } else if (mimeType === 'image/svg+xml') {
    const text = buf.toString('utf8');
    if (!/<svg[\s>]/i.test(text)) {
      return { ok: false, error: 'File content is not a valid SVG graphic.' };
    }
    // Reject active scripts, event handlers, foreignObject, iframe, or javascript: URIs
    if (/<script|<foreignObject|<iframe|<embed|<object|\bon[a-z]+\s*=|javascript:/i.test(text)) {
      return { ok: false, error: 'SVG rejected for security: remove scripts, event handlers, or embedded objects.' };
    }
  }

  return { ok: true, dataUri: `data:${mimeType};base64,${match[2]}`, mimeType, sizeBytes: buf.length };
}
