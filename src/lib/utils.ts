import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import crypto from 'crypto';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatDate(date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (!date) return 'TBA';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return 'TBA';
  return d.toLocaleDateString('en-IN', options || { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function randomToken(length = 8): string {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length).toUpperCase();
}

export function generateStudentUid(): string {
  const yr = new Date().getFullYear().toString().slice(-2);
  return `IE-STU-${yr}-${randomToken(6)}`;
}

export function generateSchoolCode(stateCode = 'IN'): string {
  const clean = stateCode.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'IN';
  return `IE-SCH-${clean}-${randomToken(5)}`;
}

export function generateRegNumber(examCode: string, classLevel: string): string {
  const code = examCode.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
  const yr = new Date().getFullYear().toString().slice(-2);
  return `IE${yr}-${code}-C${classLevel}-${randomToken(5)}`;
}

export function generateOrderRef(): string {
  return `ORD-${Date.now().toString(36).toUpperCase()}-${randomToken(4)}`;
}

export function generateRollNumber(examCode: string, classLevel: string, seq: number): string {
  const code = examCode.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
  const yr = new Date().getFullYear().toString().slice(-2);
  return `${yr}${code}${classLevel.padStart(2, '0')}${String(seq).padStart(4, '0')}`;
}

export function generateCertificateNumber(category: string): string {
  const prefix = category.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase() || 'CRT';
  const yr = new Date().getFullYear();
  return `IE/${yr}/${prefix}/${randomToken(6)}`;
}

export function generateVerificationCode(): string {
  return `IEV-${randomToken(4)}-${randomToken(4)}-${randomToken(4)}`;
}

export function generateTicketNumber(): string {
  return `TKT-${new Date().getFullYear().toString().slice(-2)}${randomToken(6)}`;
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function isValidIndianMobile(mobile: string): boolean {
  const cleaned = mobile.replace(/\D/g, '');
  return /^[6-9]\d{9}$/.test(cleaned) || /^91[6-9]\d{9}$/.test(cleaned);
}

export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi (NCT)',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export const SCHOOL_BOARDS = ['CBSE', 'ICSE / CISCE', 'State Board', 'IB', 'Cambridge (IGCSE)', 'NIOS', 'Other'];
