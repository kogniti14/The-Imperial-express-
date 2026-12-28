/**
 * Zero-dependency pure TypeScript OOXML (.xlsx) multi-sheet workbook builder.
 *
 * Uses `buildZipBuffer` (STORE + IEEE CRC-32) so Excel workbooks work reliably
 * on EVERY Node.js version (18/20/22+) and serverless/Hostinger runtime without
 * `exceljs`, `archiver`, `glob`, `minimatch`, or `unzipper` ever being required.
 *
 * Supports:
 * - Multiple worksheets with Excel-safe names (<= 31 chars, unique)
 * - Navy (#0B1730) bold header row, borders, alternating row shading
 * - Freeze panes (ySplit: 1) & Auto-filters
 * - Auto-fitted column widths
 * - Inline strings, numeric values, and real Excel formulas (`{ formula: "SUM(A2:A10)" }`)
 */
import { buildZipBuffer } from './zip-builder';

export type XlsxCellValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | { formula: string };

export interface XlsxSheetInput {
  name: string;
  headers: string[];
  rows: XlsxCellValue[][];
  /** 0-based column indices to append a bold SUM(...) total row for */
  sumColIndices?: number[];
  /** Disable autoFilter on key-value summary sheets if desired */
  autoFilter?: boolean;
  /** Optional explicit column widths */
  colWidths?: number[];
}

function escapeXml(raw: string): string {
  // Strip invalid XML 1.0 control chars except tab, LF, CR
  const cleaned = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return cleaned
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function colIndexToLetter(zeroBased: number): string {
  let n = zeroBased + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const base = (raw || 'Sheet')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';
  let name = base;
  let i = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` ${i}`;
    name = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    i += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

function buildStylesXml(): string {
  // style indices (xf):
  // 0: normal body (left, wrap, thin border)
  // 1: header (white bold, navy fill #0B1730, wrap, thin border)
  // 2: zebra row (left, wrap, light fill #F8FAFC, thin border)
  // 3: total row (bold, gold tint #FEF3C7, thin border)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="10"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0B1730"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B1730"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;
}

function renderCellXml(ref: string, value: XlsxCellValue, styleIdx: number): string {
  if (value === null || value === undefined || value === '') {
    return `<c r="${ref}" s="${styleIdx}"/>`;
  }
  if (typeof value === 'object' && 'formula' in value) {
    return `<c r="${ref}" s="${styleIdx}"><f>${escapeXml(value.formula)}</f></c>`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="${styleIdx}"><v>${value}</v></c>`;
  }
  if (typeof value === 'boolean') {
    return `<c r="${ref}" s="${styleIdx}" t="b"><v>${value ? 1 : 0}</v></c>`;
  }
  const str = String(value);
  return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(str)}</t></is></c>`;
}

function buildWorksheetXml(sheet: XlsxSheetInput): string {
  const colCount = Math.max(1, sheet.headers.length);
  const allRows: XlsxCellValue[][] = [...sheet.rows];
  let hasTotalRow = false;

  if (sheet.sumColIndices && sheet.sumColIndices.length > 0 && sheet.rows.length > 0) {
    const startRow = 2;
    const endRow = sheet.rows.length + 1;
    const totalRow: XlsxCellValue[] = new Array(colCount).fill('');
    totalRow[0] = 'TOTAL';
    for (const idx of sheet.sumColIndices) {
      if (idx >= 0 && idx < colCount) {
        const col = colIndexToLetter(idx);
        totalRow[idx] = { formula: `SUM(${col}${startRow}:${col}${endRow})` };
      }
    }
    allRows.push(totalRow);
    hasTotalRow = true;
  }

  // Auto-calculate readable column widths
  const widths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    if (sheet.colWidths && sheet.colWidths[c]) {
      widths.push(sheet.colWidths[c]);
      continue;
    }
    let maxLen = Math.max(12, String(sheet.headers[c] || '').length + 4);
    for (const r of sheet.rows.slice(0, 100)) {
      const v = r[c];
      if (v !== null && v !== undefined && typeof v !== 'object') {
        maxLen = Math.max(maxLen, Math.min(44, String(v).length + 3));
      }
    }
    widths.push(maxLen);
  }

  const colsXml = widths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const lastCol = colIndexToLetter(colCount - 1);
  const lastRowNum = Math.max(1, allRows.length + 1);

  const rowXmls: string[] = [];
  // Header row (row 1)
  const headerCells = sheet.headers.map((h, cIdx) => renderCellXml(`${colIndexToLetter(cIdx)}1`, h, 1)).join('');
  rowXmls.push(`<row r="1" ht="24" customHeight="1">${headerCells}</row>`);

  // Data rows
  allRows.forEach((r, rOffset) => {
    const rowNum = rOffset + 2;
    const isTotal = hasTotalRow && rOffset === allRows.length - 1;
    const styleIdx = isTotal ? 3 : rowNum % 2 === 1 ? 2 : 0;
    const cells: string[] = [];
    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      cells.push(renderCellXml(`${colIndexToLetter(cIdx)}${rowNum}`, r[cIdx], styleIdx));
    }
    rowXmls.push(`<row r="${rowNum}"${isTotal ? ' ht="20" customHeight="1"' : ''}>${cells.join('')}</row>`);
  });

  const filterEndRow = hasTotalRow ? Math.max(1, allRows.length) : lastRowNum;
  const autoFilterXml = sheet.autoFilter !== false ? `<autoFilter ref="A1:${lastCol}${filterEndRow}"/>` : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastCol}${lastRowNum}"/>
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="16"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowXmls.join('')}</sheetData>
  ${autoFilterXml}
</worksheet>`;
}

export function buildMultiSheetXlsx(sheets: XlsxSheetInput[]): Buffer {
  const used = new Set<string>();
  const normalizedSheets = (sheets.length > 0 ? sheets : [{ name: 'Sheet1', headers: ['Info'], rows: [['No data']] }]).map(
    (s) => ({ ...s, safeName: sanitizeSheetName(s.name, used) })
  );

  const files: Array<{ name: string; data: Buffer }> = [];

  // [Content_Types].xml
  const sheetOverrides = normalizedSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');
  files.push({
    name: '[Content_Types].xml',
    data: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
</Types>`,
      'utf8'
    ),
  });

  // _rels/.rels
  files.push({
    name: '_rels/.rels',
    data: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
      'utf8'
    ),
  });

  // xl/workbook.xml
  const sheetTags = normalizedSheets
    .map((s, i) => `<sheet name="${escapeXml(s.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  files.push({
    name: 'xl/workbook.xml',
    data: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetTags}</sheets>
</workbook>`,
      'utf8'
    ),
  });

  // xl/_rels/workbook.xml.rels
  const relTags = normalizedSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');
  const styleRelId = normalizedSheets.length + 1;
  files.push({
    name: 'xl/_rels/workbook.xml.rels',
    data: Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${relTags}
  <Relationship Id="rId${styleRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
      'utf8'
    ),
  });

  // xl/styles.xml
  files.push({
    name: 'xl/styles.xml',
    data: Buffer.from(buildStylesXml(), 'utf8'),
  });

  // xl/worksheets/sheetN.xml
  normalizedSheets.forEach((s, i) => {
    files.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(buildWorksheetXml(s), 'utf8'),
    });
  });

  // Notice: use raw forward slashes in zip entry names (avoid zip-builder replacing / with _)
  return buildZipBufferPreservePaths(files);
}

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBufferPreservePaths(files: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name.replace(/^\/+/, '').replace(/\\+/g, '/'), 'utf8');
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, file.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + size;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}
