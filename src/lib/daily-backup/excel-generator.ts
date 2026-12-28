import ExcelJS from 'exceljs';
import type { ConsolidatedReportDataset, SchoolReportDataset, StudentFlatRow } from './data-collector';

const NAVY = 'FF0B1730';
const GOLD = 'FFC59B38';
const LIGHT_BG = 'FFF8FAFC';
const BORDER_COLOR = 'FFCBD5E1';

function styleSheet(ws: ExcelJS.Worksheet, freezeRow = 1, enableFilter = true) {
  const colCount = Math.max(1, ws.columnCount || 1);
  ws.views = [{ state: 'frozen', ySplit: freezeRow }];
  if (enableFilter && ws.rowCount >= 1) {
    ws.autoFilter = {
      from: { row: freezeRow, column: 1 },
      to: { row: Math.max(freezeRow, ws.rowCount), column: colCount },
    };
  }
  const header = ws.getRow(freezeRow);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  header.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  header.height = 24;

  ws.eachRow((row, rowNumber) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: BORDER_COLOR } },
        left: { style: 'thin', color: { argb: BORDER_COLOR } },
        bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
        right: { style: 'thin', color: { argb: BORDER_COLOR } },
      };
      if (rowNumber > freezeRow && rowNumber % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT_BG } };
      }
      if (rowNumber > freezeRow) {
        cell.alignment = { vertical: 'top', wrapText: true };
      }
    });
  });

  // Auto-size columns reasonably
  for (let c = 1; c <= colCount; c++) {
    let maxLen = 14;
    ws.getColumn(c).eachCell({ includeEmpty: false }, (cell) => {
      const text = cell.value !== null && cell.value !== undefined ? String(cell.value) : '';
      maxLen = Math.max(maxLen, Math.min(46, text.length + 3));
    });
    ws.getColumn(c).width = maxLen;
  }
}

function addKvSheet(wb: ExcelJS.Workbook, name: string, pairs: Array<[string, string | number]>) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.addRow(['Field', 'Value']);
  for (const [k, v] of pairs) ws.addRow([k, v]);
  styleSheet(ws, 1, false);
  ws.getColumn(1).width = 34;
  ws.getColumn(2).width = 58;
  return ws;
}

function addTableSheet(
  wb: ExcelJS.Workbook,
  name: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
  sumColIndices: number[] = []
) {
  const ws = wb.addWorksheet(name.slice(0, 31));
  ws.addRow(headers);
  const startRow = 2;
  for (const r of rows) {
    ws.addRow(r.map((v) => (v === null || v === undefined ? '' : v)));
  }
  const endRow = Math.max(startRow, ws.rowCount);
  styleSheet(ws, 1, true);

  if (sumColIndices.length > 0 && rows.length > 0) {
    const totalRowArr: Array<string | number | ExcelJS.CellFormulaValue> = new Array(headers.length).fill('');
    totalRowArr[0] = 'TOTAL';
    for (const idx of sumColIndices) {
      const colLetter = ws.getColumn(idx + 1).letter;
      totalRowArr[idx] = { formula: `SUM(${colLetter}${startRow}:${colLetter}${endRow})` };
    }
    const totRow = ws.addRow(totalRowArr);
    totRow.font = { bold: true };
    totRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
  }
  return ws;
}

function studentPersonalRows(students: StudentFlatRow[]) {
  return students.map((s) => [
    s.studentUid, s.schoolId, s.schoolCode, s.schoolName, s.fullName,
    `Class ${s.currentClass}`, s.section, s.dateOfBirth, s.gender,
    s.hasPhoto ? 'Uploaded' : 'Missing', s.photoStatus, s.photoRef,
    s.registrationDate, s.isNewToday ? 'YES (Today)' : 'Cumulative',
    s.registrationType, s.registrationStatus, s.verificationStatus, s.paymentStatus,
  ]);
}

function parentRows(students: StudentFlatRow[]) {
  return students.map((s) => [
    s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`,
    s.parentName, s.parentRelationship, s.parentMobile, s.parentEmail,
    s.city, s.district, s.state, s.pinCode,
  ]);
}

function examRows(students: StudentFlatRow[]) {
  return students.map((s) => [
    s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`,
    s.examTitle, s.examEligibility, s.attendanceStatus, s.admitCardNumber,
    s.admitCardGenStatus, s.admitCardReleaseStatus, s.marksObtained ?? 'Not Entered',
    s.totalMarks ?? 'N/A', s.percentage !== null ? `${s.percentage.toFixed(2)}%` : 'N/A',
    s.resultPublishedStatus, s.meritRank,
  ]);
}

export async function buildSchoolExcelWorkbook(
  data: SchoolReportDataset,
  reportCode: string,
  options?: { includeParentDetails?: boolean; includePaymentDetails?: boolean; includeExamDetails?: boolean; includeActivityLog?: boolean }
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'THE IMPERIAL EXPRESS';
  wb.created = new Date();
  const s = data.school;
  const sum = data.summary;

  // 1. School Profile
  addKvSheet(wb, 'School Profile', [
    ['Report ID', reportCode],
    ['Reporting Date (IST)', data.reportDate],
    ['Generated At', data.generatedAt],
    ['School Name', s.schoolName],
    ['Unique School ID', s.schoolCode],
    ['Database School ID', s.id],
    ['UDISE Code', s.udiseCode],
    ['Registration / Recognition Code', s.registrationCode],
    ['Affiliation Number', s.affiliationNumber],
    ['School Category', s.schoolCategory],
    ['Management Type', s.managementType],
    ['Board', s.schoolBoard],
    ['Year Established', s.yearEstablished],
    ['Complete Address', `${s.address}, ${s.city}, ${s.district}, ${s.state} - ${s.pinCode}`],
    ['Block', s.block],
    ['Principal / Head Name', s.principalName],
    ['Principal Contact', s.principalContact],
    ['Coordinator Name', s.coordinatorName],
    ['Coordinator Email', s.coordinatorEmail],
    ['Coordinator Contact', s.coordinatorContact],
    ['Official School Email', s.schoolEmail],
    ['Registered Contact Number', s.schoolContactNumber],
    ['Website', s.schoolWebsite],
    ['Registration Date', s.registrationDate],
    ['Verification Status', s.verificationStatus],
    ['Verified At', s.verifiedAt],
    ['School Logo Status', s.logoStatus],
    ['Logo Uploaded At', s.logoUploadedAt],
    ['Reported Student Strength', s.totalStudentStrength],
    ['Registered Students on Portal', sum.totalStudents],
    ['New Students on Reporting Date', sum.newStudentsToday],
    ['Admin Remarks', s.remarks],
  ]);

  // 2. Student Records
  addTableSheet(wb, 'Student Records', [
    'Student ID', 'School ID', 'School Code', 'School Name', 'Full Name',
    'Class', 'Section', 'Date of Birth', 'Gender', 'Photo Uploaded', 'Photo Status', 'Photo Ref',
    'Registration Date', 'Daily/Cumulative', 'Registration Type', 'Registration Status', 'Verification Status', 'Payment Status',
  ], studentPersonalRows(data.students));

  // 3. Parent / Guardian Details
  addTableSheet(wb, 'Parent & Guardian Details', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
    'Parent / Guardian Name', 'Relationship', 'Mobile Number', 'Email Address',
    'City', 'District', 'State', 'PIN Code',
  ], options?.includeParentDetails === false ? [] : parentRows(data.students));

  // 4. Registration Summary
  const classEntries = Object.entries(sum.classWiseCounts).sort();
  addTableSheet(wb, 'Registration Summary', ['Metric / Class', 'Count'], [
    ['Total Registered Students (Cumulative)', sum.totalStudents],
    ['Newly Registered Students (Today)', sum.newStudentsToday],
    ['Updated Student Records (Today)', sum.updatedStudentsToday],
    ['Approved Registrations', sum.approvedRegistrations],
    ['Pending Registrations', sum.pendingRegistrations],
    ['Cancelled / Rejected Registrations', sum.cancelledRegistrations],
    ...classEntries.map(([cls, cnt]) => [cls, cnt] as [string, number]),
  ]);

  // 5. Payment Records
  addTableSheet(wb, 'Payment Records', [
    'Order Ref', 'Transaction ID', 'Cash Receipt No', 'Student ID', 'Student Name',
    'Mode', 'Source', 'Gateway', 'Amount (INR)', 'Refund (INR)', 'Status', 'Payment Date', 'Today?',
  ], options?.includePaymentDetails === false ? [] : data.payments.map((p) => [
    p.orderRef, p.transactionRef, p.cashReceiptNumber, p.studentUid, p.studentName,
    p.paymentMode, p.registrationSource, p.gateway, p.amount, p.refundAmount, p.status, p.paymentDate, p.isToday ? 'YES' : 'NO',
  ]), [8, 9]);

  // 6. Examination Details
  addTableSheet(wb, 'Examination Details', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
    'Examination', 'Eligibility', 'Attendance', 'Admit Card No',
    'AC Gen Status', 'AC Release Status', 'Marks Obtained', 'Total Marks', 'Percentage', 'Result Status', 'Merit / Rank',
  ], options?.includeExamDetails === false ? [] : examRows(data.students));

  // 7. Admit Card Status
  addTableSheet(wb, 'Admit Card Status', [
    'Student ID', 'School Code', 'Student Name', 'Class', 'Examination', 'Admit Card No', 'Generation Status', 'Release Status',
  ], data.students.map((st) => [
    st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.examTitle, st.admitCardNumber, st.admitCardGenStatus, st.admitCardReleaseStatus,
  ]));

  // 8. Marks and Results
  addTableSheet(wb, 'Marks & Results', [
    'Student ID', 'School Code', 'Student Name', 'Class', 'Subject Breakdown', 'Marks Obtained', 'Total Marks', 'Percentage', 'Grade', 'Result Status', 'Published Status', 'Merit / Rank',
  ], options?.includeExamDetails === false ? [] : data.students.map((st) => [
    st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.subjectBreakdown,
    st.marksObtained ?? 'Not Entered', st.totalMarks ?? 'N/A', st.percentage !== null ? Number(st.percentage.toFixed(2)) : 'N/A',
    st.grade, st.resultStatus, st.resultPublishedStatus, st.meritRank,
  ]));

  // 9. Report Card Status
  addTableSheet(wb, 'Report Card Status', [
    'Student ID', 'School Code', 'Student Name', 'Class', 'Report Card Status', 'Result Published',
  ], data.students.map((st) => [
    st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.reportCardStatus, st.resultPublishedStatus,
  ]));

  // 10. Certificate Status
  addTableSheet(wb, 'Certificate Status', [
    'Student ID', 'School Code', 'Student Name', 'Class', 'Certificate ID', 'Certificate Status', 'Issue Date', 'Verification Code',
  ], data.students.map((st) => [
    st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.certificateId, st.certificateStatus, st.certificateIssueDate, st.certificateVerificationCode,
  ]));

  // 11. Document Verification
  addTableSheet(wb, 'Document Verification', [
    'Type', 'Category / Doc Type', 'Label', 'File Name', 'Status', 'Uploaded At', 'Remarks',
  ], [
    ['LOGO', 'SCHOOL_LOGO', 'Official School Logo', 'Central Stored Logo', s.logoStatus, s.logoUploadedAt, 'Used for dual branding'],
    ...data.documents.map((d) => ['DOCUMENT', d.docType, d.label, d.fileName, d.status, d.uploadedAt, d.remarks]),
    ...data.photos.map((ph) => ['PHOTO', ph.category, ph.label, 'Infrastructure Photo', ph.status, ph.uploadedAt, ph.remarks]),
  ]);

  // 12. Daily Activity Log
  addTableSheet(wb, 'Daily Activity Log', [
    'Timestamp (IST)', 'Category', 'School Code', 'Student ID', 'Actor', 'Action', 'Details', 'Status',
  ], options?.includeActivityLog === false ? [] : data.dailyActivities.map((a) => [
    a.timestamp, a.category, a.schoolCode, a.studentUid, a.actor, a.action, a.details, a.status,
  ]));

  // Accent tab color for overview
  if (wb.worksheets[0]) wb.worksheets[0].properties.tabColor = { argb: GOLD };
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

export async function buildConsolidatedExcelWorkbook(
  data: ConsolidatedReportDataset,
  runCode: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'THE IMPERIAL EXPRESS';
  wb.created = new Date();
  const sum = data.summary;

  // 1. Overall Dashboard
  addKvSheet(wb, 'Overall Dashboard', [
    ['Run / Report Code', runCode],
    ['Reporting Date (IST)', data.reportDate],
    ['Generated At', data.generatedAt],
    ['Total Registered Schools', sum.totalSchools],
    ['Newly Registered Schools (Today)', sum.newSchoolsToday],
    ['Approved Schools', sum.approvedSchools],
    ['Pending Verification Schools', sum.pendingSchools],
    ['Total Registered Students', sum.totalStudents],
    ['Newly Registered Students (Today)', sum.newStudentsToday],
    ['Independent / Unassigned Students', data.independentStudentsCount],
    ['Total Online Collected (INR)', sum.totalOnlineCollected],
    ['Total Cash Collected (INR)', sum.totalCashCollected],
    ['Grand Total Collected (INR)', sum.totalCollected],
    ['Total Pending Amount (INR)', sum.totalPendingAmount],
    ['Failed Payments Count', sum.totalFailedPayments],
    ['Total Refunded Amount (INR)', sum.totalRefundedAmount],
    ['Admit Cards Generated', sum.admitCardsGenerated],
    ['Admit Cards Released', sum.admitCardsReleased],
    ['Attendance Present Records', sum.attendancePresent],
    ['Attendance Absent Records', sum.attendanceAbsent],
    ['Results Entered (Saved)', sum.resultsSaved],
    ['Results Published', sum.resultsPublished],
    ['Report Cards Generated', sum.reportCardsGenerated],
    ['Certificates Issued', sum.certificatesIssued],
    ['Pending Administrative Actions', sum.pendingActionsCount],
  ]);

  // 2. All Schools
  addTableSheet(wb, 'All Schools', [
    'School ID', 'School Code', 'School Name', 'UDISE Code', 'Reg Code', 'Board', 'Category',
    'City', 'District', 'State', 'PIN', 'Principal', 'Official Email', 'Contact No',
    'Reg Date', 'Status', 'Logo Status', 'Students Count', 'Collected (INR)', 'Pending (INR)',
  ], data.schools.map((sc) => [
    sc.school.id, sc.school.schoolCode, sc.school.schoolName, sc.school.udiseCode, sc.school.registrationCode,
    sc.school.schoolBoard, sc.school.schoolCategory, sc.school.city, sc.school.district, sc.school.state,
    sc.school.pinCode, sc.school.principalName, sc.school.schoolEmail, sc.school.schoolContactNumber,
    sc.school.registrationDate, sc.school.verificationStatus, sc.school.logoStatus,
    sc.summary.totalStudents, sc.summary.totalCollected, sc.summary.totalPendingAmount,
  ]), [17, 18, 19]);

  // 3. Complete Student Database
  addTableSheet(wb, 'Complete Student Database', [
    'Student ID', 'School ID', 'School Code', 'School Name', 'UDISE', 'Student Name', 'Class', 'Section',
    'DOB', 'Gender', 'Parent Name', 'Parent Mobile', 'Email', 'City', 'State',
    'Reg Date', 'Reg Status', 'Payment Status', 'Paid (INR)', 'Pending (INR)', 'Mode',
    'Admit Card No', 'AC Release', 'Attendance', 'Marks', 'Total', 'Percentage', 'Result Status', 'Certificate ID',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolId, s.schoolCode, s.schoolName, s.udiseCode, s.fullName, `Class ${s.currentClass}`, s.section,
    s.dateOfBirth, s.gender, s.parentName, s.parentMobile, s.studentEmail, s.city, s.state,
    s.registrationDate, s.registrationStatus, s.paymentStatus, s.amountPaid, s.amountPending, s.paymentMode,
    s.admitCardNumber, s.admitCardReleaseStatus, s.attendanceStatus, s.marksObtained ?? 'Not Entered',
    s.totalMarks ?? 'N/A', s.percentage !== null ? Number(s.percentage.toFixed(2)) : 'N/A', s.resultPublishedStatus, s.certificateId,
  ]), [18, 19]);

  // 4. Student Personal and Registration Details
  addTableSheet(wb, 'Student Personal & Reg', [
    'Student ID', 'School ID', 'School Code', 'School Name', 'Full Name',
    'Class', 'Section', 'Date of Birth', 'Gender', 'Photo Uploaded', 'Photo Status', 'Photo Ref',
    'Registration Date', 'Daily/Cumulative', 'Registration Type', 'Registration Status', 'Verification Status', 'Payment Status',
  ], studentPersonalRows(data.allStudents));

  // 5. Parent / Guardian Details
  addTableSheet(wb, 'Parent & Guardian Details', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
    'Parent / Guardian Name', 'Relationship', 'Mobile Number', 'Email Address',
    'City', 'District', 'State', 'PIN Code',
  ], parentRows(data.allStudents));

  // 6. School-wise Student Summary
  addTableSheet(wb, 'School-wise Student Summary', [
    'School Code', 'School Name', 'Total Students', 'New Today', 'Approved', 'Pending',
    'Admit Released', 'Results Published', 'Certificates Issued', 'Collected (INR)', 'Pending (INR)',
  ], data.schools.map((sc) => [
    sc.school.schoolCode, sc.school.schoolName, sc.summary.totalStudents, sc.summary.newStudentsToday,
    sc.summary.approvedRegistrations, sc.summary.pendingRegistrations, sc.summary.admitCardsReleased,
    sc.summary.resultsPublished, sc.summary.certificatesIssued, sc.summary.totalCollected, sc.summary.totalPendingAmount,
  ]), [2, 3, 4, 5, 6, 7, 8, 9, 10]);

  // 7. Registration Summary
  const clsRows = Object.entries(sum.classWiseCounts).sort().map(([k, v]) => [k, v]);
  addTableSheet(wb, 'Registration Summary', ['Category / Class', 'Count'], [
    ['Total Students', sum.totalStudents],
    ['New Today', sum.newStudentsToday],
    ['Independent Students', data.independentStudentsCount],
    ...clsRows,
  ]);

  // 8. Consolidated Payments
  addTableSheet(wb, 'Consolidated Payments', [
    'Order Ref', 'Transaction ID', 'Cash Receipt No', 'Student ID', 'School Code', 'School Name',
    'Payer', 'Email', 'Mode', 'Source', 'Gateway', 'Amount (INR)', 'Refund (INR)', 'Status', 'Date',
  ], data.allPayments.map((p) => [
    p.orderRef, p.transactionRef, p.cashReceiptNumber, p.studentUid, p.schoolCode, p.schoolName,
    p.payerName, p.payerEmail, p.paymentMode, p.registrationSource, p.gateway, p.amount, p.refundAmount, p.status, p.paymentDate,
  ]), [11, 12]);

  // 9. Student Payment Records
  addTableSheet(wb, 'Student Payment Records', [
    'Student ID', 'School Code', 'Student Name', 'Class', 'Fee (INR)', 'Paid (INR)', 'Pending (INR)',
    'Payment Mode', 'Online Tx ID', 'Cash Receipt', 'Payment Date', 'Status', 'Refund',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolCode, s.fullName, `Class ${s.currentClass}`, s.regFee, s.amountPaid, s.amountPending,
    s.paymentMode, s.onlineTransactionId, s.cashReceiptNumber, s.paymentDate, s.paymentStatus, s.refundStatus,
  ]), [4, 5, 6]);

  // 10. Examination Progress
  addTableSheet(wb, 'Examination Progress', ['Metric', 'Count'], [
    ['Admit Cards Generated', sum.admitCardsGenerated],
    ['Admit Cards Released', sum.admitCardsReleased],
    ['Attendance Present', sum.attendancePresent],
    ['Attendance Absent', sum.attendanceAbsent],
    ['Marks Entered (Saved)', sum.resultsSaved],
    ['Results Published', sum.resultsPublished],
    ['Report Cards Generated', sum.reportCardsGenerated],
    ['Certificates Issued', sum.certificatesIssued],
  ]);

  // 11. Student Examination Records
  addTableSheet(wb, 'Student Examination Records', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
    'Examination', 'Eligibility', 'Attendance', 'Admit Card No',
    'AC Gen Status', 'AC Release Status', 'Marks Obtained', 'Total Marks', 'Percentage', 'Result Status', 'Merit / Rank',
  ], examRows(data.allStudents));

  // 12. Admit Card Records
  addTableSheet(wb, 'Admit Card Records', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Exam', 'Roll / AC No', 'Generated', 'Released',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`, s.examTitle, s.admitCardNumber, s.admitCardGenStatus, s.admitCardReleaseStatus,
  ]));

  // 13. Student Subject-wise Marks
  addTableSheet(wb, 'Student Subject-wise Marks', [
    'Student ID', 'School Code', 'Student Name', 'Class', 'Subject Breakdown', 'Marks Obtained', 'Total Marks',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolCode, s.fullName, `Class ${s.currentClass}`, s.subjectBreakdown, s.marksObtained ?? 'Not Entered', s.totalMarks ?? 'N/A',
  ]));

  // 14. Student Result and Ranking Records
  addTableSheet(wb, 'Student Result & Ranking', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Marks', 'Total', 'Percentage', 'Grade', 'Status', 'Published', 'Merit / Rank',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`,
    s.marksObtained ?? 'Not Entered', s.totalMarks ?? 'N/A', s.percentage !== null ? Number(s.percentage.toFixed(2)) : 'N/A',
    s.grade, s.resultStatus, s.resultPublishedStatus, s.meritRank,
  ]));

  // 15. Report Card Records
  addTableSheet(wb, 'Report Card Records', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Report Card Status', 'Result Published',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`, s.reportCardStatus, s.resultPublishedStatus,
  ]));

  // 16. Certificate Records
  addTableSheet(wb, 'Certificate Records', [
    'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Certificate ID', 'Status', 'Issue Date', 'Verification Code',
  ], data.allStudents.map((s) => [
    s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`, s.certificateId, s.certificateStatus, s.certificateIssueDate, s.certificateVerificationCode,
  ]));

  // 17. Verification Status
  addTableSheet(wb, 'Verification Status', [
    'School Code', 'School Name', 'UDISE', 'School Status', 'Logo Status', 'Pending Docs', 'Photos Verified', 'Photos Total', 'Remarks',
  ], data.schools.map((sc) => [
    sc.school.schoolCode, sc.school.schoolName, sc.school.udiseCode, sc.school.verificationStatus, sc.school.logoStatus,
    sc.summary.pendingDocsCount, sc.summary.verifiedPhotosCount, sc.summary.totalPhotosCount, sc.school.remarks,
  ]));

  // 18. Student Activity History
  addTableSheet(wb, 'Student Activity History', [
    'Timestamp (IST)', 'Category', 'Student ID', 'Actor', 'Action', 'Details', 'Status',
  ], data.studentActivityHistory.map((a) => [a.timestamp, a.category, a.studentUid, a.actor, a.action, a.details, a.status]));

  // 19. School Activity History
  addTableSheet(wb, 'School Activity History', [
    'Timestamp (IST)', 'Category', 'School Code', 'Actor', 'Action', 'Details', 'Status',
  ], data.schoolActivityHistory.map((a) => [a.timestamp, a.category, a.schoolCode, a.actor, a.action, a.details, a.status]));

  // 20. Daily Activity Log
  addTableSheet(wb, 'Daily Activity Log', [
    'Timestamp (IST)', 'Category', 'School Code', 'Student ID', 'Actor', 'Action', 'Details', 'Status',
  ], data.allDailyActivities.map((a) => [a.timestamp, a.category, a.schoolCode, a.studentUid, a.actor, a.action, a.details, a.status]));

  if (wb.worksheets[0]) wb.worksheets[0].properties.tabColor = { argb: GOLD };
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

export async function buildCompleteStudentDatabaseExcel(
  students: StudentFlatRow[],
  reportDate: string,
  titleLabel = 'Complete Student Database'
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'THE IMPERIAL EXPRESS';
  wb.created = new Date();

  addTableSheet(wb, titleLabel.slice(0, 31), [
    'Student ID', 'School ID', 'School Code', 'School Name', 'UDISE Code',
    'Student Full Name', 'Class', 'Section', 'Date of Birth', 'Gender',
    'Photo Status', 'Registration Date', 'Reg Type', 'Reg Status',
    'Parent / Guardian Name', 'Parent Mobile', 'Parent Email',
    'City', 'District', 'State', 'PIN Code',
    'Fee (INR)', 'Paid (INR)', 'Pending (INR)', 'Payment Mode', 'Online Tx ID', 'Cash Receipt', 'Payment Status',
    'Exam', 'Eligibility', 'Attendance', 'Admit Card No', 'AC Status', 'AC Release',
    'Subject Breakdown', 'Marks Obtained', 'Total Marks', 'Percentage', 'Grade', 'Result Status', 'Merit / Rank',
    'Report Card Status', 'Certificate ID', 'Certificate Status', 'Cert Issue Date', 'Report Date',
  ], students.map((s) => [
    s.studentUid, s.schoolId, s.schoolCode, s.schoolName, s.udiseCode,
    s.fullName, `Class ${s.currentClass}`, s.section, s.dateOfBirth, s.gender,
    s.photoStatus, s.registrationDate, s.registrationType, s.registrationStatus,
    s.parentName, s.parentMobile, s.parentEmail,
    s.city, s.district, s.state, s.pinCode,
    s.regFee, s.amountPaid, s.amountPending, s.paymentMode, s.onlineTransactionId, s.cashReceiptNumber, s.paymentStatus,
    s.examTitle, s.examEligibility, s.attendanceStatus, s.admitCardNumber, s.admitCardGenStatus, s.admitCardReleaseStatus,
    s.subjectBreakdown, s.marksObtained ?? 'Not Entered', s.totalMarks ?? 'N/A', s.percentage !== null ? Number(s.percentage.toFixed(2)) : 'N/A',
    s.grade, s.resultPublishedStatus, s.meritRank,
    s.reportCardStatus, s.certificateId, s.certificateStatus, s.certificateIssueDate, reportDate,
  ]), [21, 22, 23]);

  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}
