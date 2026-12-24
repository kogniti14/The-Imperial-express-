import * as XLSX from 'xlsx';
import { sanitizeCsvCell } from './utils';

export function parseSpreadsheetBuffer(buffer: Buffer): Array<Record<string, string>> {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return rawRows.map((row) => {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      clean[k.trim().toLowerCase().replace(/[\s_-]+/g, '_')] = String(v ?? '').trim();
    }
    return clean;
  });
}

export function buildXlsxBuffer(sheetName: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): Buffer {
  const data = [headers, ...rows.map((r) => r.map((v) => v ?? ''))];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildCsvString(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escape = (val: unknown) => {
    const safe = sanitizeCsvCell(val);
    if (/[",\n\r]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };
  return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}
