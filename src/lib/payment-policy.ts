/**
 * Role-Based Payment Mode Control — THE IMPERIAL EXPRESS
 *
 * Non-negotiable server-side & UI rules:
 *  - Individual Student Registration = ONLINE ONLY (CASH strictly forbidden!)
 *  - School Portal Student Registration = ONLINE + CASH (with unique receipt & confirmation workflow)
 */

export type AllowedPaymentMode = 'ONLINE' | 'CASH';
export type RegistrationSource = 'INDIVIDUAL' | 'SCHOOL_BULK';

export const SCHOOL_PAYMENT_ROLES = new Set([
  'SCHOOL_COORDINATOR',
  'TEACHER',
  'ADMIN',
  'SUPER_ADMIN',
]);

export const CASH_CONFIRM_ROLES = new Set([
  'SCHOOL_COORDINATOR',
  'ADMIN',
  'SUPER_ADMIN',
]);

export const INDIVIDUAL_CASH_BLOCK_MESSAGE =
  'Cash payment is not allowed for individual student registrations. Please complete payment using Online Payment (UPI, Card, or NetBanking).';

export const ONLINE_PAYMENT_ONLY_LABEL = 'Online Payment Only (UPI, Card, NetBanking)';

export function getAllowedPaymentModesForSource(
  source: RegistrationSource,
  role?: string | null
): AllowedPaymentMode[] {
  if (source === 'SCHOOL_BULK' && role && SCHOOL_PAYMENT_ROLES.has(role)) {
    return ['ONLINE', 'CASH'];
  }
  return ['ONLINE'];
}

export function validatePaymentModeForRequest(params: {
  requestedMode?: string | null;
  requestedMethod?: string | null;
  source: RegistrationSource;
  role?: string | null;
}): { ok: true; paymentMode: AllowedPaymentMode } | { ok: false; error: string; status: number } {
  const modeRaw = String(params.requestedMode || '').trim().toUpperCase();
  const methodRaw = String(params.requestedMethod || '').trim().toUpperCase();
  const wantsCash = modeRaw === 'CASH' || methodRaw === 'CASH' || methodRaw === 'OFFLINE' || modeRaw === 'OFFLINE';

  if (wantsCash) {
    if (params.source !== 'SCHOOL_BULK' || !params.role || !SCHOOL_PAYMENT_ROLES.has(params.role)) {
      return {
        ok: false,
        error: INDIVIDUAL_CASH_BLOCK_MESSAGE,
        status: 403,
      };
    }
    return { ok: true, paymentMode: 'CASH' };
  }

  return { ok: true, paymentMode: 'ONLINE' };
}

export function generateCashReceiptNumber(schoolCode?: string | null): string {
  const yr = new Date().getFullYear();
  const code = (schoolCode || 'SCH').replace(/[^A-Z0-9]/gi, '').slice(-5).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `IE-CSH-${yr}-${code}-${ts}${rand}`;
}
