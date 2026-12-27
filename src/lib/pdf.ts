import { PDFDocument, StandardFonts, rgb, PDFPage, PDFFont, PDFImage } from 'pdf-lib';
import QRCode from 'qrcode';
import fs from 'fs';
import path from 'path';
import { decodePhotoDataUri } from './student-photo';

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

const NAVY = rgb(0.043, 0.09, 0.188); // #0B1730
const GOLD = rgb(0.773, 0.608, 0.22); // #C59B38
const GOLD_LIGHT = rgb(0.92, 0.85, 0.65);
const SLATE = rgb(0.32, 0.376, 0.478);
const INK = rgb(0.094, 0.133, 0.208);
const IVORY = rgb(0.985, 0.98, 0.96);
const WHITE = rgb(1, 1, 1);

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
  const page = doc.addPage([595.28, 841.89]); // A4 portrait
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Header Banner
  page.drawRectangle({ x: 0, y: 730, width: 595.28, height: 112, color: NAVY });
  page.drawRectangle({ x: 0, y: 726, width: 595.28, height: 4, color: GOLD });

  const receiptLogo = await embedOfficialLogo(doc, 'emblem');
  const titleX = receiptLogo ? 104 : 40;
  if (receiptLogo) {
    page.drawRectangle({ x: 38, y: 752, width: 54, height: 54, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    page.drawImage(receiptLogo, { x: 42, y: 756, width: 46, height: 46 });
  }

  page.drawText('THE IMPERIAL EXPRESS', { x: titleX, y: 790, size: 22, font: serifBold, color: GOLD_LIGHT });
  page.drawText('National Olympiad & Scholastic Assessment Council', { x: titleX, y: 770, size: 10.5, font: sans, color: WHITE });
  page.drawText('OFFICIAL REGISTRATION & FEE RECEIPT', { x: titleX, y: 747, size: 11, font: sansBold, color: GOLD });

  // Badge on right
  page.drawRectangle({ x: 430, y: 752, width: 125, height: 48, color: rgb(0.08, 0.16, 0.31), borderColor: GOLD, borderWidth: 1 });
  page.drawText('STATUS', { x: 444, y: 782, size: 8, font: sans, color: GOLD_LIGHT });
  page.drawText(sanitizePdfText(data.paymentStatus), { x: 444, y: 764, size: 13, font: sansBold, color: WHITE });

  // Reference Row
  page.drawRectangle({ x: 40, y: 660, width: 515, height: 46, color: IVORY, borderColor: GOLD_LIGHT, borderWidth: 1 });
  page.drawText('REGISTRATION NO.', { x: 54, y: 688, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.regNumber), { x: 54, y: 670, size: 12, font: sansBold, color: NAVY });
  page.drawText('STUDENT ID', { x: 245, y: 688, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.studentUid), { x: 245, y: 670, size: 11, font: sansBold, color: NAVY });
  page.drawText('SESSION', { x: 430, y: 688, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.academicSession), { x: 430, y: 670, size: 11, font: sansBold, color: NAVY });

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
    ['School Name', data.schoolName],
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
  page.drawText(`Note: This is a computer-generated receipt and requires no physical signature.`, { x: 148, y: 140, size: 8.5, font: serif, color: SLATE });
  page.drawText(`Keep your Registration Number safe for admit card and result lookup.`, { x: 148, y: 126, size: 8.5, font: serif, color: SLATE });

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
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Outer Frame
  page.drawRectangle({ x: 24, y: 24, width: 547.28, height: 793.89, borderColor: NAVY, borderWidth: 2 });
  page.drawRectangle({ x: 30, y: 30, width: 535.28, height: 781.89, borderColor: GOLD, borderWidth: 1 });

  // Header
  page.drawRectangle({ x: 30, y: 716, width: 535.28, height: 95.89, color: NAVY });
  const admitLogo = await embedOfficialLogo(doc, 'emblem');
  if (admitLogo) {
    page.drawRectangle({ x: 46, y: 736, width: 52, height: 52, color: WHITE, borderColor: GOLD, borderWidth: 1 });
    page.drawImage(admitLogo, { x: 50, y: 740, width: 44, height: 44 });
  }
  drawCenteredText(page, 'THE IMPERIAL EXPRESS', 778, serifBold, 23, GOLD_LIGHT);
  drawCenteredText(page, `ADMIT CARD / HALL TICKET  -  SESSION ${data.academicSession}`, 756, sansBold, 11, WHITE);
  drawCenteredText(page, data.examTitle.toUpperCase(), 734, sansBold, 10.5, GOLD);

  // Roll Number Strip
  page.drawRectangle({ x: 46, y: 656, width: 503, height: 46, color: IVORY, borderColor: GOLD, borderWidth: 1 });
  page.drawText('ROLL NUMBER', { x: 60, y: 686, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.rollNumber), { x: 60, y: 666, size: 15, font: sansBold, color: NAVY });

  page.drawText('REGISTRATION NO.', { x: 260, y: 686, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.regNumber), { x: 260, y: 668, size: 11.5, font: sansBold, color: NAVY });

  page.drawText('SEAT NO.', { x: 455, y: 686, size: 8, font: sansBold, color: SLATE });
  page.drawText(sanitizePdfText(data.seatNumber || 'TBA'), { x: 455, y: 668, size: 12, font: sansBold, color: NAVY });

  // Candidate Box + Automatic Centralized Passport Photograph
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
    const pad = 4;
    const maxW = boxW - pad * 2;
    const maxH = boxH - pad * 2;
    const ratio = Math.min(maxW / embeddedPhoto.width, maxH / embeddedPhoto.height);
    const drawW = embeddedPhoto.width * ratio;
    const drawH = embeddedPhoto.height * ratio;
    page.drawImage(embeddedPhoto, {
      x: boxX + (boxW - drawW) / 2,
      y: boxY + (boxH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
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
    ['School Name', data.schoolName],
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
  page.drawText(`Reporting Time: 30 minutes prior`, { x: 290, y: y - 16, size: 9.5, font: sans, color: SLATE });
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
  const corners = [
    [22, 545], [791, 545], [22, 22], [791, 22],
  ];
  for (const [cx, cy] of corners) {
    page.drawRectangle({ x: cx, y: cy, width: 28, height: 28, color: NAVY });
    page.drawRectangle({ x: cx + 6, y: cy + 6, width: 16, height: 16, color: GOLD });
  }

  // Official Logo Header
  const certLogo = await embedOfficialLogo(doc, 'full');
  if (certLogo) {
    const logoW = 240;
    const logoH = (logoW * 252) / 894;
    page.drawImage(certLogo, { x: (841.89 - logoW) / 2, y: 454, width: logoW, height: logoH });
  } else {
    page.drawCircle({ x: 420.94, y: 500, size: 28, color: NAVY, borderColor: GOLD, borderWidth: 2 });
    drawCenteredText(page, 'IE', 492, serifBold, 20, GOLD_LIGHT);
    drawCenteredText(page, 'THE IMPERIAL EXPRESS', 446, serifBold, 22, NAVY);
  }
  drawCenteredText(page, 'NATIONAL OLYMPIAD & SCHOLASTIC ASSESSMENT COUNCIL', 428, sansBold, 8.5, GOLD);

  // Certificate Category Ribbon
  page.drawRectangle({ x: 240, y: 382, width: 361.89, height: 30, color: NAVY, borderColor: GOLD, borderWidth: 1 });
  drawCenteredText(page, data.categoryLabel.toUpperCase(), 392, sansBold, 12.5, GOLD_LIGHT);

  // Citation
  drawCenteredText(page, 'This certificate is proudly conferred upon', 348, serifItalic, 14, SLATE);

  // Recipient Name
  drawCenteredText(page, data.recipientName, 304, serifBold, 34, NAVY);
  page.drawLine({ start: { x: 185, y: 294 }, end: { x: 656.89, y: 294 }, thickness: 1.2, color: GOLD });

  // School & Class line
  const schoolMeta = [
    data.classLevel ? `Class ${data.classLevel}` : null,
    data.schoolName || null,
    `Session ${data.academicSession}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  drawCenteredText(page, schoolMeta, 272, sansBold, 10.5, SLATE);

  // Achievement Body
  const lines = wrapText(data.achievementText, serif, 14, 620);
  let textY = 236;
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
  page.drawText(`Issued: ${sanitizePdfText(data.issueDate)}`, { x: 164, y: 98, size: 8, font: sans, color: SLATE });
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

export async function generateReportPdf(title: string, columns: string[], rows: string[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);

  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const margin = 32;
  const colWidth = (pageWidth - margin * 2) / Math.max(columns.length, 1);

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 40;

  const reportLogo = await embedOfficialLogo(doc, 'emblem');

  const drawHeader = () => {
    page.drawRectangle({ x: 0, y: pageHeight - 72, width: pageWidth, height: 72, color: NAVY });
    const rx = reportLogo ? margin + 48 : margin;
    if (reportLogo) {
      page.drawRectangle({ x: margin, y: pageHeight - 58, width: 40, height: 40, color: WHITE, borderColor: GOLD, borderWidth: 0.8 });
      page.drawImage(reportLogo, { x: margin + 3, y: pageHeight - 55, width: 34, height: 34 });
    }
    page.drawText('THE IMPERIAL EXPRESS', { x: rx, y: pageHeight - 32, size: 14, font: serifBold, color: GOLD_LIGHT });
    page.drawText(sanitizePdfText(title), { x: rx, y: pageHeight - 54, size: 12, font: sansBold, color: WHITE });
    page.drawText(`Generated: ${new Date().toLocaleDateString('en-IN')}`, {
      x: pageWidth - 160,
      y: pageHeight - 52,
      size: 9,
      font: sans,
      color: GOLD_LIGHT,
    });
    y = pageHeight - 94;

    page.drawRectangle({ x: margin, y: y - 4, width: pageWidth - margin * 2, height: 22, color: rgb(0.11, 0.22, 0.42) });
    columns.forEach((col, i) => {
      page.drawText(sanitizePdfText(col).slice(0, 22), {
        x: margin + i * colWidth + 4,
        y: y + 3,
        size: 7.5,
        font: sansBold,
        color: WHITE,
      });
    });
    y -= 22;
  };

  drawHeader();

  rows.forEach((row, rowIdx) => {
    if (y < 46) {
      page = doc.addPage([pageWidth, pageHeight]);
      drawHeader();
    }
    if (rowIdx % 2 === 1) {
      page.drawRectangle({ x: margin, y: y - 4, width: pageWidth - margin * 2, height: 18, color: IVORY });
    }
    row.forEach((cell, i) => {
      page.drawText(sanitizePdfText(cell).slice(0, 26), {
        x: margin + i * colWidth + 4,
        y: y + 1,
        size: 7.2,
        font: sans,
        color: INK,
      });
    });
    y -= 18;
  });

  return doc.save();
}
