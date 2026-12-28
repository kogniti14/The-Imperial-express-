import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ConsolidatedReportDataset, SchoolReportDataset, StudentFlatRow } from './data-collector';

const NAVY = rgb(0.043, 0.09, 0.188);
const GOLD = rgb(0.773, 0.608, 0.22);
const DARK = rgb(0.118, 0.161, 0.231);
const MUTED = rgb(0.392, 0.455, 0.545);
const ROW_ALT = rgb(0.965, 0.973, 0.984);
const BORDER = rgb(0.8, 0.84, 0.88);
const WHITE = rgb(1, 1, 1);

// Strip non-WinAnsi characters safely so pdf-lib StandardFonts never throw on Hindi/emoji/special symbols
function safePdfText(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  return s
    .replace(/[₹]/g, 'INR ')
    .replace(/[–—]/g, '-')
    .replace(/[•·]/g, '|')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text: string, font: PDFFont, size: number, maxWidth: number): string {
  const safe = safePdfText(text);
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) return safe;
  let cut = safe;
  while (cut.length > 3 && font.widthOfTextAtSize(`${cut}...`, size) > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}...`;
}

class ReportPdfBuilder {
  doc!: PDFDocument;
  font!: PDFFont;
  bold!: PDFFont;
  page!: PDFPage;
  width = 841.89; // A4 Landscape for wide readable tables!
  height = 595.28;
  margin = 30;
  y = 565;
  title = '';
  subtitle = '';
  reportCode = '';
  reportDate = '';
  generatedAt = '';

  async init(meta: { title: string; subtitle: string; reportCode: string; reportDate: string; generatedAt: string }) {
    this.doc = await PDFDocument.create();
    this.font = await this.doc.embedFont(StandardFonts.Helvetica);
    this.bold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.title = safePdfText(meta.title);
    this.subtitle = safePdfText(meta.subtitle);
    this.reportCode = safePdfText(meta.reportCode);
    this.reportDate = safePdfText(meta.reportDate);
    this.generatedAt = safePdfText(meta.generatedAt);
    this.addPage();
  }

  addPage() {
    this.page = this.doc.addPage([this.width, this.height]);
    // Top navy header strip
    this.page.drawRectangle({ x: 0, y: this.height - 54, width: this.width, height: 54, color: NAVY });
    this.page.drawRectangle({ x: 0, y: this.height - 57, width: this.width, height: 3, color: GOLD });

    this.page.drawText('THE IMPERIAL EXPRESS  |  Merit-Based Scholastic Assessment', {
      x: this.margin,
      y: this.height - 20,
      size: 7.5,
      font: this.bold,
      color: GOLD,
    });
    this.page.drawText(truncateText(this.title, this.bold, 13, 520), {
      x: this.margin,
      y: this.height - 38,
      size: 13,
      font: this.bold,
      color: WHITE,
    });
    this.page.drawText(truncateText(this.subtitle, this.font, 7.5, 520), {
      x: this.margin,
      y: this.height - 49,
      size: 7.5,
      font: this.font,
      color: rgb(0.82, 0.86, 0.92),
    });

    // Right metadata
    const rightX = this.width - this.margin - 200;
    this.page.drawText(`Report ID: ${this.reportCode}`, { x: rightX, y: this.height - 22, size: 7.3, font: this.bold, color: WHITE });
    this.page.drawText(`Reporting Date: ${this.reportDate}`, { x: rightX, y: this.height - 34, size: 7.1, font: this.font, color: rgb(0.85, 0.89, 0.94) });
    this.page.drawText(`Generated: ${this.generatedAt}`, { x: rightX, y: this.height - 46, size: 6.7, font: this.font, color: rgb(0.75, 0.81, 0.88) });

    this.y = this.height - 72;
  }

  ensureSpace(needed: number) {
    if (this.y - needed < 42) {
      this.addPage();
    }
  }

  drawSectionTitle(title: string) {
    this.ensureSpace(26);
    this.y -= 6;
    this.page.drawRectangle({ x: this.margin, y: this.y - 16, width: this.width - this.margin * 2, height: 18, color: rgb(0.92, 0.94, 0.97) });
    this.page.drawRectangle({ x: this.margin, y: this.y - 16, width: 3.5, height: 18, color: GOLD });
    this.page.drawText(truncateText(title, this.bold, 9.5, this.width - this.margin * 2 - 14), {
      x: this.margin + 10,
      y: this.y - 11,
      size: 9.5,
      font: this.bold,
      color: NAVY,
    });
    this.y -= 24;
  }

  drawKvGrid(pairs: Array<[string, string | number]>, cols = 2) {
    const usable = this.width - this.margin * 2;
    const colW = usable / cols;
    const rowH = 15;
    for (let i = 0; i < pairs.length; i += cols) {
      this.ensureSpace(rowH + 4);
      for (let c = 0; c < cols; c++) {
        const pair = pairs[i + c];
        if (!pair) continue;
        const x = this.margin + c * colW;
        this.page.drawRectangle({ x, y: this.y - rowH, width: colW - 4, height: rowH, color: i % (cols * 2) === 0 ? ROW_ALT : WHITE, borderColor: BORDER, borderWidth: 0.4 });
        this.page.drawText(truncateText(`${pair[0]}:`, this.bold, 6.8, colW * 0.42), {
          x: x + 5,
          y: this.y - 10.5,
          size: 6.8,
          font: this.bold,
          color: NAVY,
        });
        this.page.drawText(truncateText(String(pair[1] ?? 'Not Available'), this.font, 6.8, colW * 0.54), {
          x: x + colW * 0.44,
          y: this.y - 10.5,
          size: 6.8,
          font: this.font,
          color: DARK,
        });
      }
      this.y -= rowH;
    }
    this.y -= 6;
  }

  drawTable(columns: Array<{ header: string; width: number }>, rows: Array<Array<string | number | null | undefined>>, emptyText = 'No records available.') {
    const drawHeader = () => {
      let x = this.margin;
      const totalW = columns.reduce((s, c) => s + c.width, 0);
      this.page.drawRectangle({ x: this.margin, y: this.y - 15, width: totalW, height: 15, color: NAVY });
      for (const col of columns) {
        this.page.drawText(truncateText(col.header, this.bold, 6.5, col.width - 5), {
          x: x + 3,
          y: this.y - 10.5,
          size: 6.5,
          font: this.bold,
          color: WHITE,
        });
        x += col.width;
      }
      this.y -= 15;
    };

    this.ensureSpace(32);
    drawHeader();

    if (rows.length === 0) {
      this.page.drawText(emptyText, { x: this.margin + 6, y: this.y - 12, size: 7, font: this.font, color: MUTED });
      this.y -= 18;
      return;
    }

    const rowH = 13.5;
    rows.forEach((r, idx) => {
      if (this.y - rowH < 42) {
        this.addPage();
        drawHeader(); // Repeating table headings on every new page!
      }
      let x = this.margin;
      const totalW = columns.reduce((s, c) => s + c.width, 0);
      this.page.drawRectangle({
        x: this.margin,
        y: this.y - rowH,
        width: totalW,
        height: rowH,
        color: idx % 2 === 1 ? ROW_ALT : WHITE,
        borderColor: BORDER,
        borderWidth: 0.25,
      });
      columns.forEach((col, cIdx) => {
        this.page.drawText(truncateText(String(r[cIdx] ?? ''), this.font, 6.1, col.width - 5), {
          x: x + 3,
          y: this.y - 9.4,
          size: 6.1,
          font: this.font,
          color: DARK,
        });
        x += col.width;
      });
      this.y -= rowH;
    });
    this.y -= 6;
  }

  async finalize(): Promise<Buffer> {
    const pages = this.doc.getPages();
    const total = pages.length;
    pages.forEach((p, idx) => {
      p.drawLine({ start: { x: this.margin, y: 28 }, end: { x: this.width - this.margin, y: 28 }, thickness: 0.5, color: BORDER });
      p.drawText('CONFIDENTIAL  |  THE IMPERIAL EXPRESS  |  https://theimperialexpress.com  |  info@theimperialexpress.com  |  +91 9217106881', {
        x: this.margin,
        y: 16,
        size: 6.2,
        font: this.font,
        color: MUTED,
      });
      p.drawText(`Page ${idx + 1} of ${total}`, {
        x: this.width - this.margin - 55,
        y: 16,
        size: 6.8,
        font: this.bold,
        color: NAVY,
      });
    });
    const bytes = await this.doc.save();
    return Buffer.from(bytes);
  }
}

const STUDENT_PDF_COLS = [
  { header: 'Student ID', width: 70 },
  { header: 'School ID', width: 62 },
  { header: 'Student Name', width: 102 },
  { header: 'Class', width: 40 },
  { header: 'Parent / Contact', width: 100 },
  { header: 'Reg Status', width: 68 },
  { header: 'Payment', width: 66 },
  { header: 'Paid/Pend', width: 66 },
  { header: 'Admit Card', width: 68 },
  { header: 'Marks / %', width: 66 },
  { header: 'Cert ID', width: 72 },
];

function studentToPdfRow(s: StudentFlatRow) {
  const marksTxt = s.marksObtained !== null ? `${s.marksObtained}/${s.totalMarks ?? 0} (${(s.percentage ?? 0).toFixed(1)}%)` : 'Not Entered';
  return [
    s.studentUid,
    s.schoolCode,
    s.fullName,
    `Cls ${s.currentClass}`,
    `${s.parentName} (${s.parentMobile})`,
    s.registrationStatus,
    s.paymentStatus,
    `${s.amountPaid}/${s.amountPending}`,
    s.admitCardNumber !== 'Not Generated' ? `${s.admitCardNumber} (${s.admitCardReleaseStatus === 'RELEASED' ? 'REL' : 'HOLD'})` : 'Not Gen',
    marksTxt,
    s.certificateId,
  ];
}

export async function buildSchoolPdfReport(data: SchoolReportDataset, reportCode: string): Promise<Buffer> {
  const pdf = new ReportPdfBuilder();
  const s = data.school;
  const sum = data.summary;

  await pdf.init({
    title: `Daily School Data Backup Report - ${s.schoolName}`,
    subtitle: `School ID: ${s.schoolCode}  |  UDISE: ${s.udiseCode}  |  Strictly Isolated Single-School Archive`,
    reportCode,
    reportDate: data.reportDate,
    generatedAt: data.generatedAt,
  });

  pdf.drawSectionTitle('1. Executive Summary & School Profile');
  pdf.drawKvGrid([
    ['School Name', s.schoolName],
    ['School Code / ID', s.schoolCode],
    ['UDISE Code', s.udiseCode],
    ['Registration Code', s.registrationCode],
    ['Board / Category', `${s.schoolBoard} / ${s.schoolCategory}`],
    ['Verification / Logo Status', `${s.verificationStatus} / Logo: ${s.logoStatus}`],
    ['Principal Name', `${s.principalName} (${s.principalContact})`],
    ['Coordinator', `${s.coordinatorName} (${s.coordinatorContact})`],
    ['Official Email', s.schoolEmail],
    ['Registered Mobile', s.schoolContactNumber],
    ['Address', `${s.address}, ${s.city}, ${s.district}, ${s.state} - ${s.pinCode}`],
    ['Registration Date', s.registrationDate],
    ['Total Students (Cumulative)', sum.totalStudents],
    ['New / Updated Today', `${sum.newStudentsToday} New / ${sum.updatedStudentsToday} Updated`],
    ['Collected (Online / Cash)', `INR ${sum.totalCollected} (Online ${sum.totalOnlineCollected} / Cash ${sum.totalCashCollected})`],
    ['Pending Amount / Failed Tx', `INR ${sum.totalPendingAmount} / ${sum.totalFailedCount} Failed`],
    ['Admit Cards (Gen / Released)', `${sum.admitCardsGenerated} / ${sum.admitCardsReleased}`],
    ['Results / Certificates', `${sum.resultsPublished} Published / ${sum.certificatesIssued} Certs`],
  ], 2);

  pdf.drawSectionTitle(`2. Complete Student Records (${data.students.length} Students)`);
  pdf.drawTable(STUDENT_PDF_COLS, data.students.map(studentToPdfRow), 'No students registered under this school yet.');

  pdf.drawSectionTitle(`3. Payment & Financial Records (${data.payments.length} Transactions)`);
  pdf.drawTable(
    [
      { header: 'Order Ref', width: 96 },
      { header: 'Tx ID / Receipt', width: 112 },
      { header: 'Student ID', width: 78 },
      { header: 'Student / Payer', width: 118 },
      { header: 'Mode', width: 54 },
      { header: 'Amount (INR)', width: 70 },
      { header: 'Refund', width: 54 },
      { header: 'Status', width: 88 },
      { header: 'Date', width: 110 },
    ],
    data.payments.map((p) => [
      p.orderRef,
      p.cashReceiptNumber !== 'Not Applicable' ? p.cashReceiptNumber : p.transactionRef,
      p.studentUid,
      p.studentName,
      p.paymentMode,
      p.amount.toFixed(2),
      p.refundAmount > 0 ? p.refundAmount.toFixed(2) : '0.00',
      p.status,
      p.paymentDate,
    ]),
    'No payment transactions recorded for this school.'
  );

  pdf.drawSectionTitle(`4. School Verification Documents & Photos (${data.documents.length + data.photos.length + 1} Items)`);
  pdf.drawTable(
    [
      { header: 'Type', width: 72 },
      { header: 'Category', width: 118 },
      { header: 'Label', width: 165 },
      { header: 'Status', width: 85 },
      { header: 'Uploaded At', width: 100 },
      { header: 'Remarks', width: 240 },
    ],
    [
      ['LOGO', 'SCHOOL_LOGO', 'Official School Logo', s.logoStatus, s.logoUploadedAt, 'Dual-branding document asset'],
      ...data.documents.map((d) => ['DOCUMENT', d.docType, d.label, d.status, d.uploadedAt, d.remarks]),
      ...data.photos.map((ph) => ['PHOTO', ph.category, ph.label, ph.status, ph.uploadedAt, ph.remarks]),
    ]
  );

  pdf.drawSectionTitle(`5. Daily Activity Summary for ${data.reportDate} (${data.dailyActivities.length} Events)`);
  pdf.drawTable(
    [
      { header: 'Timestamp (IST)', width: 118 },
      { header: 'Category', width: 92 },
      { header: 'Student ID', width: 80 },
      { header: 'Action', width: 120 },
      { header: 'Details', width: 290 },
      { header: 'Status', width: 80 },
    ],
    data.dailyActivities.map((a) => [a.timestamp, a.category, a.studentUid, a.action, a.details, a.status]),
    `No changes recorded specifically on ${data.reportDate}. Cumulative records remain intact above.`
  );

  return pdf.finalize();
}

export async function buildConsolidatedPdfReport(data: ConsolidatedReportDataset, runCode: string): Promise<Buffer> {
  const pdf = new ReportPdfBuilder();
  const sum = data.summary;

  await pdf.init({
    title: 'Super Admin Consolidated Daily Data Backup Report',
    subtitle: `All Registered Schools (${sum.totalSchools}) & Complete Student Database (${sum.totalStudents} Students)  |  Confidential Archive`,
    reportCode: runCode,
    reportDate: data.reportDate,
    generatedAt: data.generatedAt,
  });

  pdf.drawSectionTitle('1. Overall Platform Executive Summary');
  pdf.drawKvGrid([
    ['Total Registered Schools', sum.totalSchools],
    ['New Schools Today / Approved', `${sum.newSchoolsToday} New / ${sum.approvedSchools} Approved (${sum.pendingSchools} Pending)`],
    ['Total Registered Students', sum.totalStudents],
    ['New Students Today / Independent', `${sum.newStudentsToday} New / ${data.independentStudentsCount} Independent`],
    ['Online Payments Collected', `INR ${sum.totalOnlineCollected.toFixed(2)}`],
    ['Cash Payments Collected', `INR ${sum.totalCashCollected.toFixed(2)}`],
    ['Grand Total Collected', `INR ${sum.totalCollected.toFixed(2)}`],
    ['Pending Amount / Failed Tx', `INR ${sum.totalPendingAmount.toFixed(2)} / ${sum.totalFailedPayments} Failed`],
    ['Admit Cards (Gen / Released)', `${sum.admitCardsGenerated} / ${sum.admitCardsReleased}`],
    ['Attendance (Present / Absent)', `${sum.attendancePresent} / ${sum.attendanceAbsent}`],
    ['Results (Saved / Published)', `${sum.resultsSaved} / ${sum.resultsPublished}`],
    ['Report Cards / Certificates', `${sum.reportCardsGenerated} / ${sum.certificatesIssued}`],
  ], 2);

  pdf.drawSectionTitle(`2. Registered Schools Directory (${data.schools.length} Schools)`);
  pdf.drawTable(
    [
      { header: 'School ID', width: 70 },
      { header: 'School Name', width: 150 },
      { header: 'UDISE', width: 75 },
      { header: 'Location', width: 112 },
      { header: 'Official Email', width: 132 },
      { header: 'Status', width: 62 },
      { header: 'Students', width: 48 },
      { header: 'Collected', width: 65 },
      { header: 'Pending', width: 66 },
    ],
    data.schools.map((sc) => [
      sc.school.schoolCode,
      sc.school.schoolName,
      sc.school.udiseCode,
      `${sc.school.city}, ${sc.school.state}`,
      sc.school.schoolEmail,
      sc.school.verificationStatus,
      sc.summary.totalStudents,
      sc.summary.totalCollected.toFixed(0),
      sc.summary.totalPendingAmount.toFixed(0),
    ]),
    'No schools registered yet.'
  );

  // School-by-School complete student sections
  let secIdx = 3;
  for (const sc of data.schools) {
    pdf.drawSectionTitle(`${secIdx}. ${sc.school.schoolName} (${sc.school.schoolCode}) - ${sc.students.length} Students`);
    pdf.drawTable(STUDENT_PDF_COLS, sc.students.map(studentToPdfRow), 'No students registered under this school.');
    secIdx += 1;
  }

  const independent = data.allStudents.filter((s) => s.schoolId === 'UNASSIGNED');
  if (independent.length > 0) {
    pdf.drawSectionTitle(`${secIdx}. Independent / Unassigned Students (${independent.length} Students)`);
    pdf.drawTable(STUDENT_PDF_COLS, independent.map(studentToPdfRow));
    secIdx += 1;
  }

  pdf.drawSectionTitle(`${secIdx}. Daily Platform Activity Summary (${data.allDailyActivities.length} Events)`);
  pdf.drawTable(
    [
      { header: 'Timestamp (IST)', width: 120 },
      { header: 'Entity', width: 90 },
      { header: 'Actor', width: 130 },
      { header: 'Action', width: 130 },
      { header: 'Details', width: 240 },
      { header: 'Status', width: 70 },
    ],
    data.allDailyActivities.slice(0, 120).map((a) => [a.timestamp, a.category, a.actor, a.action, a.details, a.status]),
    `No audit activity logged on ${data.reportDate}.`
  );

  return pdf.finalize();
}

export async function buildCompleteStudentDatabasePdf(
  students: StudentFlatRow[],
  reportDate: string,
  generatedAt: string,
  titleLabel = 'Complete Student Database Report'
): Promise<Buffer> {
  const pdf = new ReportPdfBuilder();
  await pdf.init({
    title: titleLabel,
    subtitle: `Total Records: ${students.length} Students  |  Confidential Super Admin Export`,
    reportCode: `SDB-${reportDate.replace(/-/g, '')}`,
    reportDate,
    generatedAt,
  });
  pdf.drawSectionTitle(`All Registered Student Records (${students.length} Records)`);
  pdf.drawTable(STUDENT_PDF_COLS, students.map(studentToPdfRow), 'No student records found.');
  return pdf.finalize();
}
