/**
 * Browser-safe Smart Mandatory Field Validation Engine — THE IMPERIAL EXPRESS
 *
 * Visual state rules:
 *  - 'neutral': field not yet interacted with and submit/continue not attempted
 *  - 'valid': passes actual validation rules (turns GREEN with tick mark!)
 *  - 'invalid': missing or invalid after touch OR submit/continue attempt (turns RED with specific message!)
 */
export type FieldVisualState = 'neutral' | 'valid' | 'invalid';

export interface RequirementItem {
  id: string;
  label: string;
  valid: boolean;
  error: string;
  step?: number;
}

export function isValidEmail(val?: string | null): boolean {
  if (!val) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
}

export function isValidIndianMobile(val?: string | null): boolean {
  if (!val) return false;
  const digits = val.replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten);
}

export function isValidPinCode(val?: string | null): boolean {
  if (!val) return false;
  return /^[1-9]\d{5}$/.test(val.trim());
}

export function isValidUdise(val?: string | null): boolean {
  if (!val) return false;
  return /^\d{11}$/.test(val.trim());
}

export function isValidYear(val?: string | number | null): boolean {
  const n = Number(val);
  const max = new Date().getFullYear();
  return Number.isInteger(n) && n >= 1800 && n <= max;
}

export function isValidText(val?: string | null, minLen = 2): boolean {
  if (!val) return false;
  return val.trim().length >= minLen;
}

export function getFieldState(
  isValid: boolean,
  isInteracted: boolean,
  showAllErrors: boolean
): FieldVisualState {
  if (isValid) return 'valid';
  if (isInteracted || showAllErrors) return 'invalid';
  return 'neutral';
}

export function computeCompletionStats(items: RequirementItem[]) {
  const total = items.length;
  const completed = items.filter((i) => i.valid).length;
  const missing = items.filter((i) => !i.valid);
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, remaining: missing.length, percent, missing };
}

export function scrollToFieldById(id: string) {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusable =
    el.matches('input, select, textarea, button')
      ? el
      : (el.querySelector('input, select, textarea, button') as HTMLElement | null);
  if (focusable) {
    setTimeout(() => focusable.focus({ preventScroll: true }), 180);
  }
}

export function scrollToFirstMissing(items: RequirementItem[]) {
  const first = items.find((i) => !i.valid);
  if (first) scrollToFieldById(first.id);
}
