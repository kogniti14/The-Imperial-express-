import prisma from '@/lib/prisma';

export const IST_TIMEZONE = 'Asia/Kolkata';

export function getIstDateParts(date: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = map.year || '2026';
  const month = map.month || '01';
  const day = map.day || '01';
  const hour = Number(map.hour === '24' ? '0' : map.hour || '0');
  const minute = Number(map.minute || '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    hour,
    minute,
    timestampLabel: `${year}-${month}-${day} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${map.second || '00'} IST`,
  };
}

export function getIstDayRangeUtc(reportDate: string): { start: Date; end: Date } {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(reportDate) ? reportDate : getIstDateParts().dateStr;
  // IST is fixed UTC+05:30 (no DST)
  const start = new Date(`${safe}T00:00:00.000+05:30`);
  const end = new Date(`${safe}T23:59:59.999+05:30`);
  return { start, end };
}

export function formatIsoDate(d: Date | string | null | undefined): string {
  if (!d) return 'Not Available';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return 'Not Available';
  return dt.toLocaleDateString('en-IN', { timeZone: IST_TIMEZONE, day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatIsoDateTime(d: Date | string | null | undefined): string {
  if (!d) return 'Not Available';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return 'Not Available';
  return (
    dt.toLocaleString('en-IN', {
      timeZone: IST_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

function isWithinDay(d: Date | null | undefined, start: Date, end: Date): boolean {
  if (!d) return false;
  const t = d.getTime();
  return t >= start.getTime() && t <= end.getTime();
}

export interface StudentFlatRow {
  studentId: string;
  studentUid: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  udiseCode: string;
  schoolOfficialEmail: string;
  schoolContactNumber: string;
  fullName: string;
  currentClass: string;
  section: string;
  dateOfBirth: string;
  gender: string;
  hasPhoto: boolean;
  photoStatus: string;
  photoRef: string;
  registrationDate: string;
  registrationCreatedAt: Date;
  registrationUpdatedAt: Date;
  isNewToday: boolean;
  isUpdatedToday: boolean;
  registrationType: string;
  registrationStatus: string;
  verificationStatus: string;
  paymentStatus: string;
  parentName: string;
  parentRelationship: string;
  parentMobile: string;
  parentEmail: string;
  studentEmail: string;
  studentMobile: string;
  address: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  regFee: number;
  amountPaid: number;
  amountPending: number;
  paymentMode: string;
  onlineTransactionId: string;
  cashReceiptNumber: string;
  paymentDate: string;
  refundStatus: string;
  examTitle: string;
  examEligibility: string;
  attendanceStatus: string;
  admitCardNumber: string;
  admitCardGenStatus: string;
  admitCardReleaseStatus: string;
  subjectBreakdown: string;
  marksObtained: number | null;
  totalMarks: number | null;
  percentage: number | null;
  grade: string;
  resultStatus: string;
  resultPublishedStatus: string;
  meritRank: string;
  reportCardStatus: string;
  certificateId: string;
  certificateStatus: string;
  certificateIssueDate: string;
  certificateVerificationCode: string;
}

export interface PaymentFlatRow {
  id: string;
  orderRef: string;
  transactionRef: string;
  cashReceiptNumber: string;
  studentUid: string;
  studentName: string;
  schoolId: string;
  schoolCode: string;
  schoolName: string;
  payerName: string;
  payerEmail: string;
  amount: number;
  currency: string;
  paymentMode: string;
  registrationSource: string;
  gateway: string;
  method: string;
  status: string;
  refundAmount: number;
  refundReason: string;
  paymentDate: string;
  isToday: boolean;
}

export interface ActivityRow {
  timestamp: string;
  category: string;
  schoolCode: string;
  studentUid: string;
  actor: string;
  action: string;
  details: string;
  status: string;
}

export interface SchoolReportDataset {
  reportDate: string;
  generatedAt: string;
  isTodayFilter: { start: Date; end: Date };
  school: {
    id: string;
    schoolCode: string;
    schoolName: string;
    udiseCode: string;
    registrationCode: string;
    affiliationNumber: string;
    schoolCategory: string;
    managementType: string;
    schoolBoard: string;
    yearEstablished: string;
    address: string;
    block: string;
    city: string;
    district: string;
    state: string;
    pinCode: string;
    principalName: string;
    principalContact: string;
    coordinatorName: string;
    coordinatorEmail: string;
    coordinatorContact: string;
    schoolEmail: string;
    recipientEmail: string;
    schoolContactNumber: string;
    schoolWebsite: string;
    registrationDate: string;
    verificationStatus: string;
    verifiedAt: string;
    logoStatus: string;
    logoUploadedAt: string;
    remarks: string;
    totalStudentStrength: number;
    isNewToday: boolean;
    isUpdatedToday: boolean;
  };
  students: StudentFlatRow[];
  payments: PaymentFlatRow[];
  documents: Array<{ docType: string; label: string; fileName: string; status: string; uploadedAt: string; remarks: string }>;
  photos: Array<{ category: string; label: string; status: string; uploadedAt: string; remarks: string }>;
  dailyActivities: ActivityRow[];
  summary: {
    totalStudents: number;
    newStudentsToday: number;
    updatedStudentsToday: number;
    pendingRegistrations: number;
    cancelledRegistrations: number;
    approvedRegistrations: number;
    classWiseCounts: Record<string, number>;
    totalOnlineCollected: number;
    totalCashCollected: number;
    totalCollected: number;
    totalPendingAmount: number;
    totalFailedCount: number;
    totalRefundedAmount: number;
    admitCardsGenerated: number;
    admitCardsReleased: number;
    resultsSaved: number;
    resultsPublished: number;
    reportCardsGenerated: number;
    certificatesIssued: number;
    pendingDocsCount: number;
    verifiedPhotosCount: number;
    totalPhotosCount: number;
  };
}

export interface ConsolidatedReportDataset {
  reportDate: string;
  generatedAt: string;
  totalSchools: number;
  newSchoolsToday: number;
  totalStudents: number;
  newStudentsToday: number;
  independentStudentsCount: number;
  schools: SchoolReportDataset[];
  allStudents: StudentFlatRow[];
  allPayments: PaymentFlatRow[];
  allDailyActivities: ActivityRow[];
  schoolActivityHistory: ActivityRow[];
  studentActivityHistory: ActivityRow[];
  summary: {
    totalSchools: number;
    newSchoolsToday: number;
    approvedSchools: number;
    pendingSchools: number;
    totalStudents: number;
    newStudentsToday: number;
    classWiseCounts: Record<string, number>;
    totalOnlineCollected: number;
    totalCashCollected: number;
    totalCollected: number;
    totalPendingAmount: number;
    totalFailedPayments: number;
    totalRefundedAmount: number;
    admitCardsGenerated: number;
    admitCardsReleased: number;
    attendancePresent: number;
    attendanceAbsent: number;
    resultsSaved: number;
    resultsPublished: number;
    reportCardsGenerated: number;
    certificatesIssued: number;
    pendingActionsCount: number;
  };
}

function buildStudentRow(
  student: any,
  schoolMeta: { id: string; schoolCode: string; schoolName: string; udiseCode: string; schoolEmail: string; schoolContactNumber: string } | null,
  start: Date,
  end: Date
): StudentFlatRow {
  const regs: any[] = student.registrations || [];
  const latestReg = regs[0] || null;
  const regPayments: any[] = latestReg?.payments || [];
  const successPayments = regs.flatMap((r) => (r.payments || []).filter((p: any) => p.status === 'SUCCESS'));
  const allRegPayments = regs.flatMap((r) => r.payments || []);
  const latestPay = successPayments[0] || regPayments[0] || allRegPayments[0] || null;
  const admit = latestReg?.admitCard || (student.admitCards || [])[0] || null;
  const result = latestReg?.result || (student.results || [])[0] || null;
  const cert = (student.certificates || [])[0] || null;
  const attendance = (student.attendanceRecords || [])[0] || null;

  const amountPaid = successPayments.reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
  const totalFee = regs.reduce((s: number, r: any) => s + Number(r.finalFee || 0), 0);
  const amountPending = latestReg?.paymentStatus === 'PAID' ? 0 : Math.max(0, totalFee - amountPaid);

  let breakdownText = 'Not Available';
  if (result?.subjectBreakdown) {
    try {
      const parsed = JSON.parse(result.subjectBreakdown);
      if (Array.isArray(parsed)) {
        breakdownText = parsed.map((x: any) => `${x.topic || x.subject || 'Sub'}: ${x.obtained ?? x.marks ?? 0}/${x.total ?? x.maxMarks ?? 0}`).join('; ');
      } else if (typeof parsed === 'object') {
        breakdownText = Object.entries(parsed).map(([k, v]) => `${k}: ${v}`).join('; ');
      }
    } catch {
      breakdownText = String(result.subjectBreakdown).slice(0, 120);
    }
  }

  const rankParts: string[] = [];
  if (result?.nationalRank) rankParts.push(`National #${result.nationalRank}`);
  if (result?.stateRank) rankParts.push(`State #${result.stateRank}`);
  if (result?.districtRank) rankParts.push(`District #${result.districtRank}`);
  if (result?.schoolRank) rankParts.push(`School #${result.schoolRank}`);

  const onlineTx = successPayments.find((p: any) => p.paymentMode === 'ONLINE')?.transactionRef || (latestPay?.paymentMode === 'ONLINE' ? latestPay?.transactionRef : null);
  const cashRec = successPayments.find((p: any) => p.cashReceiptNumber)?.cashReceiptNumber || latestPay?.cashReceiptNumber;
  const refundPay = allRegPayments.find((p: any) => p.status === 'REFUNDED' || Number(p.refundAmount || 0) > 0);

  return {
    studentId: student.id,
    studentUid: student.studentUid,
    // Strictly keyed by actual School ID relationship — NEVER by school name!
    schoolId: schoolMeta?.id || 'UNASSIGNED',
    schoolCode: schoolMeta?.schoolCode || 'INDIVIDUAL',
    schoolName: schoolMeta?.schoolName || student.schoolName || 'Independent / Unassigned',
    udiseCode: schoolMeta?.udiseCode || 'Not Provided',
    schoolOfficialEmail: schoolMeta?.schoolEmail || 'Not Provided',
    schoolContactNumber: schoolMeta?.schoolContactNumber || 'Not Provided',
    fullName: student.fullName,
    currentClass: student.currentClass || 'Not Provided',
    section: student.section || 'Not Provided',
    dateOfBirth: student.dateOfBirth ? formatIsoDate(student.dateOfBirth) : 'Not Provided',
    gender: student.gender || 'Not Provided',
    hasPhoto: Boolean(student.photoUrl),
    photoStatus: student.photoStatus || 'PENDING',
    photoRef: student.photoUrl ? `/api/students/${student.studentUid}/photo` : 'Missing',
    registrationDate: formatIsoDate(student.createdAt),
    registrationCreatedAt: student.createdAt,
    registrationUpdatedAt: student.updatedAt,
    isNewToday: isWithinDay(student.createdAt, start, end),
    isUpdatedToday: isWithinDay(student.updatedAt, start, end) && !isWithinDay(student.createdAt, start, end),
    registrationType: latestReg?.mode || (schoolMeta ? 'SCHOOL_LINKED' : 'INDIVIDUAL'),
    registrationStatus: latestReg?.status || 'PROFILE_ONLY',
    verificationStatus: student.photoStatus === 'VERIFIED' ? 'PHOTO_VERIFIED' : student.photoStatus || 'PENDING',
    paymentStatus: latestReg?.paymentStatus || (amountPaid > 0 ? 'PAID' : 'UNPAID'),
    parentName: student.parentName || 'Not Provided',
    parentRelationship: 'Parent / Guardian',
    parentMobile: student.parentMobile || 'Not Provided',
    parentEmail: student.user?.email || 'Not Provided',
    studentEmail: student.user?.email || 'Not Provided',
    studentMobile: student.user?.mobile || student.parentMobile || 'Not Provided',
    address: student.schoolAddress || 'Not Provided',
    city: student.city || 'Not Provided',
    district: student.district || 'Not Provided',
    state: student.state || 'Not Provided',
    pinCode: student.pinCode || 'Not Provided',
    regFee: totalFee,
    amountPaid,
    amountPending,
    paymentMode: latestPay?.paymentMode || 'Not Available',
    onlineTransactionId: onlineTx || 'Not Available',
    cashReceiptNumber: cashRec || 'Not Applicable',
    paymentDate: latestPay?.verifiedAt || latestPay?.confirmedAt || latestPay?.createdAt ? formatIsoDate(latestPay?.verifiedAt || latestPay?.confirmedAt || latestPay?.createdAt) : 'Not Available',
    refundStatus: refundPay ? `REFUNDED (INR ${refundPay.refundAmount ?? refundPay.amount})` : 'None',
    examTitle: latestReg?.examination?.title || 'Not Registered',
    examEligibility: latestReg ? (latestReg.status === 'APPROVED' && latestReg.paymentStatus === 'PAID' ? 'ELIGIBLE' : 'PENDING') : 'NOT_REGISTERED',
    attendanceStatus: attendance?.status || 'Not Marked',
    admitCardNumber: admit?.rollNumber || 'Not Generated',
    admitCardGenStatus: admit ? 'GENERATED' : 'NOT_GENERATED',
    admitCardReleaseStatus: admit ? (admit.published ? 'RELEASED' : 'AWAITING_RELEASE') : 'NOT_RELEASED',
    subjectBreakdown: breakdownText,
    marksObtained: result ? Number(result.marksObtained) : null,
    totalMarks: result ? Number(result.totalMarks) : null,
    percentage: result ? Number(result.percentage) : null,
    grade: result?.grade || 'Not Available',
    resultStatus: result ? result.status : 'Not Entered',
    resultPublishedStatus: result ? (result.published ? 'PUBLISHED' : 'SAVED_UNPUBLISHED') : 'NOT_AVAILABLE',
    meritRank: rankParts.length > 0 ? rankParts.join(', ') : 'Not Ranked',
    reportCardStatus: result ? (result.reportCardGenerated ? (result.published ? 'GENERATED & PUBLISHED' : 'GENERATED (DRAFT)') : 'NOT_GENERATED') : 'NOT_AVAILABLE',
    certificateId: cert?.certificateNumber || 'Not Issued',
    certificateStatus: cert ? (cert.revoked ? 'REVOKED' : 'ISSUED') : 'NOT_ISSUED',
    certificateIssueDate: cert?.issueDate ? formatIsoDate(cert.issueDate) : 'Not Available',
    certificateVerificationCode: cert?.verificationCode || 'Not Available',
  };
}

export async function collectConsolidatedReportDataset(reportDateInput?: string): Promise<ConsolidatedReportDataset> {
  const reportDate = reportDateInput && /^\d{4}-\d{2}-\d{2}$/.test(reportDateInput)
    ? reportDateInput
    : getIstDateParts().dateStr;
  const { start, end } = getIstDayRangeUtc(reportDate);
  const generatedAt = formatIsoDateTime(new Date());

  const [schoolsRaw, studentsRaw, paymentsRaw, attendanceRaw, auditLogsRaw] = await Promise.all([
    prisma.school.findMany({
      include: {
        photos: true,
        documents: true,
        verificationHistory: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.studentProfile.findMany({
      include: {
        user: { select: { email: true, mobile: true, createdAt: true, lastLoginAt: true } }, // NEVER select passwordHash/mfaSecret/otpCode!
        registrations: {
          include: {
            examination: { select: { id: true, code: true, title: true, examDate: true } },
            payments: { orderBy: { createdAt: 'desc' } },
            admitCard: true,
            result: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        admitCards: { orderBy: { generatedAt: 'desc' } },
        results: { orderBy: { createdAt: 'desc' } },
        certificates: { orderBy: { issueDate: 'desc' } },
        attendanceRecords: { orderBy: { date: 'desc' }, take: 5 },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payment.findMany({
      include: {
        registration: {
          include: {
            student: { select: { studentUid: true, fullName: true, schoolId: true } },
          },
        },
        school: { select: { id: true, schoolCode: true, schoolName: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.attendanceRecord.findMany({ orderBy: { date: 'desc' } }),
    prisma.auditLog.findMany({
      where: { createdAt: { gte: new Date(Date.now() - 30 * 24 * 3600 * 1000) } },
      orderBy: { createdAt: 'desc' },
      take: 600,
    }),
  ]);

  const schoolById = new Map<string, any>();
  for (const sc of schoolsRaw) schoolById.set(sc.id, sc);

  const studentMapBySchool = new Map<string, StudentFlatRow[]>();
  const allStudents: StudentFlatRow[] = [];

  for (const st of studentsRaw) {
    const linkedSchool = st.schoolId ? schoolById.get(st.schoolId) || null : null;
    const flat = buildStudentRow(st, linkedSchool, start, end);
    allStudents.push(flat);
    if (st.schoolId && linkedSchool) {
      const arr = studentMapBySchool.get(st.schoolId) || [];
      arr.push(flat);
      studentMapBySchool.set(st.schoolId, arr);
    }
  }

  const allPayments: PaymentFlatRow[] = paymentsRaw.map((p) => {
    const linkedSchool = p.school || (p.registration?.student?.schoolId ? schoolById.get(p.registration.student.schoolId) : null);
    return {
      id: p.id,
      orderRef: p.orderRef,
      transactionRef: p.transactionRef || 'Not Available',
      cashReceiptNumber: p.cashReceiptNumber || 'Not Applicable',
      studentUid: p.studentCode || p.registration?.student?.studentUid || 'Bulk / School',
      studentName: p.registration?.student?.fullName || p.payerName,
      schoolId: linkedSchool?.id || 'UNASSIGNED',
      schoolCode: p.schoolCode || linkedSchool?.schoolCode || 'INDIVIDUAL',
      schoolName: linkedSchool?.schoolName || 'Independent / Direct',
      payerName: p.payerName,
      payerEmail: p.payerEmail,
      amount: Number(p.amount || 0),
      currency: p.currency || 'INR',
      paymentMode: p.paymentMode || 'ONLINE',
      registrationSource: p.registrationSource || 'INDIVIDUAL',
      gateway: p.gateway || 'SANDBOX',
      method: p.method || 'Not Specified',
      status: p.status,
      refundAmount: Number(p.refundAmount || 0),
      refundReason: p.refundReason || '',
      paymentDate: formatIsoDateTime(p.verifiedAt || p.confirmedAt || p.createdAt),
      isToday: isWithinDay(p.createdAt, start, end) || isWithinDay(p.updatedAt, start, end),
    };
  });

  const allDailyActivities: ActivityRow[] = [];
  const schoolActivityHistory: ActivityRow[] = [];
  const studentActivityHistory: ActivityRow[] = [];

  for (const log of auditLogsRaw) {
    const row: ActivityRow = {
      timestamp: formatIsoDateTime(log.createdAt),
      category: log.entity || 'SYSTEM',
      schoolCode: log.entity === 'School' && log.entityId ? schoolById.get(log.entityId)?.schoolCode || log.entityId : '—',
      studentUid: log.entity === 'StudentProfile' && log.entityId ? log.entityId : '—',
      actor: log.targetEmail || log.userId || 'SYSTEM',
      action: log.action,
      details: (log.details || '').slice(0, 220),
      status: log.status || 'SUCCESS',
    };
    if (isWithinDay(log.createdAt, start, end)) {
      allDailyActivities.push(row);
    }
    if (log.entity?.toLowerCase().includes('school')) schoolActivityHistory.push(row);
    if (log.entity?.toLowerCase().includes('student') || log.entity?.toLowerCase().includes('registration') || log.entity?.toLowerCase().includes('result') || log.entity?.toLowerCase().includes('admit')) {
      studentActivityHistory.push(row);
    }
  }

  const schools: SchoolReportDataset[] = schoolsRaw.map((sc) => {
    const scStudents = studentMapBySchool.get(sc.id) || [];
    const scPayments = allPayments.filter((p) => p.schoolId === sc.id);

    const classWiseCounts: Record<string, number> = {};
    for (const s of scStudents) {
      const cls = `Class ${s.currentClass}`;
      classWiseCounts[cls] = (classWiseCounts[cls] || 0) + 1;
    }

    const totalOnlineCollected = scPayments
      .filter((p) => p.status === 'SUCCESS' && p.paymentMode === 'ONLINE')
      .reduce((acc, p) => acc + p.amount, 0);
    const totalCashCollected = scPayments
      .filter((p) => p.status === 'SUCCESS' && p.paymentMode === 'CASH')
      .reduce((acc, p) => acc + p.amount, 0);
    const totalPendingAmount = scStudents.reduce((acc, s) => acc + s.amountPending, 0);
    const totalFailedCount = scPayments.filter((p) => p.status === 'FAILED').length;
    const totalRefundedAmount = scPayments.reduce((acc, p) => acc + p.refundAmount, 0);

    const scDailyActivities: ActivityRow[] = [];
    for (const s of scStudents) {
      if (s.isNewToday) {
        scDailyActivities.push({
          timestamp: formatIsoDateTime(s.registrationCreatedAt),
          category: 'NEW_STUDENT',
          schoolCode: sc.schoolCode,
          studentUid: s.studentUid,
          actor: sc.schoolName,
          action: 'STUDENT_REGISTERED',
          details: `${s.fullName} (Class ${s.currentClass}) registered`,
          status: s.registrationStatus,
        });
      } else if (s.isUpdatedToday) {
        scDailyActivities.push({
          timestamp: formatIsoDateTime(s.registrationUpdatedAt),
          category: 'STUDENT_UPDATE',
          schoolCode: sc.schoolCode,
          studentUid: s.studentUid,
          actor: sc.schoolName,
          action: 'STUDENT_UPDATED',
          details: `${s.fullName} profile/record updated`,
          status: 'UPDATED',
        });
      }
    }
    for (const p of scPayments.filter((x) => x.isToday)) {
      scDailyActivities.push({
        timestamp: p.paymentDate,
        category: 'PAYMENT',
        schoolCode: sc.schoolCode,
        studentUid: p.studentUid,
        actor: p.payerName,
        action: `PAYMENT_${p.status}`,
        details: `${p.paymentMode} INR ${p.amount} (${p.orderRef})`,
        status: p.status,
      });
    }
    for (const vh of sc.verificationHistory || []) {
      if (isWithinDay(vh.createdAt, start, end)) {
        scDailyActivities.push({
          timestamp: formatIsoDateTime(vh.createdAt),
          category: 'VERIFICATION',
          schoolCode: sc.schoolCode,
          studentUid: '—',
          actor: vh.actorName || 'Admin',
          action: `SCHOOL_STATUS_${vh.newStatus}`,
          details: vh.remarks || `Changed from ${vh.previousStatus || 'NEW'} to ${vh.newStatus}`,
          status: vh.newStatus,
        });
      }
    }

    const recipientEmail = (sc.schoolEmail || sc.coordinatorEmail || '').trim();

    return {
      reportDate,
      generatedAt,
      isTodayFilter: { start, end },
      school: {
        id: sc.id,
        schoolCode: sc.schoolCode,
        schoolName: sc.schoolName,
        udiseCode: sc.udiseCode || 'Not Provided',
        registrationCode: sc.registrationCode || 'Not Provided',
        affiliationNumber: sc.affiliationNumber || 'Not Applicable',
        schoolCategory: sc.schoolCategory || 'Not Provided',
        managementType: sc.managementType || 'Not Provided',
        schoolBoard: sc.schoolBoard || 'Not Provided',
        yearEstablished: sc.yearEstablished ? String(sc.yearEstablished) : 'Not Provided',
        address: sc.schoolAddress || 'Not Provided',
        block: sc.block || 'Not Provided',
        city: sc.city || 'Not Provided',
        district: sc.district || 'Not Provided',
        state: sc.state || 'Not Provided',
        pinCode: sc.pinCode || 'Not Provided',
        principalName: sc.principalName || 'Not Provided',
        principalContact: sc.principalContact || 'Not Provided',
        coordinatorName: sc.coordinatorName || 'Not Provided',
        coordinatorEmail: sc.coordinatorEmail || 'Not Provided',
        coordinatorContact: sc.coordinatorContact || 'Not Provided',
        schoolEmail: sc.schoolEmail || 'Not Provided',
        recipientEmail,
        schoolContactNumber: sc.schoolContactNumber || 'Not Provided',
        schoolWebsite: sc.schoolWebsite || 'Not Provided',
        registrationDate: formatIsoDate(sc.createdAt),
        verificationStatus: sc.status,
        verifiedAt: formatIsoDate(sc.verifiedAt),
        logoStatus: sc.logoStatus || 'PENDING',
        logoUploadedAt: formatIsoDate(sc.logoUploadedAt),
        remarks: sc.remarks || 'None',
        totalStudentStrength: Number(sc.totalStudentStrength || 0),
        isNewToday: isWithinDay(sc.createdAt, start, end),
        isUpdatedToday: isWithinDay(sc.updatedAt, start, end) && !isWithinDay(sc.createdAt, start, end),
      },
      students: scStudents,
      payments: scPayments,
      documents: (sc.documents || []).map((d: any) => ({
        docType: d.docType,
        label: d.label,
        fileName: d.fileName,
        status: d.status,
        uploadedAt: formatIsoDate(d.uploadedAt),
        remarks: d.remarks || 'None',
      })),
      photos: (sc.photos || []).map((ph: any) => ({
        category: ph.category,
        label: ph.label,
        status: ph.status,
        uploadedAt: formatIsoDate(ph.uploadedAt),
        remarks: ph.remarks || 'None',
      })),
      dailyActivities: scDailyActivities,
      summary: {
        totalStudents: scStudents.length,
        newStudentsToday: scStudents.filter((s) => s.isNewToday).length,
        updatedStudentsToday: scStudents.filter((s) => s.isUpdatedToday).length,
        pendingRegistrations: scStudents.filter((s) => s.registrationStatus.includes('PENDING')).length,
        cancelledRegistrations: scStudents.filter((s) => s.registrationStatus === 'CANCELLED' || s.registrationStatus === 'REJECTED').length,
        approvedRegistrations: scStudents.filter((s) => s.registrationStatus === 'APPROVED').length,
        classWiseCounts,
        totalOnlineCollected,
        totalCashCollected,
        totalCollected: totalOnlineCollected + totalCashCollected,
        totalPendingAmount,
        totalFailedCount,
        totalRefundedAmount,
        admitCardsGenerated: scStudents.filter((s) => s.admitCardGenStatus === 'GENERATED').length,
        admitCardsReleased: scStudents.filter((s) => s.admitCardReleaseStatus === 'RELEASED').length,
        resultsSaved: scStudents.filter((s) => s.marksObtained !== null).length,
        resultsPublished: scStudents.filter((s) => s.resultPublishedStatus === 'PUBLISHED').length,
        reportCardsGenerated: scStudents.filter((s) => s.reportCardStatus.startsWith('GENERATED')).length,
        certificatesIssued: scStudents.filter((s) => s.certificateStatus === 'ISSUED').length,
        pendingDocsCount: (sc.documents || []).filter((d: any) => d.status === 'PENDING').length,
        verifiedPhotosCount: (sc.photos || []).filter((p: any) => p.status === 'VERIFIED').length,
        totalPhotosCount: (sc.photos || []).length,
      },
    };
  });

  const classWiseCounts: Record<string, number> = {};
  for (const s of allStudents) {
    const cls = `Class ${s.currentClass}`;
    classWiseCounts[cls] = (classWiseCounts[cls] || 0) + 1;
  }

  const totalOnlineCollected = allPayments
    .filter((p) => p.status === 'SUCCESS' && p.paymentMode === 'ONLINE')
    .reduce((a, p) => a + p.amount, 0);
  const totalCashCollected = allPayments
    .filter((p) => p.status === 'SUCCESS' && p.paymentMode === 'CASH')
    .reduce((a, p) => a + p.amount, 0);
  const totalPendingAmount = allStudents.reduce((a, s) => a + s.amountPending, 0);
  const totalFailedPayments = allPayments.filter((p) => p.status === 'FAILED').length;
  const totalRefundedAmount = allPayments.reduce((a, p) => a + p.refundAmount, 0);

  return {
    reportDate,
    generatedAt,
    totalSchools: schools.length,
    newSchoolsToday: schools.filter((s) => s.school.isNewToday).length,
    totalStudents: allStudents.length,
    newStudentsToday: allStudents.filter((s) => s.isNewToday).length,
    independentStudentsCount: allStudents.filter((s) => s.schoolId === 'UNASSIGNED').length,
    schools,
    allStudents,
    allPayments,
    allDailyActivities,
    schoolActivityHistory,
    studentActivityHistory,
    summary: {
      totalSchools: schools.length,
      newSchoolsToday: schools.filter((s) => s.school.isNewToday).length,
      approvedSchools: schools.filter((s) => s.school.verificationStatus === 'APPROVED').length,
      pendingSchools: schools.filter((s) => s.school.verificationStatus === 'PENDING').length,
      totalStudents: allStudents.length,
      newStudentsToday: allStudents.filter((s) => s.isNewToday).length,
      classWiseCounts,
      totalOnlineCollected,
      totalCashCollected,
      totalCollected: totalOnlineCollected + totalCashCollected,
      totalPendingAmount,
      totalFailedPayments,
      totalRefundedAmount,
      admitCardsGenerated: allStudents.filter((s) => s.admitCardGenStatus === 'GENERATED').length,
      admitCardsReleased: allStudents.filter((s) => s.admitCardReleaseStatus === 'RELEASED').length,
      attendancePresent: attendanceRaw.filter((a) => a.status === 'PRESENT').length,
      attendanceAbsent: attendanceRaw.filter((a) => a.status === 'ABSENT').length,
      resultsSaved: allStudents.filter((s) => s.marksObtained !== null).length,
      resultsPublished: allStudents.filter((s) => s.resultPublishedStatus === 'PUBLISHED').length,
      reportCardsGenerated: allStudents.filter((s) => s.reportCardStatus.startsWith('GENERATED')).length,
      certificatesIssued: allStudents.filter((s) => s.certificateStatus === 'ISSUED').length,
      pendingActionsCount:
        schools.filter((s) => s.school.verificationStatus === 'PENDING').length +
        allPayments.filter((p) => p.status === 'PENDING_CASH_CONFIRMATION').length,
    },
  };
}
