import { buildMultiSheetXlsx } from './xlsx-builder';
import { sanitizeCsvCell } from './utils';

function normalizeKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s_-]+/g, '_');
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('text' in obj && obj.text !== undefined) return String(obj.text).trim();
    if ('result' in obj && obj.result !== undefined) return String(obj.result).trim();
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part: any) => String(part?.text ?? '')).join('').trim();
    }
  }
  return String(val).trim();
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export async function parseSpreadsheetBuffer(buffer: Buffer): Promise<Array<Record<string, string>>> {
  // Detect ZIP/XLSX magic bytes ("PK") vs plain-text CSV
  const isZip = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;

  if (!isZip) {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]).map(normalizeKey);
    return lines.slice(1).map((line) => {
      const cols = parseCsvLine(line);
      const clean: Record<string, string> = {};
      headers.forEach((h, idx) => {
        if (h) clean[h] = cols[idx] ?? '';
      });
      return clean;
    });
  }

  // Lazy-load ExcelJS ONLY when actually parsing an uploaded .xlsx file!
  // Keeps route imports fast & crash-free on every Node.js runtime.
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);
  const sheet = wb.worksheets[0];
  if (!sheet || sheet.rowCount < 2) return [];

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = normalizeKey(cellToString(cell.value));
  });

  const rows: Array<Record<string, string>> = [];
  for (let r = 2; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const clean: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((h, colNumber) => {
      if (!h) return;
      const val = cellToString(row.getCell(colNumber).value);
      if (val) hasValue = true;
      clean[h] = val;
    });
    if (hasValue) rows.push(clean);
  }
  return rows;
}

export async function buildXlsxBuffer(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): Promise<Buffer> {
  return buildMultiSheetXlsx([
    {
      name: sheetName,
      headers,
      rows,
    },
  ]);
}

export function buildCsvString(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const escape = (val: unknown) => {
    const safe = sanitizeCsvCell(val);
    if (/[",\n\r]/.test(safe)) {
      return `"${safe.replace(/"/g, '""')}"`;
    }
    return safe;
  };
  const lines = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ];
  return lines.join('\r\n');
}
