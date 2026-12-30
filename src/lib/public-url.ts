export const CANONICAL_PUBLIC_ORIGIN = 'https://theimperialexpress.com';

export type VerifyDocType =
  | 'student'
  | 'certificate'
  | 'admit-card'
  | 'report-card'
  | 'school'
  | 'registration';

function isInternalHost(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  if (!s) return true;
  return (
    s.includes('0.0.0.0') ||
    s.includes('localhost') ||
    s.includes('127.0.0.1') ||
    s.includes('[::]') ||
    s.includes('::1')
  );
}

/**
 * Returns the canonical public HTTPS origin for THE IMPERIAL EXPRESS.
 * Strictly rejects internal server bind addresses (0.0.0.0:3000, localhost, 127.0.0.1, ::1)
 * so generated QR codes and emails always work reliably on any mobile phone worldwide.
 */
export function getPublicBaseUrl(req?: Request): string {
  const envCandidates = [process.env.APP_URL, process.env.NEXT_PUBLIC_APP_URL];
  for (const cand of envCandidates) {
    if (!cand) continue;
    const clean = cand.trim().replace(/\/+$/, '');
    if (!clean || isInternalHost(clean)) continue;
    try {
      const u = new URL(clean.startsWith('http') ? clean : `https://${clean}`);
      if (!isInternalHost(u.hostname)) {
        return `https://${u.hostname}`;
      }
    } catch {
      // Ignore malformed env value
    }
  }

  if (req) {
    const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const host = (fwdHost || req.headers.get('host') || '').split(',')[0].trim();
    const cleanHost = host.replace(/:\d+$/, '').toLowerCase();
    if (cleanHost && !isInternalHost(cleanHost) && cleanHost.includes('.')) {
      const normalized = cleanHost === 'www.theimperialexpress.com' ? 'theimperialexpress.com' : cleanHost;
      return `https://${normalized}`;
    }
  }

  return CANONICAL_PUBLIC_ORIGIN;
}

/**
 * Builds the canonical public HTTPS QR verification URL for any official document.
 * Example: https://theimperialexpress.com/verify/student/IE-STU-26-687432
 */
export function buildVerifyUrl(
  code: string,
  docType?: VerifyDocType,
  req?: Request
): string {
  const origin = getPublicBaseUrl(req);
  const safeCode = encodeURIComponent(String(code || '').trim());
  if (docType) {
    return `${origin}/verify/${docType}/${safeCode}`;
  }
  return `${origin}/verify/${safeCode}`;
}
