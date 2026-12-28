import { buildMultiSheetXlsx, type XlsxSheetInput } from '@/lib/xlsx-builder';
import type { ConsolidatedReportDataset, SchoolReportDataset, StudentFlatRow } from './data-collector';

function kvSheet(name: string, pairs: Array<[string, string | number]>): XlsxSheetInput {
  return {
    name,
    headers: ['Field', 'Value'],
    rows: pairs,
    autoFilter: false,
    colWidths: [34, 58],
  };
}

function tableSheet(
  name: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
  sumColIndices: number[] = []
): XlsxSheetInput {
  return {
    name,
    headers,
    rows,
    sumColIndices,
    autoFilter: true,
  };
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
  const s = data.school;
  const sum = data.summary;
  const classEntries = Object.entries(sum.classWiseCounts).sort();

  const sheets: XlsxSheetInput[] = [
    // 1. School Profile
    kvSheet('School Profile', [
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
    ]),
    // 2. Student Records
    tableSheet('Student Records', [
      'Student ID', 'School ID', 'School Code', 'School Name', 'Full Name',
      'Class', 'Section', 'Date of Birth', 'Gender', 'Photo Uploaded', 'Photo Status', 'Photo Ref',
      'Registration Date', 'Daily/Cumulative', 'Registration Type', 'Registration Status', 'Verification Status', 'Payment Status',
    ], studentPersonalRows(data.students)),
    // 3. Parent / Guardian Details
    tableSheet('Parent & Guardian Details', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
      'Parent / Guardian Name', 'Relationship', 'Mobile Number', 'Email Address',
      'City', 'District', 'State', 'PIN Code',
    ], options?.includeParentDetails === false ? [] : parentRows(data.students)),
    // 4. Registration Summary
    tableSheet('Registration Summary', ['Metric / Class', 'Count'], [
      ['Total Registered Students (Cumulative)', sum.totalStudents],
      ['Newly Registered Students (Today)', sum.newStudentsToday],
      ['Updated Student Records (Today)', sum.updatedStudentsToday],
      ['Approved Registrations', sum.approvedRegistrations],
      ['Pending Registrations', sum.pendingRegistrations],
      ['Cancelled / Rejected Registrations', sum.cancelledRegistrations],
      ...classEntries.map(([cls, cnt]) => [cls, cnt] as [string, number]),
    ]),
    // 5. Payment Records
    tableSheet('Payment Records', [
      'Order Ref', 'Transaction ID', 'Cash Receipt No', 'Student ID', 'Student Name',
      'Mode', 'Source', 'Gateway', 'Amount (INR)', 'Refund (INR)', 'Status', 'Payment Date', 'Today?',
    ], options?.includePaymentDetails === false ? [] : data.payments.map((p) => [
      p.orderRef, p.transactionRef, p.cashReceiptNumber, p.studentUid, p.studentName,
      p.paymentMode, p.registrationSource, p.gateway, p.amount, p.refundAmount, p.status, p.paymentDate, p.isToday ? 'YES' : 'NO',
    ]), [8, 9]),
    // 6. Examination Details
    tableSheet('Examination Details', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
      'Examination', 'Eligibility', 'Attendance', 'Admit Card No',
      'AC Gen Status', 'AC Release Status', 'Marks Obtained', 'Total Marks', 'Percentage', 'Result Status', 'Merit / Rank',
    ], options?.includeExamDetails === false ? [] : examRows(data.students)),
    // 7. Admit Card Status
    tableSheet('Admit Card Status', [
      'Student ID', 'School Code', 'Student Name', 'Class', 'Examination', 'Admit Card No', 'Generation Status', 'Release Status',
    ], data.students.map((st) => [
      st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.examTitle, st.admitCardNumber, st.admitCardGenStatus, st.admitCardReleaseStatus,
    ])),
    // 8. Marks and Results
    tableSheet('Marks & Results', [
      'Student ID', 'School Code', 'Student Name', 'Class', 'Subject Breakdown', 'Marks Obtained', 'Total Marks', 'Percentage', 'Grade', 'Result Status', 'Published Status', 'Merit / Rank',
    ], options?.includeExamDetails === false ? [] : data.students.map((st) => [
      st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.subjectBreakdown,
      st.marksObtained ?? 'Not Entered', st.totalMarks ?? 'N/A', st.percentage !== null ? Number(st.percentage.toFixed(2)) : 'N/A',
      st.grade, st.resultStatus, st.resultPublishedStatus, st.meritRank,
    ])),
    // 9. Report Card Status
    tableSheet('Report Card Status', [
      'Student ID', 'School Code', 'Student Name', 'Class', 'Report Card Status', 'Result Published',
    ], data.students.map((st) => [
      st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.reportCardStatus, st.resultPublishedStatus,
    ])),
    // 10. Certificate Status
    tableSheet('Certificate Status', [
      'Student ID', 'School Code', 'Student Name', 'Class', 'Certificate ID', 'Certificate Status', 'Issue Date', 'Verification Code',
    ], data.students.map((st) => [
      st.studentUid, st.schoolCode, st.fullName, `Class ${st.currentClass}`, st.certificateId, st.certificateStatus, st.certificateIssueDate, st.certificateVerificationCode,
    ])),
    // 11. Document Verification
    tableSheet('Document Verification', [
      'Type', 'Category / Doc Type', 'Label', 'File Name', 'Status', 'Uploaded At', 'Remarks',
    ], [
      ['LOGO', 'SCHOOL_LOGO', 'Official School Logo', 'Central Stored Logo', s.logoStatus, s.logoUploadedAt, 'Used for dual branding'],
      ...data.documents.map((d) => ['DOCUMENT', d.docType, d.label, d.fileName, d.status, d.uploadedAt, d.remarks]),
      ...data.photos.map((ph) => ['PHOTO', ph.category, ph.label, 'Infrastructure Photo', ph.status, ph.uploadedAt, ph.remarks]),
    ]),
    // 12. Daily Activity Log
    tableSheet('Daily Activity Log', [
      'Timestamp (IST)', 'Category', 'School Code', 'Student ID', 'Actor', 'Action', 'Details', 'Status',
    ], options?.includeActivityLog === false ? [] : data.dailyActivities.map((a) => [
      a.timestamp, a.category, a.schoolCode, a.studentUid, a.actor, a.action, a.details, a.status,
    ])),
  ];

  return buildMultiSheetXlsx(sheets);
}

export async function buildConsolidatedExcelWorkbook(
  data: ConsolidatedReportDataset,
  runCode: string
): Promise<Buffer> {
  const sum = data.summary;
  const clsRows = Object.entries(sum.classWiseCounts).sort().map(([k, v]) => [k, v]);

  const sheets: XlsxSheetInput[] = [
    // 1. Overall Dashboard
    kvSheet('Overall Dashboard', [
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
    ]),
    // 2. All Schools
    tableSheet('All Schools', [
      'School ID', 'School Code', 'School Name', 'UDISE Code', 'Reg Code', 'Board', 'Category',
      'City', 'District', 'State', 'PIN', 'Principal', 'Official Email', 'Contact No',
      'Reg Date', 'Status', 'Logo Status', 'Students Count', 'Collected (INR)', 'Pending (INR)',
    ], data.schools.map((sc) => [
      sc.school.id, sc.school.schoolCode, sc.school.schoolName, sc.school.udiseCode, sc.school.registrationCode,
      sc.school.schoolBoard, sc.school.schoolCategory, sc.school.city, sc.school.district, sc.school.state,
      sc.school.pinCode, sc.school.principalName, sc.school.schoolEmail, sc.school.schoolContactNumber,
      sc.school.registrationDate, sc.school.verificationStatus, sc.school.logoStatus,
      sc.summary.totalStudents, sc.summary.totalCollected, sc.summary.totalPendingAmount,
    ]), [17, 18, 19]),
    // 3. Complete Student Database
    tableSheet('Complete Student Database', [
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
    ]), [18, 19]),
    // 4. Student Personal & Reg
    tableSheet('Student Personal & Reg', [
      'Student ID', 'School ID', 'School Code', 'School Name', 'Full Name',
      'Class', 'Section', 'Date of Birth', 'Gender', 'Photo Uploaded', 'Photo Status', 'Photo Ref',
      'Registration Date', 'Daily/Cumulative', 'Registration Type', 'Registration Status', 'Verification Status', 'Payment Status',
    ], studentPersonalRows(data.allStudents)),
    // 5. Parent & Guardian Details
    tableSheet('Parent & Guardian Details', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
      'Parent / Guardian Name', 'Relationship', 'Mobile Number', 'Email Address',
      'City', 'District', 'State', 'PIN Code',
    ], parentRows(data.allStudents)),
    // 6. School-wise Student Summary
    tableSheet('School-wise Student Summary', [
      'School Code', 'School Name', 'Total Students', 'New Today', 'Approved', 'Pending',
      'Admit Released', 'Results Published', 'Certificates Issued', 'Collected (INR)', 'Pending (INR)',
    ], data.schools.map((sc) => [
      sc.school.schoolCode, sc.school.schoolName, sc.summary.totalStudents, sc.summary.newStudentsToday,
      sc.summary.approvedRegistrations, sc.summary.pendingRegistrations, sc.summary.admitCardsReleased,
      sc.summary.resultsPublished, sc.summary.certificatesIssued, sc.summary.totalCollected, sc.summary.totalPendingAmount,
    ]), [2, 3, 4, 5, 6, 7, 8, 9, 10]),
    // 7. Registration Summary
    tableSheet('Registration Summary', ['Category / Class', 'Count'], [
      ['Total Students', sum.totalStudents],
      ['New Today', sum.newStudentsToday],
      ['Independent Students', data.independentStudentsCount],
      ...clsRows,
    ]),
    // 8. Consolidated Payments
    tableSheet('Consolidated Payments', [
      'Order Ref', 'Transaction ID', 'Cash Receipt No', 'Student ID', 'School Code', 'School Name',
      'Payer', 'Email', 'Mode', 'Source', 'Gateway', 'Amount (INR)', 'Refund (INR)', 'Status', 'Date',
    ], data.allPayments.map((p) => [
      p.orderRef, p.transactionRef, p.cashReceiptNumber, p.studentUid, p.schoolCode, p.schoolName,
      p.payerName, p.payerEmail, p.paymentMode, p.registrationSource, p.gateway, p.amount, p.refundAmount, p.status, p.paymentDate,
    ]), [11, 12]),
    // 9. Student Payment Records
    tableSheet('Student Payment Records', [
      'Student ID', 'School Code', 'Student Name', 'Class', 'Fee (INR)', 'Paid (INR)', 'Pending (INR)',
      'Payment Mode', 'Online Tx ID', 'Cash Receipt', 'Payment Date', 'Status', 'Refund',
    ], data.allStudents.map((s) => [
      s.studentUid, s.schoolCode, s.fullName, `Class ${s.currentClass}`, s.regFee, s.amountPaid, s.amountPending,
      s.paymentMode, s.onlineTransactionId, s.cashReceiptNumber, s.paymentDate, s.paymentStatus, s.refundStatus,
    ]), [4, 5, 6]),
    // 10. Examination Progress
    tableSheet('Examination Progress', ['Metric', 'Count'], [
      ['Admit Cards Generated', sum.admitCardsGenerated],
      ['Admit Cards Released', sum.admitCardsReleased],
      ['Attendance Present', sum.attendancePresent],
      ['Attendance Absent', sum.attendanceAbsent],
      ['Marks Entered (Saved)', sum.resultsSaved],
      ['Results Published', sum.resultsPublished],
      ['Report Cards Generated', sum.reportCardsGenerated],
      ['Certificates Issued', sum.certificatesIssued],
    ]),
    // 11. Student Examination Records
    tableSheet('Student Examination Records', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class',
      'Examination', 'Eligibility', 'Attendance', 'Admit Card No',
      'AC Gen Status', 'AC Release Status', 'Marks Obtained', 'Total Marks', 'Percentage', 'Result Status', 'Merit / Rank',
    ], examRows(data.allStudents)),
    // 12. Admit Card Records
    tableSheet('Admit Card Records', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Exam', 'Roll / AC No', 'Generated', 'Released',
    ], data.allStudents.map((s) => [
      s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`, s.examTitle, s.admitCardNumber, s.admitCardGenStatus, s.admitCardReleaseStatus,
    ])),
    // 13. Student Subject-wise Marks
    tableSheet('Student Subject-wise Marks', [
      'Student ID', 'School Code', 'Student Name', 'Class', 'Subject Breakdown', 'Marks Obtained', 'Total Marks',
    ], data.allStudents.map((s) => [
      s.studentUid, s.schoolCode, s.fullName, `Class ${s.currentClass}`, s.subjectBreakdown, s.marksObtained ?? 'Not Entered', s.totalMarks ?? 'N/A',
    ])),
    // 14. Student Result & Ranking
    tableSheet('Student Result & Ranking', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Marks', 'Total', 'Percentage', 'Grade', 'Status', 'Published', 'Merit / Rank',
    ], data.allStudents.map((s) => [
      s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`,
      s.marksObtained ?? 'Not Entered', s.totalMarks ?? 'N/A', s.percentage !== null ? Number(s.percentage.toFixed(2)) : 'N/A',
      s.grade, s.resultStatus, s.resultPublishedStatus, s.meritRank,
    ])),
    // 15. Report Card Records
    tableSheet('Report Card Records', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Report Card Status', 'Result Published',
    ], data.allStudents.map((s) => [
      s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`, s.reportCardStatus, s.resultPublishedStatus,
    ])),
    // 16. Certificate Records
    tableSheet('Certificate Records', [
      'Student ID', 'School Code', 'School Name', 'Student Name', 'Class', 'Certificate ID', 'Status', 'Issue Date', 'Verification Code',
    ], data.allStudents.map((s) => [
      s.studentUid, s.schoolCode, s.schoolName, s.fullName, `Class ${s.currentClass}`, s.certificateId, s.certificateStatus, s.certificateIssueDate, s.certificateVerificationCode,
    ])),
    // 17. Verification Status
    tableSheet('Verification Status', [
      'School Code', 'School Name', 'UDISE', 'School Status', 'Logo Status', 'Pending Docs', 'Photos Verified', 'Photos Total', 'Remarks',
    ], data.schools.map((sc) => [
      sc.school.schoolCode, sc.school.schoolName, sc.school.udiseCode, sc.school.verificationStatus, sc.school.logoStatus,
      sc.summary.pendingDocsCount, sc.summary.verifiedPhotosCount, sc.summary.totalPhotosCount, sc.school.remarks,
    ])),
    // 18. Student Activity History
    tableSheet('Student Activity History', [
      'Timestamp (IST)', 'Category', 'Student ID', 'Actor', 'Action', 'Details', 'Status',
    ], data.studentActivityHistory.map((a) => [a.timestamp, a.category, a.studentUid, a.actor, a.action, a.details, a.status])),
    // 19. School Activity History
    tableSheet('School Activity History', [
      'Timestamp (IST)', 'Category', 'School Code', 'Actor', 'Action', 'Details', 'Status',
    ], data.schoolActivityHistory.map((a) => [a.timestamp, a.category, a.schoolCode, a.actor, a.action, a.details, a.status])),
    // 20. Daily Activity Log
    tableSheet('Daily Activity Log', [
      'Timestamp (IST)', 'Category', 'School Code', 'Student ID', 'Actor', 'Action', 'Details', 'Status',
    ], data.allDailyActivities.map((a) => [a.timestamp, a.category, a.schoolCode, a.studentUid, a.actor, a.action, a.details, a.status])),
  ];

  return buildMultiSheetXlsx(sheets);
}

export async function buildCompleteStudentDatabaseExcel(
  students: StudentFlatRow[],
  reportDate: string,
  titleLabel = 'Complete Student Database'
): Promise<Buffer> {
  return buildMultiSheetXlsx([
    tableSheet(titleLabel, [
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
    ]), [21, 22, 23]),
  ]);
}
