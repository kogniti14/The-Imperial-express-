import { PDFDocument, StandardFonts, rgb, PDFPage, PDFFont, PDFImage } from 'pdf-lib';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { decodePhotoDataUri } from './student-photo';
import { decodeBinaryDataUri } from './school-validation';
import { DEFAULT_COLLABORATION_ATTRIBUTION, normalizeAttribution } from './collaboration-branding';
import prisma from './prisma';

async function getPdfAttributionLabel(): Promise<string> {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key: 'dual_branding_attribution' } });
    return normalizeAttribution(row?.value);
  } catch {
    return DEFAULT_COLLABORATION_ATTRIBUTION;
  }
}

async function embedOfficialLogo(doc: PDFDocument, variant: 'full' | 'emblem' = 'emblem'): Promise<PDFImage | null> {
  try {
    const fileName = variant === 'full' ? 'imperial-express-logo.png' : 'imperial-express-emblem.png';
    const fullPath = path.join(process.cwd(), 'public', 'images', fileName);
    if (!fs.existsSync(fullPath)) return null;
    const bytes = fs.readFileSync(fullPath);
    return await doc.embedPng(bytes);
  } catch {
    return null;
  }
}

/**
 * Safely embeds an approved School Logo PNG/JPEG data URI into a PDFDocument.
 * NEVER falls back to any other school's logo or global logo.
 */
async function embedSchoolLogo(doc: PDFDocument, dataUri?: string | null): Promise<PDFImage | null> {
  if (!dataUri) return null;
  try {
    const dec = decodeBinaryDataUri(dataUri, false);
    if (!dec) return null;
    if (dec.mime === 'image/png') return await doc.embedPng(dec.buffer);
    if (dec.mime === 'image/jpeg') return await doc.embedJpg(dec.buffer);
    return null;
  } catch {
    return null;
  }
}

function drawImageFit(
  page: PDFPage,
  img: PDFImage,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  pad = 3
) {
  const maxW = Math.max(1, boxW - pad * 2);
  const maxH = Math.max(1, boxH - pad * 2);
  const ratio = Math.min(maxW / img.width, maxH / img.height);
  const w = img.width * ratio;
  const h = img.height * ratio;
  page.drawImage(img, {
    x: boxX + (boxW - w) / 2,
    y: boxY + (boxH - h) / 2,
    width: w,
    height: h,
  });
}

const NAVY = rgb(0.043, 0.09, 0.188); // #0B1730
const GOLD = rgb(0.773, 0.608, 0.22); // #C59B38
const GOLD_LIGHT = rgb(0.92, 0.85, 0.65);
const SLATE = rgb(0.32, 0.376, 0.478);
const INK = rgb(0.094, 0.133, 0.208);
const IVORY = rgb(0.985, 0.98, 0.96);
const WHITE = rgb(1, 1, 1);
const EMERALD = rgb(0.04, 0.49, 0.31);
const AMBER = rgb(0.75, 0.45, 0.04);

function sanitizePdfText(text: string | null | undefined): string {
  if (!text) return '';
  return String(text)
    .replace(/₹/g, 'INR ')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ');
}

function drawCenteredText(
  page: PDFPage,
  text: string,
  y: number,
  font: PDFFont,
  size: number,
  color = INK
) {
  const safe = sanitizePdfText(text);
  const width = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: (page.getWidth() - width) / 2,
    y,
    size,
    font,
    color,
  });
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = sanitizePdfText(text).split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function generateQrPng(data: string): Promise<Uint8Array> {
  const dataUrl = await QRCode.toDataURL(data, {
    width: 180,
    margin: 1,
    color: { dark: '#0B1730', light: '#FFFFFF' },
  });
  const base64 = dataUrl.split(',')[1];
  return Uint8Array.from(Buffer.from(base64, 'base64'));
}

export async function generateReceiptPdf(data: {
  regNumber: string;
  studentUid: string;
  studentName: string;
  parentName: string;
  email: string;
  mobile: string;
  schoolName: string;
  schoolCode?: string | null;
  schoolLogoDataUri?: string | null;
  classLevel: string;
  section: string;
  examTitle: string;
  examCode: string;
  examDate: string;
  academicSession: string;
  baseFee: number;
  discountAmount: number;
  finalFee: number;
  paymentRef: string;
  paymentMethod: string;
  paymentStatus: string;
  paidAt: string;
  verifyUrl: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Header Banner
  page.drawRectangle({ x: 0, y: 730, width: 595.28, height: 112, color: NAVY });
  page.drawRectangle({ x: 0, y: 726, width: 595.28, height: 4, color: GOLD });

  const receiptLogo = await embedOfficialLogo(doc, 'emblem');
  const schoolLogo = await embedSchoolLogo(doc, data.schoolLogoDataUri);
  const titleX = receiptLogo ? 104 : 40;
  if (receiptLogo) {
    page.drawRectangle({ x: 38, y: 752, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    drawImageFit(page, receiptLogo, 38, 752, 54, 54, 4);
  }

  page.drawText('THE IMPERIAL EXPRESS', { x: titleX, y: 790, size: 21, font: serifBold, color: GOLD_LIGHT });
  page.drawText('National Olympiad & Scholastic Assessment Council', { x: titleX, y: 770, size: 10, font: sans, color: WHITE });
  page.drawText('OFFICIAL REGISTRATION & FEE RECEIPT', { x: titleX, y: 747, size: 10.5, font: sansBold, color: GOLD });

  if (schoolLogo) {
    const attr = await getPdfAttributionLabel();
    page.drawRectangle({ x: 496, y: 752, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    drawImageFit(page, schoolLogo, 496, 752, 54, 54, 4);
    page.drawText(sanitizePdfText(`${attr} | ${data.schoolCode || data.schoolName}`).slice(0, 46), { x: 104, y: 734, size: 7, font: sansBold, color: GOLD_LIGHT });
  } else {
    page.drawRectangle({ x: 430, y: 752, width: 125, height: 48, color: rgb(0.08, 0.16, 0.31), borderColor: GOLD, borderWidth: 1 });
    page.drawText('STATUS', { x: 444, y: 782, size: 8, font: sans, color: GOLD_LIGHT });
    page.drawText(sanitizePdfText(data.paymentStatus), { x: 444, y: 764, size: 13, font: sansBold, color: WHITE });
  }

  // Reference Row
  page.drawRectangle({ x: 40, y: 660, width: 515, height: 46, color: IVORY, borderColor: GOLD_LIGHT, borderWidth: 1 });
  page.drawText('REGISTRATION NO.', { x: 54, y: 688, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.regNumber), { x: 54, y: 670, size: 12, font: sansBold, color: NAVY });
  page.drawText('STUDENT ID', { x: 245, y: 688, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.studentUid), { x: 245, y: 670, size: 11, font: sansBold, color: NAVY });
  page.drawText('PAYMENT STATUS', { x: 430, y: 688, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.paymentStatus), { x: 430, y: 670, size: 11, font: sansBold, color: data.paymentStatus === 'PAID' ? EMERALD : AMBER });

  // Candidate Details
  let y = 625;
  page.drawText('CANDIDATE & ACADEMIC DETAILS', { x: 40, y, size: 10, font: sansBold, color: NAVY });
  page.drawLine({ start: { x: 40, y: y - 5 }, end: { x: 555, y: y - 5 }, thickness: 1, color: GOLD });
  y -= 28;

  const rows: Array<[string, string]> = [
    ['Student Full Name', data.studentName],
    ['Parent / Guardian', data.parentName],
    ['Email Address', data.email],
    ['Mobile Number', data.mobile],
    ['Class & Section', `Class ${data.classLevel} - Section ${data.section}`],
    ['School Name', data.schoolCode ? `${data.schoolName} (${data.schoolCode})` : data.schoolName],
    ['Examination', `${data.examTitle} (${data.examCode})`],
    ['Scheduled Exam Date', data.examDate],
  ];

  for (const [label, value] of rows) {
    page.drawText(sanitizePdfText(label), { x: 48, y, size: 9.5, font: sansBold, color: SLATE });
    page.drawText(sanitizePdfText(value), { x: 210, y, size: 10, font: sans, color: INK });
    page.drawLine({ start: { x: 40, y: y - 7 }, end: { x: 555, y: y - 7 }, thickness: 0.4, color: rgb(0.9, 0.88, 0.83) });
    y -= 24;
  }

  // Fee Breakdown Table
  y -= 18;
  page.drawText('PAYMENT SUMMARY', { x: 40, y, size: 10, font: sansBold, color: NAVY });
  page.drawLine({ start: { x: 40, y: y - 5 }, end: { x: 555, y: y - 5 }, thickness: 1, color: GOLD });
  y -= 28;

  page.drawRectangle({ x: 40, y: y - 4, width: 515, height: 22, color: NAVY });
  page.drawText('DESCRIPTION', { x: 52, y: y + 3, size: 9, font: sansBold, color: WHITE });
  page.drawText('AMOUNT (INR)', { x: 465, y: y + 3, size: 9, font: sansBold, color: WHITE });
  y -= 24;

  const feeRows: Array<[string, string]> = [
    [`Examination Registration Fee - ${data.examCode}`, `INR ${data.baseFee.toFixed(2)}`],
    ['Scholarship / Coupon Discount', `- INR ${data.discountAmount.toFixed(2)}`],
  ];
  for (const [desc, amt] of feeRows) {
    page.drawText(sanitizePdfText(desc), { x: 52, y, size: 10, font: sans, color: INK });
    page.drawText(amt, { x: 465, y, size: 10, font: sans, color: INK });
    y -= 22;
  }

  page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 26, color: IVORY, borderColor: GOLD, borderWidth: 1 });
  page.drawText('TOTAL AMOUNT PAID', { x: 52, y: y + 3, size: 10.5, font: sansBold, color: NAVY });
  page.drawText(`INR ${data.finalFee.toFixed(2)}`, { x: 465, y: y + 3, size: 11, font: sansBold, color: NAVY });

  y -= 42;
  page.drawText(`Transaction Ref: ${sanitizePdfText(data.paymentRef)}`, { x: 48, y, size: 9, font: sans, color: SLATE });
  page.drawText(`Payment Method: ${sanitizePdfText(data.paymentMethod)}`, { x: 280, y, size: 9, font: sans, color: SLATE });
  y -= 16;
  page.drawText(`Receipt Date: ${sanitizePdfText(data.paidAt)}`, { x: 48, y, size: 9, font: sans, color: SLATE });

  // QR Verification Box
  const qrBytes = await generateQrPng(data.verifyUrl);
  const qrImage = await doc.embedPng(qrBytes);
  page.drawRectangle({ x: 40, y: 110, width: 515, height: 96, color: IVORY, borderColor: GOLD_LIGHT, borderWidth: 1 });
  page.drawImage(qrImage, { x: 52, y: 118, width: 80, height: 80 });
  page.drawText('AUTHENTICITY VERIFICATION', { x: 148, y: 175, size: 9.5, font: sansBold, color: NAVY });
  page.drawText('Scan the QR code to verify this registration receipt on the official portal.', { x: 148, y: 158, size: 9, font: sans, color: SLATE });
  page.drawText('This is a computer-generated receipt and requires no physical signature.', { x: 148, y: 140, size: 8.5, font: serif, color: SLATE });
  page.drawText('Keep your Registration Number safe for admit card and result lookup.', { x: 148, y: 126, size: 8.5, font: serif, color: SLATE });

  // Footer
  page.drawRectangle({ x: 0, y: 0, width: 595.28, height: 48, color: NAVY });
  drawCenteredText(
    page,
    'THE IMPERIAL EXPRESS  |  Academic Excellence & Scholastic Assessment  |  info@theimperialexpress.com',
    20,
    sans,
    8.5,
    GOLD_LIGHT
  );

  return doc.save();
}

export async function generateAdmitCardPdf(data: {
  rollNumber: string;
  regNumber: string;
  studentName: string;
  parentName: string;
  schoolName: string;
  schoolCode?: string | null;
  schoolLogoDataUri?: string | null;
  classLevel: string;
  section: string;
  examTitle: string;
  examCode: string;
  subject: string;
  examDate: string;
  examTimeSlot: string;
  durationMinutes: number;
  centreName: string;
  centreAddress: string;
  seatNumber: string;
  academicSession: string;
  instructions: string[];
  verifyUrl: string;
  studentPhotoDataUri?: string | null;
  studentPhotoStatus?: string | null;
  isSnapshotBranding?: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Outer Frame
  page.drawRectangle({ x: 24, y: 24, width: 547.28, height: 793.89, borderColor: NAVY, borderWidth: 2 });
  page.drawRectangle({ x: 30, y: 30, width: 535.28, height: 781.89, borderColor: GOLD, borderWidth: 1 });

  // Dual-Branded Header
  page.drawRectangle({ x: 30, y: 716, width: 535.28, height: 95.89, color: NAVY });
  const admitLogo = await embedOfficialLogo(doc, 'emblem');
  const schoolLogo = await embedSchoolLogo(doc, data.schoolLogoDataUri);

  if (admitLogo) {
    page.drawRectangle({ x: 44, y: 738, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1.2 });
    drawImageFit(page, admitLogo, 44, 738, 54, 54, 4);
    page.drawText('COUNCIL LOGO', { x: 45, y: 726, size: 5.5, font: sansBold, color: GOLD_LIGHT });
  }
  if (schoolLogo) {
    page.drawRectangle({ x: 497, y: 738, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1.2 });
    drawImageFit(page, schoolLogo, 497, 738, 54, 54, 4);
    page.drawText(sanitizePdfText(data.schoolCode || 'SCHOOL LOGO').slice(0, 12), {
      x: 497,
      y: 726,
      size: 5.5,
      font: sansBold,
      color: GOLD_LIGHT,
    });
  }

  drawCenteredText(page, 'THE IMPERIAL EXPRESS', 779, serifBold, 22, GOLD_LIGHT);
  drawCenteredText(page, `ADMIT CARD / HALL TICKET  -  SESSION ${data.academicSession}`, 758, sansBold, 10, WHITE);
  drawCenteredText(page, data.examTitle.toUpperCase(), 739, sansBold, 9.5, GOLD);
  if (schoolLogo) {
    const attr = await getPdfAttributionLabel();
    drawCenteredText(
      page,
      `${attr}: ${data.schoolName}${data.isSnapshotBranding ? ' (Archived Seal)' : ''}`,
      724,
      sansBold,
      7,
      GOLD_LIGHT
    );
  }

  // Roll Number Strip
  page.drawRectangle({ x: 46, y: 656, width: 503, height: 46, color: IVORY, borderColor: GOLD, borderWidth: 1 });
  page.drawText('ROLL NUMBER', { x: 60, y: 686, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.rollNumber), { x: 60, y: 666, size: 15, font: sansBold, color: NAVY });

  page.drawText('REGISTRATION NO.', { x: 260, y: 686, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.regNumber), { x: 260, y: 668, size: 11.5, font: sansBold, color: NAVY });

  page.drawText('SEAT NO.', { x: 455, y: 686, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.seatNumber || 'TBA'), { x: 455, y: 668, size: 12, font: sansBold, color: NAVY });

  // Candidate Box + Centralized Passport Photograph
  const boxX = 446;
  const boxY = 502;
  const boxW = 103;
  const boxH = 132;
  page.drawRectangle({ x: boxX, y: boxY, width: boxW, height: boxH, color: IVORY, borderColor: NAVY, borderWidth: 1 });
  let embeddedPhoto: PDFImage | null = null;
  if (data.studentPhotoDataUri) {
    try {
      const dec = decodePhotoDataUri(data.studentPhotoDataUri);
      if (dec?.mime === 'image/jpeg') embeddedPhoto = await doc.embedJpg(dec.buffer);
      else if (dec?.mime === 'image/png') embeddedPhoto = await doc.embedPng(dec.buffer);
    } catch {
      embeddedPhoto = null;
    }
  }
  if (embeddedPhoto) {
    drawImageFit(page, embeddedPhoto, boxX, boxY, boxW, boxH, 4);
    if (data.studentPhotoStatus === 'VERIFIED') {
      page.drawRectangle({ x: boxX, y: boxY - 13, width: boxW, height: 12, color: NAVY });
      page.drawText('PHOTO VERIFIED', { x: boxX + 20, y: boxY - 10, size: 6.5, font: sansBold, color: GOLD_LIGHT });
    }
  } else {
    page.drawText('CANDIDATE', { x: 468, y: 576, size: 8, font: sansBold, color: SLATE });
    page.drawText('PHOTOGRAPH', { x: 465, y: 564, size: 8, font: sansBold, color: SLATE });
    page.drawText('(Photo Pending)', { x: 467, y: 548, size: 7.5, font: sans, color: SLATE });
  }

  let y = 620;
  const info: Array<[string, string]> = [
    ['Candidate Name', data.studentName],
    ['Parent / Guardian', data.parentName],
    ['Class & Section', `Class ${data.classLevel} - Section ${data.section}`],
    ['School Name', data.schoolCode ? `${data.schoolName} (${data.schoolCode})` : data.schoolName],
    ['Subject', data.subject],
    ['Exam Code', data.examCode],
  ];
  for (const [k, v] of info) {
    page.drawText(sanitizePdfText(k), { x: 52, y, size: 9, font: sansBold, color: SLATE });
    page.drawText(sanitizePdfText(v), { x: 175, y, size: 10, font: sansBold, color: INK });
    page.drawLine({ start: { x: 48, y: y - 7 }, end: { x: 432, y: y - 7 }, thickness: 0.5, color: GOLD_LIGHT });
    y -= 23;
  }

  // Schedule & Centre
  y = 468;
  page.drawRectangle({ x: 46, y: y - 78, width: 503, height: 100, color: IVORY, borderColor: GOLD_LIGHT, borderWidth: 1 });
  page.drawText('EXAMINATION SCHEDULE & CENTRE DETAILS', { x: 60, y: y + 4, size: 9.5, font: sansBold, color: NAVY });
  page.drawText(`Date: ${sanitizePdfText(data.examDate)}`, { x: 60, y: y - 16, size: 10, font: sansBold, color: INK });
  page.drawText('Reporting Time: 30 minutes prior', { x: 290, y: y - 16, size: 9.5, font: sans, color: SLATE });
  page.drawText(`Time Slot: ${sanitizePdfText(data.examTimeSlot)} (${data.durationMinutes} min)`, { x: 60, y: y - 34, size: 9.5, font: sans, color: INK });
  page.drawText(`Centre: ${sanitizePdfText(data.centreName)}`, { x: 60, y: y - 52, size: 9.5, font: sansBold, color: NAVY });
  page.drawText(`Address: ${sanitizePdfText(data.centreAddress)}`, { x: 60, y: y - 68, size: 9, font: sans, color: SLATE });

  // Instructions
  y = 352;
  page.drawText('IMPORTANT CANDIDATE INSTRUCTIONS', { x: 48, y, size: 10, font: sansBold, color: NAVY });
  page.drawLine({ start: { x: 48, y: y - 5 }, end: { x: 548, y: y - 5 }, thickness: 1, color: GOLD });
  y -= 22;

  for (let i = 0; i < data.instructions.length; i++) {
    const lines = wrapText(`${i + 1}. ${data.instructions[i]}`, sans, 8.8, 495);
    for (const line of lines) {
      page.drawText(line, { x: 52, y, size: 8.8, font: sans, color: INK });
      y -= 13;
    }
    y -= 2;
  }

  // QR + Signature Row
  const qrBytes = await generateQrPng(data.verifyUrl);
  const qrImage = await doc.embedPng(qrBytes);
  page.drawImage(qrImage, { x: 54, y: 66, width: 88, height: 88 });
  page.drawText('SCAN TO VERIFY', { x: 62, y: 52, size: 7.5, font: sansBold, color: NAVY });

  page.drawLine({ start: { x: 215, y: 84 }, end: { x: 350, y: 84 }, thickness: 0.8, color: NAVY });
  page.drawText('Candidate Signature', { x: 240, y: 70, size: 8.5, font: sans, color: SLATE });

  page.drawLine({ start: { x: 390, y: 84 }, end: { x: 538, y: 84 }, thickness: 0.8, color: NAVY });
  page.drawText('Controller of Examinations', { x: 406, y: 70, size: 8.5, font: sansBold, color: NAVY });
  page.drawText('The Imperial Express', { x: 422, y: 58, size: 7.5, font: sans, color: GOLD });

  return doc.save();
}

export async function generateCertificatePdf(data: {
  certificateNumber: string;
  verificationCode: string;
  categoryLabel: string;
  recipientName: string;
  schoolName: string;
  schoolCode?: string | null;
  schoolLogoDataUri?: string | null;
  isSnapshotBranding?: boolean;
  classLevel?: string | null;
  examinationTitle?: string | null;
  achievementText: string;
  rankText?: string | null;
  academicSession: string;
  issueDate: string;
  signatoryName: string;
  signatoryTitle: string;
  secondSignName?: string | null;
  secondSignRole?: string | null;
  verifyUrl: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([841.89, 595.28]); // A4 Landscape
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const serifItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Cream background
  page.drawRectangle({ x: 0, y: 0, width: 841.89, height: 595.28, color: IVORY });

  // Double prestige border
  page.drawRectangle({ x: 22, y: 22, width: 797.89, height: 551.28, borderColor: NAVY, borderWidth: 4 });
  page.drawRectangle({ x: 32, y: 32, width: 777.89, height: 531.28, borderColor: GOLD, borderWidth: 1.8 });
  page.drawRectangle({ x: 38, y: 38, width: 765.89, height: 519.28, borderColor: GOLD_LIGHT, borderWidth: 0.7 });

  // Corner accents
  for (const [cx, cy] of [
    [22, 545], [791, 545], [22, 22], [791, 22],
  ]) {
    page.drawRectangle({ x: cx, y: cy, width: 28, height: 28, color: NAVY });
    page.drawRectangle({ x: cx + 6, y: cy + 6, width: 16, height: 16, color: GOLD });
  }

  // Automatic Dual-Branded Header: THE IMPERIAL EXPRESS + School's OWN Approved Logo
  const certFullLogo = await embedOfficialLogo(doc, 'full');
  const certEmblem = await embedOfficialLogo(doc, 'emblem');
  const schoolLogo = await embedSchoolLogo(doc, data.schoolLogoDataUri);

  if (schoolLogo) {
    const attr = await getPdfAttributionLabel();
    // Side-by-side prestigious dual branding centered at top
    const boxSize = 70;
    const leftX = 310;
    const rightX = 462;
    const logoY = 456;

    page.drawRectangle({ x: leftX, y: logoY, width: boxSize, height: boxSize, color: WHITE, borderColor: GOLD, borderWidth: 1.4 });
    if (certEmblem) drawImageFit(page, certEmblem, leftX, logoY, boxSize, boxSize, 6);

    // Collaboration attribution centered between BOTH logos
    drawCenteredText(page, attr.replace(/ WITH$/, ''), logoY + 38, sansBold, 6.2, GOLD);
    if (attr.endsWith(' WITH')) {
      drawCenteredText(page, 'WITH', logoY + 28, sansBold, 6.2, GOLD);
    }

    page.drawRectangle({ x: rightX, y: logoY, width: boxSize, height: boxSize, color: WHITE, borderColor: GOLD, borderWidth: 1.4 });
    drawImageFit(page, schoolLogo, rightX, logoY, boxSize, boxSize, 6);

    drawCenteredText(page, `THE IMPERIAL EXPRESS  ${attr}  ${data.schoolName.toUpperCase()}`, 438, serifBold, 11.5, NAVY);
    drawCenteredText(
      page,
      `NATIONAL OLYMPIAD & SCHOLASTIC ASSESSMENT COUNCIL${data.schoolCode ? `  |  SCHOOL CODE: ${data.schoolCode}` : ''}`,
      422,
      sansBold,
      7.8,
      GOLD
    );
  } else if (certFullLogo) {
    const logoW = 240;
    const logoH = (logoW * 252) / 894;
    page.drawImage(certFullLogo, { x: (841.89 - logoW) / 2, y: 454, width: logoW, height: logoH });
    drawCenteredText(page, 'NATIONAL OLYMPIAD & SCHOLASTIC ASSESSMENT COUNCIL', 428, sansBold, 8.5, GOLD);
  } else {
    page.drawCircle({ x: 420.94, y: 500, size: 28, color: NAVY, borderColor: GOLD, borderWidth: 2 });
    drawCenteredText(page, 'IE', 492, serifBold, 20, GOLD_LIGHT);
    drawCenteredText(page, 'THE IMPERIAL EXPRESS', 446, serifBold, 22, NAVY);
    drawCenteredText(page, 'NATIONAL OLYMPIAD & SCHOLASTIC ASSESSMENT COUNCIL', 428, sansBold, 8.5, GOLD);
  }

  // Certificate Category Ribbon
  page.drawRectangle({ x: 240, y: 380, width: 361.89, height: 30, color: NAVY, borderColor: GOLD, borderWidth: 1 });
  drawCenteredText(page, data.categoryLabel.toUpperCase(), 390, sansBold, 12.5, GOLD_LIGHT);

  // Citation
  drawCenteredText(page, 'This certificate is proudly conferred upon', 346, serifItalic, 14, SLATE);

  // Recipient Name
  drawCenteredText(page, data.recipientName, 302, serifBold, 34, NAVY);
  page.drawLine({ start: { x: 185, y: 292 }, end: { x: 656.89, y: 292 }, thickness: 1.2, color: GOLD });

  // School & Class line
  const schoolMeta = [
    data.classLevel ? `Class ${data.classLevel}` : null,
    data.schoolName || null,
    `Session ${data.academicSession}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  drawCenteredText(page, schoolMeta, 270, sansBold, 10.5, SLATE);

  // Achievement Body
  const lines = wrapText(data.achievementText, serif, 14, 620);
  let textY = 234;
  for (const line of lines.slice(0, 3)) {
    drawCenteredText(page, line, textY, serif, 14, INK);
    textY -= 20;
  }

  if (data.rankText) {
    drawCenteredText(page, data.rankText, textY - 4, sansBold, 12, GOLD);
  }

  // Bottom Row: Signatories + QR Verification
  const qrBytes = await generateQrPng(data.verifyUrl);
  const qrImage = await doc.embedPng(qrBytes);
  page.drawImage(qrImage, { x: 78, y: 74, width: 76, height: 76 });
  page.drawText(`Cert No: ${sanitizePdfText(data.certificateNumber)}`, { x: 164, y: 126, size: 8, font: sansBold, color: NAVY });
  page.drawText(`Verify ID: ${sanitizePdfText(data.verificationCode)}`, { x: 164, y: 112, size: 8, font: sans, color: SLATE });
  page.drawText(`Issued: ${sanitizePdfText(data.issueDate)}${data.isSnapshotBranding ? ' · Sealed Logo' : ''}`, { x: 164, y: 98, size: 8, font: sans, color: SLATE });
  page.drawText('Scan QR to authenticate online', { x: 164, y: 82, size: 7.5, font: serifItalic, color: GOLD });

  // Signatory 1
  page.drawLine({ start: { x: 405, y: 112 }, end: { x: 565, y: 112 }, thickness: 0.9, color: NAVY });
  page.drawText(sanitizePdfText(data.signatoryName), { x: 412, y: 96, size: 9.5, font: serifBold, color: NAVY });
  page.drawText(sanitizePdfText(data.signatoryTitle), { x: 412, y: 83, size: 8, font: sans, color: SLATE });

  // Signatory 2
  if (data.secondSignName) {
    page.drawLine({ start: { x: 602, y: 112 }, end: { x: 762, y: 112 }, thickness: 0.9, color: NAVY });
    page.drawText(sanitizePdfText(data.secondSignName), { x: 610, y: 96, size: 9.5, font: serifBold, color: NAVY });
    page.drawText(sanitizePdfText(data.secondSignRole || 'Academic Council'), { x: 610, y: 83, size: 8, font: sans, color: SLATE });
  }

  return doc.save();
}

/**
 * Dual-Branded Student Identity Card PDF (A6 Landscape-friendly card layout centered on crisp page).
 */
export async function generateStudentIdCardPdf(data: {
  studentUid: string;
  studentName: string;
  classLevel: string;
  section: string;
  parentName: string;
  parentMobile: string;
  academicSession: string;
  schoolName: string;
  schoolCode?: string | null;
  udiseCode?: string | null;
  cityState: string;
  studentPhotoDataUri?: string | null;
  studentPhotoStatus?: string | null;
  schoolLogoDataUri?: string | null;
  verifyUrl: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([460, 290]); // Clean ID Card landscape format
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 0, y: 0, width: 460, height: 290, color: IVORY });
  page.drawRectangle({ x: 6, y: 6, width: 448, height: 278, borderColor: NAVY, borderWidth: 2 });
  page.drawRectangle({ x: 10, y: 10, width: 440, height: 270, borderColor: GOLD, borderWidth: 0.9 });

  // Dual-Branded Top Strip
  page.drawRectangle({ x: 10, y: 214, width: 440, height: 66, color: NAVY });
  page.drawRectangle({ x: 10, y: 211, width: 440, height: 3, color: GOLD });

  const councilLogo = await embedOfficialLogo(doc, 'emblem');
  const schoolLogo = await embedSchoolLogo(doc, data.schoolLogoDataUri);

  if (councilLogo) {
    page.drawRectangle({ x: 20, y: 223, width: 46, height: 46, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    drawImageFit(page, councilLogo, 20, 223, 46, 46, 3);
  }
  if (schoolLogo) {
    page.drawRectangle({ x: 394, y: 223, width: 46, height: 46, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    drawImageFit(page, schoolLogo, 394, 223, 46, 46, 3);
  }

  const idAttr = schoolLogo ? await getPdfAttributionLabel() : '';
  drawCenteredText(page, 'THE IMPERIAL EXPRESS', 257, serifBold, 14, GOLD_LIGHT);
  drawCenteredText(page, 'OFFICIAL STUDENT IDENTITY CARD', 244, sansBold, 7.6, WHITE);
  drawCenteredText(
    page,
    schoolLogo
      ? `${idAttr}: ${data.schoolName.slice(0, 34)}${data.schoolCode ? ` (${data.schoolCode})` : ''}`
      : `${data.schoolName.slice(0, 44)}${data.schoolCode ? ` (${data.schoolCode})` : ''}`,
    229,
    sansBold,
    6.4,
    GOLD
  );

  // Student Photo
  const px = 22;
  const py = 74;
  const pw = 88;
  const ph = 112;
  page.drawRectangle({ x: px, y: py, width: pw, height: ph, color: WHITE, borderColor: NAVY, borderWidth: 1.1 });
  let photo: PDFImage | null = null;
  if (data.studentPhotoDataUri) {
    try {
      const dec = decodePhotoDataUri(data.studentPhotoDataUri);
      if (dec?.mime === 'image/jpeg') photo = await doc.embedJpg(dec.buffer);
      else if (dec?.mime === 'image/png') photo = await doc.embedPng(dec.buffer);
    } catch {
      photo = null;
    }
  }
  if (photo) {
    drawImageFit(page, photo, px, py, pw, ph, 3);
  } else {
    page.drawText('PHOTO', { x: px + 28, y: py + 58, size: 8, font: sansBold, color: SLATE });
    page.drawText('PENDING', { x: px + 24, y: py + 45, size: 8, font: sansBold, color: AMBER });
  }
  if (data.studentPhotoStatus === 'VERIFIED' && photo) {
    page.drawRectangle({ x: px, y: py - 12, width: pw, height: 11, color: EMERALD });
    page.drawText('PHOTO VERIFIED', { x: px + 14, y: py - 9, size: 6, font: sansBold, color: WHITE });
  }

  // Details
  let dy = 176;
  const details: Array<[string, string]> = [
    ['Student Name', data.studentName],
    ['Student ID', data.studentUid],
    ['Class / Section', `Class ${data.classLevel} - ${data.section}`],
    ['Parent / Guardian', data.parentName],
    ['Contact', data.parentMobile],
    ['Session', data.academicSession],
    ['School Code', data.schoolCode || 'Independent'],
    ['Location', data.cityState],
  ];
  if (data.udiseCode) {
    details.splice(7, 0, ['UDISE Code', data.udiseCode]);
  }
  for (const [k, v] of details) {
    page.drawText(sanitizePdfText(k), { x: 126, y: dy, size: 7.5, font: sansBold, color: SLATE });
    page.drawText(sanitizePdfText(v).slice(0, 30), { x: 206, y: dy, size: 8.5, font: sansBold, color: NAVY });
    dy -= 16;
  }

  // QR code on right
  const qrBytes = await generateQrPng(data.verifyUrl);
  const qrImg = await doc.embedPng(qrBytes);
  page.drawRectangle({ x: 368, y: 74, width: 70, height: 70, color: WHITE, borderColor: GOLD, borderWidth: 0.8 });
  page.drawImage(qrImg, { x: 372, y: 78, width: 62, height: 62 });
  page.drawText('SCAN TO VERIFY', { x: 372, y: 62, size: 6.2, font: sansBold, color: NAVY });

  // Footer
  page.drawRectangle({ x: 10, y: 10, width: 440, height: 24, color: NAVY });
  drawCenteredText(
    page,
    'Dual-Branded Official Scholar ID  |  One Student = One School = Verified Identity  |  theimperialexpress.com',
    19,
    sans,
    6.4,
    GOLD_LIGHT
  );

  return doc.save();
}

/**
 * Dual-Branded Result Card / Mark Sheet PDF.
 */
export async function generateResultCardPdf(data: {
  studentUid: string;
  studentName: string;
  parentName: string;
  schoolName: string;
  schoolCode?: string | null;
  classLevel: string;
  section: string;
  rollNumber: string;
  regNumber: string;
  examTitle: string;
  examCode: string;
  academicSession: string;
  marksObtained: number;
  totalMarks: number;
  percentage: number;
  status: string;
  achievementCategory?: string | null;
  nationalRank?: number | null;
  stateRank?: number | null;
  districtRank?: number | null;
  classRank?: number | null;
  schoolRank?: number | null;
  subjectBreakdown: Array<{ topic: string; obtained: number; total: number }>;
  publishedDate: string;
  studentPhotoDataUri?: string | null;
  schoolLogoDataUri?: string | null;
  isSnapshotBranding?: boolean;
  verifyUrl: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 24, y: 24, width: 547.28, height: 793.89, borderColor: NAVY, borderWidth: 2 });
  page.drawRectangle({ x: 30, y: 30, width: 535.28, height: 781.89, borderColor: GOLD, borderWidth: 1 });

  // Dual-Branded Header
  page.drawRectangle({ x: 30, y: 716, width: 535.28, height: 95.89, color: NAVY });
  const councilLogo = await embedOfficialLogo(doc, 'emblem');
  const schoolLogo = await embedSchoolLogo(doc, data.schoolLogoDataUri);

  if (councilLogo) {
    page.drawRectangle({ x: 44, y: 738, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1.2 });
    drawImageFit(page, councilLogo, 44, 738, 54, 54, 4);
  }
  if (schoolLogo) {
    page.drawRectangle({ x: 497, y: 738, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1.2 });
    drawImageFit(page, schoolLogo, 497, 738, 54, 54, 4);
  }
  drawCenteredText(page, 'THE IMPERIAL EXPRESS', 779, serifBold, 22, GOLD_LIGHT);
  drawCenteredText(page, `OFFICIAL RESULT CARD / MARK SHEET  -  SESSION ${data.academicSession}`, 758, sansBold, 10, WHITE);
  drawCenteredText(page, data.examTitle.toUpperCase(), 739, sansBold, 9.5, GOLD);
  if (schoolLogo) {
    const attr = await getPdfAttributionLabel();
    drawCenteredText(
      page,
      `${attr}: ${data.schoolName}${data.schoolCode ? ` (${data.schoolCode})` : ''}${data.isSnapshotBranding ? ' - Sealed Seal' : ''}`,
      724,
      sansBold,
      7,
      GOLD_LIGHT
    );
  }

  // Student info + Photo
  const photoBoxX = 456;
  const photoBoxY = 576;
  page.drawRectangle({ x: photoBoxX, y: photoBoxY, width: 90, height: 112, color: IVORY, borderColor: NAVY, borderWidth: 1 });
  let photo: PDFImage | null = null;
  if (data.studentPhotoDataUri) {
    try {
      const dec = decodePhotoDataUri(data.studentPhotoDataUri);
      if (dec?.mime === 'image/jpeg') photo = await doc.embedJpg(dec.buffer);
      else if (dec?.mime === 'image/png') photo = await doc.embedPng(dec.buffer);
    } catch {
      photo = null;
    }
  }
  if (photo) drawImageFit(page, photo, photoBoxX, photoBoxY, 90, 112, 3);
  else page.drawText('Photo Pending', { x: photoBoxX + 16, y: photoBoxY + 52, size: 7.5, font: sans, color: SLATE });

  let y = 672;
  const infoRows: Array<[string, string]> = [
    ['Candidate Name', data.studentName],
    ['Student UID', data.studentUid],
    ['Roll / Reg. No.', `${data.rollNumber}  /  ${data.regNumber}`],
    ['Class & Section', `Class ${data.classLevel} - Section ${data.section}`],
    ['School', data.schoolCode ? `${data.schoolName} (${data.schoolCode})` : data.schoolName],
    ['Published Date', data.publishedDate],
  ];
  for (const [k, v] of infoRows) {
    page.drawText(sanitizePdfText(k), { x: 48, y, size: 9, font: sansBold, color: SLATE });
    page.drawText(sanitizePdfText(v), { x: 164, y, size: 9.8, font: sansBold, color: INK });
    page.drawLine({ start: { x: 46, y: y - 6 }, end: { x: 440, y: y - 6 }, thickness: 0.4, color: GOLD_LIGHT });
    y -= 20;
  }

  // Big Score Summary Card
  page.drawRectangle({ x: 46, y: 492, width: 503, height: 64, color: IVORY, borderColor: GOLD, borderWidth: 1.2 });
  page.drawText('MARKS OBTAINED', { x: 64, y: 536, size: 8, font: sansBold, color: SLATE });
  page.drawText(`${data.marksObtained} / ${data.totalMarks}`, { x: 64, y: 510, size: 20, font: serifBold, color: NAVY });

  page.drawText('PERCENTAGE', { x: 245, y: 536, size: 8, font: sansBold, color: SLATE });
  page.drawText(`${data.percentage}%`, { x: 245, y: 510, size: 20, font: serifBold, color: GOLD });

  page.drawText('RESULT STATUS', { x: 392, y: 536, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.status), { x: 392, y: 512, size: 15, font: sansBold, color: data.status === 'FAIL' ? rgb(0.7, 0.1, 0.15) : EMERALD });
  if (data.achievementCategory) {
    page.drawText(sanitizePdfText(data.achievementCategory).slice(0, 26), { x: 392, y: 499, size: 7.5, font: sansBold, color: NAVY });
  }

  // Ranks Strip
  const rankItems: Array<[string, number | null | undefined]> = [
    ['NATIONAL RANK', data.nationalRank],
    ['STATE RANK', data.stateRank],
    ['DISTRICT RANK', data.districtRank],
    ['CLASS RANK', data.classRank],
    ['SCHOOL RANK', data.schoolRank],
  ];
  const rw = 96;
  rankItems.forEach(([label, val], idx) => {
    const rx = 46 + idx * 101.7;
    page.drawRectangle({ x: rx, y: 422, width: rw, height: 54, color: WHITE, borderColor: GOLD_LIGHT, borderWidth: 0.9 });
    page.drawText(label, { x: rx + 8, y: 460, size: 6.8, font: sansBold, color: SLATE });
    page.drawText(val ? `#${val}` : '-', { x: rx + 8, y: 434, size: 17, font: serifBold, color: idx === 0 ? GOLD : NAVY });
  });

  // Subject/Section Breakdown
  y = 390;
  page.drawText('SECTION-WISE MARKS BREAKDOWN', { x: 48, y, size: 10, font: sansBold, color: NAVY });
  page.drawLine({ start: { x: 48, y: y - 5 }, end: { x: 548, y: y - 5 }, thickness: 1, color: GOLD });
  y -= 26;

  if (data.subjectBreakdown.length > 0) {
    page.drawRectangle({ x: 46, y: y - 4, width: 503, height: 22, color: NAVY });
    page.drawText('SECTION / TOPIC', { x: 56, y: y + 3, size: 8.5, font: sansBold, color: WHITE });
    page.drawText('OBTAINED', { x: 350, y: y + 3, size: 8.5, font: sansBold, color: WHITE });
    page.drawText('TOTAL', { x: 420, y: y + 3, size: 8.5, font: sansBold, color: WHITE });
    page.drawText('%', { x: 495, y: y + 3, size: 8.5, font: sansBold, color: WHITE });
    y -= 22;
    for (const sec of data.subjectBreakdown.slice(0, 8)) {
      const pct = Math.round((sec.obtained / Math.max(sec.total, 1)) * 100);
      page.drawText(sanitizePdfText(sec.topic).slice(0, 44), { x: 56, y, size: 9, font: sans, color: INK });
      page.drawText(String(sec.obtained), { x: 356, y, size: 9, font: sansBold, color: NAVY });
      page.drawText(String(sec.total), { x: 426, y, size: 9, font: sans, color: SLATE });
      page.drawText(`${pct}%`, { x: 494, y, size: 9, font: sansBold, color: GOLD });
      page.drawLine({ start: { x: 46, y: y - 6 }, end: { x: 549, y: y - 6 }, thickness: 0.4, color: GOLD_LIGHT });
      y -= 20;
    }
  } else {
    page.drawText(`Consolidated Assessment Score: ${data.marksObtained} out of ${data.totalMarks} (${data.percentage}%)`, {
      x: 56,
      y,
      size: 9.5,
      font: sans,
      color: SLATE,
    });
  }

  // QR + Signatory
  const qrBytes = await generateQrPng(data.verifyUrl);
  const qrImg = await doc.embedPng(qrBytes);
  page.drawImage(qrImg, { x: 54, y: 66, width: 82, height: 82 });
  page.drawText('SCAN TO VERIFY', { x: 60, y: 52, size: 7.2, font: sansBold, color: NAVY });

  page.drawLine({ start: { x: 382, y: 86 }, end: { x: 536, y: 86 }, thickness: 0.9, color: NAVY });
  page.drawText('Controller of Examinations', { x: 400, y: 72, size: 8.8, font: sansBold, color: NAVY });
  page.drawText('The Imperial Express', { x: 416, y: 59, size: 7.5, font: sans, color: GOLD });

  return doc.save();
}

/**
 * Dual-Branded Student Profile Dossier PDF.
 */
export async function generateStudentProfilePdf(data: {
  studentUid: string;
  studentName: string;
  classLevel: string;
  section: string;
  dob: string;
  parentName: string;
  parentMobile: string;
  email: string;
  schoolName: string;
  schoolCode?: string | null;
  udiseCode?: string | null;
  address: string;
  academicSession: string;
  studentPhotoDataUri?: string | null;
  studentPhotoStatus?: string | null;
  schoolLogoDataUri?: string | null;
  registrations: Array<{ exam: string; regNumber: string; rollNumber: string; paymentStatus: string; score: string }>;
  certificates: Array<{ certNo: string; category: string; verifyCode: string; issueDate: string }>;
  verifyUrl: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 24, y: 24, width: 547.28, height: 793.89, borderColor: NAVY, borderWidth: 2 });
  page.drawRectangle({ x: 30, y: 30, width: 535.28, height: 781.89, borderColor: GOLD, borderWidth: 1 });

  page.drawRectangle({ x: 30, y: 720, width: 535.28, height: 91.89, color: NAVY });
  const councilLogo = await embedOfficialLogo(doc, 'emblem');
  const schoolLogo = await embedSchoolLogo(doc, data.schoolLogoDataUri);
  if (councilLogo) {
    page.drawRectangle({ x: 44, y: 740, width: 52, height: 52, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    drawImageFit(page, councilLogo, 44, 740, 52, 52, 3);
  }
  if (schoolLogo) {
    page.drawRectangle({ x: 499, y: 740, width: 52, height: 52, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    drawImageFit(page, schoolLogo, 499, 740, 52, 52, 3);
  }
  const profAttr = schoolLogo ? await getPdfAttributionLabel() : '';
  drawCenteredText(page, 'THE IMPERIAL EXPRESS', 778, serifBold, 20, GOLD_LIGHT);
  drawCenteredText(page, 'OFFICIAL STUDENT PROFILE DOSSIER', 756, sansBold, 10.5, WHITE);
  drawCenteredText(
    page,
    schoolLogo
      ? `${profAttr}: ${data.schoolName}${data.schoolCode ? ` (${data.schoolCode})` : ''}`
      : `${data.schoolName}${data.schoolCode ? ` (${data.schoolCode})` : ''}  |  Session ${data.academicSession}`,
    736,
    sansBold,
    7.5,
    GOLD
  );

  // Photo
  page.drawRectangle({ x: 454, y: 580, width: 92, height: 112, color: IVORY, borderColor: NAVY, borderWidth: 1 });
  let photo: PDFImage | null = null;
  if (data.studentPhotoDataUri) {
    try {
      const dec = decodePhotoDataUri(data.studentPhotoDataUri);
      if (dec?.mime === 'image/jpeg') photo = await doc.embedJpg(dec.buffer);
      else if (dec?.mime === 'image/png') photo = await doc.embedPng(dec.buffer);
    } catch {
      photo = null;
    }
  }
  if (photo) drawImageFit(page, photo, 454, 580, 92, 112, 3);
  else page.drawText('Photo Pending', { x: 470, y: 632, size: 7.5, font: sans, color: SLATE });

  let y = 678;
  const profileRows: Array<[string, string]> = [
    ['Full Name', data.studentName],
    ['Student UID', data.studentUid],
    ['Class & Section', `Class ${data.classLevel} - Section ${data.section}`],
    ['Date of Birth', data.dob],
    ['Parent / Guardian', `${data.parentName} (${data.parentMobile})`],
    ['Email', data.email],
    ['School / UDISE', `${data.schoolName}${data.udiseCode ? ` | UDISE: ${data.udiseCode}` : ''}`],
    ['Location', data.address],
  ];
  for (const [k, v] of profileRows) {
    page.drawText(sanitizePdfText(k), { x: 46, y, size: 8.8, font: sansBold, color: SLATE });
    page.drawText(sanitizePdfText(v).slice(0, 46), { x: 158, y, size: 9.2, font: sans, color: INK });
    y -= 17;
  }

  // Registrations Table
  y -= 18;
  page.drawText('EXAMINATION REGISTRATIONS & SCORES', { x: 46, y, size: 10, font: sansBold, color: NAVY });
  page.drawLine({ start: { x: 46, y: y - 5 }, end: { x: 548, y: y - 5 }, thickness: 1, color: GOLD });
  y -= 22;
  page.drawRectangle({ x: 46, y: y - 4, width: 502, height: 20, color: NAVY });
  page.drawText('EXAM', { x: 52, y: y + 2, size: 7.8, font: sansBold, color: WHITE });
  page.drawText('REG. NO.', { x: 120, y: y + 2, size: 7.8, font: sansBold, color: WHITE });
  page.drawText('ROLL NO.', { x: 252, y: y + 2, size: 7.8, font: sansBold, color: WHITE });
  page.drawText('PAYMENT', { x: 365, y: y + 2, size: 7.8, font: sansBold, color: WHITE });
  page.drawText('SCORE', { x: 440, y: y + 2, size: 7.8, font: sansBold, color: WHITE });
  y -= 20;
  for (const r of data.registrations.slice(0, 10)) {
    page.drawText(sanitizePdfText(r.exam), { x: 52, y, size: 8, font: sansBold, color: NAVY });
    page.drawText(sanitizePdfText(r.regNumber), { x: 120, y, size: 7.8, font: sans, color: INK });
    page.drawText(sanitizePdfText(r.rollNumber), { x: 252, y, size: 7.8, font: sans, color: INK });
    page.drawText(sanitizePdfText(r.paymentStatus), { x: 365, y, size: 7.8, font: sansBold, color: r.paymentStatus === 'PAID' ? EMERALD : AMBER });
    page.drawText(sanitizePdfText(r.score), { x: 440, y, size: 7.8, font: sans, color: INK });
    y -= 17;
  }

  // Certificates
  y -= 16;
  page.drawText('ISSUED CERTIFICATES', { x: 46, y, size: 10, font: sansBold, color: NAVY });
  page.drawLine({ start: { x: 46, y: y - 5 }, end: { x: 548, y: y - 5 }, thickness: 1, color: GOLD });
  y -= 20;
  if (data.certificates.length === 0) {
    page.drawText('No certificates issued yet.', { x: 52, y, size: 8.5, font: sans, color: SLATE });
  } else {
    for (const c of data.certificates.slice(0, 8)) {
      page.drawText(`${sanitizePdfText(c.category)}  |  ${sanitizePdfText(c.certNo)}  |  Verify: ${sanitizePdfText(c.verifyCode)}  (${sanitizePdfText(c.issueDate)})`, {
        x: 52,
        y,
        size: 8.2,
        font: sans,
        color: INK,
      });
      y -= 16;
    }
  }

  const qrBytes = await generateQrPng(data.verifyUrl);
  const qrImg = await doc.embedPng(qrBytes);
  page.drawImage(qrImg, { x: 52, y: 58, width: 70, height: 70 });
  page.drawText('Scan to verify student credentials online', { x: 132, y: 88, size: 8.5, font: sansBold, color: NAVY });
  page.drawText('ONE STUDENT = ONE REGISTERED SCHOOL = ONE VERIFIED LOGO', { x: 132, y: 72, size: 7.2, font: sans, color: GOLD });

  return doc.save();
}

export async function generateReportPdf(
  title: string,
  columns: string[],
  rows: string[][],
  options?: {
    schoolLogoDataUri?: string | null;
    schoolName?: string | null;
    schoolCode?: string | null;
    isMixedSchool?: boolean;
    /** Optional per-row school logo metadata for combined multi-school reports */
    rowLogos?: Array<{ dataUri?: string | null; schoolCode?: string | null } | null>;
  }
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);

  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const margin = 32;
  const hasRowLogos = Boolean(options?.isMixedSchool && options?.rowLogos?.length);
  const logoColW = hasRowLogos ? 36 : 0;
  const usableW = pageWidth - margin * 2 - logoColW;
  const colWidth = usableW / Math.max(columns.length, 1);

  const reportLogo = await embedOfficialLogo(doc, 'emblem');
  const singleSchoolLogo = options?.isMixedSchool ? null : await embedSchoolLogo(doc, options?.schoolLogoDataUri);

  // Cache embedded row logos by dataUri to stay fast and tiny!
  const rowLogoCache = new Map<string, PDFImage | null>();
  async function getCachedRowLogo(dataUri?: string | null): Promise<PDFImage | null> {
    if (!dataUri) return null;
    if (rowLogoCache.has(dataUri)) return rowLogoCache.get(dataUri) || null;
    const embedded = await embedSchoolLogo(doc, dataUri);
    rowLogoCache.set(dataUri, embedded);
    return embedded;
  }

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 40;

  const drawHeader = () => {
    page.drawRectangle({ x: 0, y: pageHeight - 74, width: pageWidth, height: 74, color: NAVY });
    const rx = reportLogo ? margin + 50 : margin;
    if (reportLogo) {
      page.drawRectangle({ x: margin, y: pageHeight - 60, width: 42, height: 42, color: WHITE, borderColor: GOLD, borderWidth: 0.9 });
      drawImageFit(page, reportLogo, margin, pageHeight - 60, 42, 42, 3);
    }
    if (singleSchoolLogo) {
      const sx = pageWidth - margin - 42;
      page.drawRectangle({ x: sx, y: pageHeight - 60, width: 42, height: 42, color: WHITE, borderColor: GOLD, borderWidth: 0.9 });
      drawImageFit(page, singleSchoolLogo, sx, pageHeight - 60, 42, 42, 3);
    }

    page.drawText('THE IMPERIAL EXPRESS', { x: rx, y: pageHeight - 28, size: 14, font: serifBold, color: GOLD_LIGHT });
    page.drawText(sanitizePdfText(title), { x: rx, y: pageHeight - 48, size: 11.5, font: sansBold, color: WHITE });
    const subLabel = options?.isMixedSchool
      ? 'Multi-School Combined Report - Per-student verified school logo shown in each row'
      : options?.schoolName
        ? `School: ${options.schoolName}${options.schoolCode ? ` (${options.schoolCode})` : ''}`
        : `Generated: ${new Date().toLocaleDateString('en-IN')}`;
    page.drawText(sanitizePdfText(subLabel), { x: rx, y: pageHeight - 64, size: 7.5, font: sans, color: GOLD_LIGHT });

    page.drawText(`Generated: ${new Date().toLocaleDateString('en-IN')}`, {
      x: pageWidth - margin - (singleSchoolLogo ? 150 : 120),
      y: pageHeight - 64,
      size: 7.5,
      font: sans,
      color: GOLD_LIGHT,
    });
    y = pageHeight - 96;

    page.drawRectangle({ x: margin, y: y - 4, width: pageWidth - margin * 2, height: 22, color: rgb(0.11, 0.22, 0.42) });
    if (hasRowLogos) {
      page.drawText('LOGO', { x: margin + 5, y: y + 3, size: 6.5, font: sansBold, color: WHITE });
    }
    columns.forEach((col, i) => {
      page.drawText(sanitizePdfText(col).slice(0, 22), {
        x: margin + logoColW + i * colWidth + 4,
        y: y + 3,
        size: 7.2,
        font: sansBold,
        color: WHITE,
      });
    });
    y -= 24;
  };

  drawHeader();

  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const row = rows[rowIdx];
    const rowHeight = hasRowLogos ? 22 : 18;
    if (y < 46) {
      page = doc.addPage([pageWidth, pageHeight]);
      drawHeader();
    }
    if (rowIdx % 2 === 1) {
      page.drawRectangle({ x: margin, y: y - 5, width: pageWidth - margin * 2, height: rowHeight, color: IVORY });
    }

    if (hasRowLogos) {
      const rl = options?.rowLogos?.[rowIdx];
      const img = await getCachedRowLogo(rl?.dataUri);
      if (img) {
        page.drawRectangle({ x: margin + 5, y: y - 3, width: 18, height: 18, color: WHITE, borderColor: GOLD_LIGHT, borderWidth: 0.5 });
        drawImageFit(page, img, margin + 5, y - 3, 18, 18, 1.5);
      } else {
        page.drawText(rl?.schoolCode ? 'PND' : '-', { x: margin + 6, y: y + 2, size: 5.5, font: sansBold, color: rl?.schoolCode ? AMBER : SLATE });
      }
    }

    row.forEach((cell, i) => {
      page.drawText(sanitizePdfText(cell).slice(0, 26), {
        x: margin + logoColW + i * colWidth + 4,
        y: y + 1,
        size: 7,
        font: sans,
        color: INK,
      });
    });
    y -= rowHeight;
  }

  return doc.save();
}
