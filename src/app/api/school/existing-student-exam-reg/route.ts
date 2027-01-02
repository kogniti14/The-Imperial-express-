import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import {
  getClientIp,
  getUserAgent,
  requireCompletedProfile,
  writeAuditLog,
} from '@/lib/auth';
import { checkExaminationRegistrationOpen } from '@/lib/activity-scheduler';
import { isOnlinePaymentEnabled, ONLINE_PAYMENT_COMING_SOON_MESSAGE } from '@/lib/online-payment-config';
import { generateCashReceiptNumber } from '@/lib/payment-policy';
import { validateSchoolIdCardDataUri } from '@/lib/school-verification';
import { sendEmailNotification } from '@/lib/notifications';
import { generateOrderRef, generateRegNumber, isValidIndianMobile, safeJsonParse } from '@/lib/utils';
import { normalizeIdentityStatus } from '@/lib/identity-verification-constants';

export const dynamic = 'force-dynamic';

async function resolveAuthorisedSchool(session: { userId: string; role: string; schoolId?: string | null }, requestedSchoolId?: string | null) {
  if (session.role === 'SCHOOL_COORDINATOR') {
    const own = session.schoolId
      ? await prisma.school.findUnique({ where: { id: session.schoolId } })
      : await prisma.school.findFirst({ where: { userId: session.userId } });
    if (!own) return { school: null, error: NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 }) };
    if (own.status !== 'APPROVED') {
      return { school: null, error: NextResponse.json({ error: 'Only Super Admin approved schools may register students for examinations.' }, { status: 403 }) };
    }
    return { school: own, error: null };
  }
  if (requestedSchoolId) {
    const sc = await prisma.school.findUnique({ where: { id: requestedSchoolId } });
    if (!sc) return { school: null, error: NextResponse.json({ error: 'School not found.' }, { status: 404 }) };
    return { school: sc, error: null };
  }
  const own = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });
  if (!own) return { school: null, error: NextResponse.json({ error: 'School account not specified.' }, { status: 400 }) };
  return { school: own, error: null };
}

function getMissingMandatoryFields(s: {
  fullName: string;
  dateOfBirth: Date | null;
  parentName: string;
  parentMobile: string;
  currentClass: string;
  city: string;
  state: string;
  pinCode: string;
}) {
  const missing: string[] = [];
  if (!s.fullName?.trim()) missing.push('Full Name');
  if (!s.dateOfBirth) missing.push('Date of Birth');
  if (!s.parentName?.trim()) missing.push('Parent / Guardian Name');
  if (!s.parentMobile || !isValidIndianMobile(s.parentMobile)) missing.push('Parent Mobile');
  if (!s.currentClass?.trim()) missing.push('Class');
  if (!s.city?.trim()) missing.push('City');
  if (!s.state?.trim()) missing.push('State');
  if (!s.pinCode || !/^\d{6}$/.test(s.pinCode.trim())) missing.push('PIN Code');
  return missing;
}

/**
 * GET /api/school/existing-student-exam-reg
 * Lists existing students belonging strictly to the authenticated school, along with
 * live open examinations and per-student eligibility against the selected examination.
 */
export async function GET(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const sp = new URL(req.url).searchParams;
  const { school, error } = await resolveAuthorisedSchool(session, sp.get('schoolId'));
  if (error || !school) return error!;

  const selectedExamId = (sp.get('examinationId') || '').trim();
  const classFilter = (sp.get('classLevel') || '').trim();
  const q = (sp.get('q') || '').trim().toLowerCase();

  const [students, publishedExams, onlinePaymentEnabled] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { schoolId: school.id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            mobile: true,
            isActive: true,
            dashboardAccessStatus: true,
            profileStatus: true,
          },
        },
        registrations: {
          include: {
            examination: {
              select: { id: true, code: true, shortTitle: true, title: true, examDate: true },
            },
            payments: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: {
                id: true,
                orderRef: true,
                amount: true,
                paymentMode: true,
                status: true,
                cashReceiptNumber: true,
                collectedByName: true,
                collectionDate: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
    }),
    prisma.examination.findMany({
      where: { status: 'PUBLISHED' },
      select: {
        id: true,
        code: true,
        title: true,
        shortTitle: true,
        fee: true,
        academicSession: true,
        examDate: true,
        examTimeSlot: true,
        eligibleClasses: true,
        registrationOpenAt: true,
        registrationCloseAt: true,
      },
      orderBy: { examDate: 'asc' },
    }),
    isOnlinePaymentEnabled(),
  ]);

  const openExams = [];
  for (const ex of publishedExams) {
    const win = await checkExaminationRegistrationOpen(ex.id);
    if (win.isOpen) {
      openExams.push({
        id: ex.id,
        code: ex.code,
        title: ex.title,
        shortTitle: ex.shortTitle,
        fee: ex.fee,
        academicSession: ex.academicSession,
        examDate: ex.examDate,
        examTimeSlot: ex.examTimeSlot,
        eligibleClassesList: safeJsonParse<string[]>(ex.eligibleClasses, []).map(String),
        registrationState: win.state,
      });
    }
  }

  const activeExam = selectedExamId ? openExams.find((e) => e.id === selectedExamId) || null : null;

  const rows = students.map((s) => {
    const missingFields = getMissingMandatoryFields(s);
    const idvStatus = normalizeIdentityStatus(s.identityVerificationStatus);
    const accountStatus =
      s.user?.isActive === false ? 'INACTIVE' : s.user?.dashboardAccessStatus || 'ACTIVE';

    let eligibilityStatus:
      | 'ELIGIBLE'
      | 'ALREADY_REGISTERED'
      | 'DRAFT_RESUMABLE'
      | 'INELIGIBLE_CLASS'
      | 'MISSING_REQUIRED_INFO'
      | 'NO_EXAM_SELECTED' = 'NO_EXAM_SELECTED';
    let eligibilityNote = 'Select an examination to verify eligibility.';
    let existingExamReg: any = null;

    if (activeExam) {
      const existing = s.registrations.find(
        (r) =>
          r.examinationId === activeExam.id &&
          r.academicSession === activeExam.academicSession &&
          r.status !== 'CANCELLED' &&
          r.status !== 'REJECTED'
      );

      if (existing) {
        existingExamReg = {
          id: existing.id,
          regNumber: existing.regNumber,
          status: existing.status,
          paymentStatus: existing.paymentStatus,
          registrationSource: existing.registrationSource,
          finalFee: existing.finalFee,
          hasSchoolIdCard: Boolean(existing.schoolIdCardFileName),
          schoolIdCardFileName: existing.schoolIdCardFileName,
          payment: existing.payments[0] || null,
        };
        if (existing.paymentStatus === 'PAID' || existing.status === 'APPROVED') {
          eligibilityStatus = 'ALREADY_REGISTERED';
          eligibilityNote = `Already registered (${existing.regNumber}).`;
        } else {
          eligibilityStatus = 'DRAFT_RESUMABLE';
          eligibilityNote = `Incomplete registration (${existing.regNumber}) — can resume.`;
        }
      } else if (
        activeExam.eligibleClassesList.length > 0 &&
        !activeExam.eligibleClassesList.includes(String(s.currentClass))
      ) {
        eligibilityStatus = 'INELIGIBLE_CLASS';
        eligibilityNote = `Class ${s.currentClass} is not eligible (allowed: ${activeExam.eligibleClassesList.join(', ')}).`;
      } else if (missingFields.length > 0) {
        eligibilityStatus = 'MISSING_REQUIRED_INFO';
        eligibilityNote = `Missing: ${missingFields.join(', ')}.`;
      } else {
        eligibilityStatus = 'ELIGIBLE';
        eligibilityNote = `Eligible • Fee: ₹${activeExam.fee}`;
      }
    }

    return {
      id: s.id,
      studentUid: s.studentUid,
      fullName: s.fullName,
      email: s.user?.email || '',
      parentName: s.parentName,
      parentMobile: s.parentMobile || s.user?.mobile || '',
      dateOfBirth: s.dateOfBirth,
      gender: s.gender,
      currentClass: s.currentClass,
      section: s.section || 'A',
      academicSession: s.academicSession,
      board: s.board,
      schoolId: s.schoolId,
      schoolName: school.schoolName,
      schoolCode: school.schoolCode,
      schoolAddress: s.schoolAddress || '',
      city: s.city,
      district: s.district || '',
      state: s.state,
      pinCode: s.pinCode,
      hasPhoto: Boolean(s.photoUrl),
      photoStatus: s.photoStatus,
      photoUpdatedAt: s.photoUpdatedAt,
      accountStatus,
      identityVerificationStatus: idvStatus,
      identityRequestCode: s.identityRequestCode,
      missingFields,
      previousRegistrations: s.registrations.map((r) => ({
        id: r.id,
        regNumber: r.regNumber,
        examId: r.examinationId,
        examTitle: r.examination.shortTitle || r.examination.title,
        academicSession: r.academicSession,
        status: r.status,
        paymentStatus: r.paymentStatus,
        registrationSource: r.registrationSource,
        finalFee: r.finalFee,
      })),
      existingExamReg,
      eligibilityStatus,
      eligibilityNote,
    };
  });

  const filtered = rows.filter((r) => {
    if (classFilter && String(r.currentClass) !== classFilter) return false;
    if (q) {
      const hay = [r.fullName, r.studentUid, r.email, r.parentMobile, r.parentName]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const summary = {
    total: rows.length,
    eligible: rows.filter((r) => r.eligibilityStatus === 'ELIGIBLE').length,
    draftResumable: rows.filter((r) => r.eligibilityStatus === 'DRAFT_RESUMABLE').length,
    alreadyRegistered: rows.filter((r) => r.eligibilityStatus === 'ALREADY_REGISTERED').length,
    ineligible: rows.filter((r) => r.eligibilityStatus === 'INELIGIBLE_CLASS').length,
    missingInfo: rows.filter((r) => r.eligibilityStatus === 'MISSING_REQUIRED_INFO').length,
    pendingVerification: rows.filter((r) => r.identityVerificationStatus === 'PENDING_VERIFICATION').length,
  };

  return NextResponse.json({
    school: {
      id: school.id,
      schoolCode: school.schoolCode,
      schoolName: school.schoolName,
    },
    onlinePaymentEnabled,
    openExams,
    selectedExam: activeExam,
    summary,
    students: filtered,
  });
}

const singleSchema = z.object({
  action: z.literal('single'),
  studentId: z.string().min(1),
  examinationId: z.string().min(1),
  paymentMode: z.enum(['ONLINE', 'CASH']),
  section: z.string().max(10).optional(),
  dateOfBirth: z.string().optional(),
  gender: z.string().optional(),
  parentName: z.string().optional(),
  parentMobile: z.string().optional(),
  city: z.string().optional(),
  district: z.string().optional(),
  state: z.string().optional(),
  pinCode: z.string().optional(),
  schoolAddress: z.string().optional(),
  schoolIdCardDataUri: z.string().optional(),
  schoolIdCardFileName: z.string().optional(),
  collectedByName: z.string().optional(),
  collectionDate: z.string().optional(),
  cashNotes: z.string().max(500).optional(),
});

const bulkSchema = z.object({
  action: z.enum(['bulk_preview', 'bulk_commit']),
  examinationId: z.string().min(1),
  studentIds: z.array(z.string().min(1)).min(1).max(500),
  paymentMode: z.enum(['ONLINE', 'CASH']).optional().default('CASH'),
  collectedByName: z.string().optional(),
  collectionDate: z.string().optional(),
  cashNotes: z.string().max(500).optional(),
});

/**
 * POST /api/school/existing-student-exam-reg
 * Individual or Bulk examination registration for existing students using their existing Student ID.
 * NEVER creates a duplicate User or StudentProfile, NEVER changes studentUid or schoolId,
 * and NEVER auto-verifies pending school verification status!
 */
export async function POST(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const { school, error } = await resolveAuthorisedSchool(session, body?.schoolId ? String(body.schoolId) : null);
  if (error || !school) return error!;

  const regSource =
    session.role === 'SUPER_ADMIN' || session.role === 'ADMIN'
      ? 'SUPER_ADMIN_PORTAL'
      : 'SCHOOL_PORTAL';
  const actorName = session.name || school.schoolName;

  // --- SINGLE EXISTING STUDENT REGISTRATION ---
  if (body?.action === 'single') {
    const parsed = singleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid registration details.' },
        { status: 400 }
      );
    }
    const d = parsed.data;

    // Master Online Payment guard (Coming Soon!)
    if (d.paymentMode === 'ONLINE' && !(await isOnlinePaymentEnabled())) {
      return NextResponse.json(
        {
          error: ONLINE_PAYMENT_COMING_SOON_MESSAGE,
          title: 'Online Payment – Coming Soon',
          code: 'ONLINE_PAYMENT_COMING_SOON',
        },
        { status: 503 }
      );
    }

    const student = await prisma.studentProfile.findUnique({
      where: { id: d.studentId },
      include: { user: { select: { id: true, email: true, isActive: true } } },
    });
    if (!student) {
      return NextResponse.json({ error: 'Existing student record not found.' }, { status: 404 });
    }

    // STRICT CROSS-SCHOOL ISOLATION
    if (session.role === 'SCHOOL_COORDINATOR' && student.schoolId !== school.id) {
      return NextResponse.json(
        { error: 'Access denied: you can only register students mapped to your own school.' },
        { status: 403 }
      );
    }

    const exam = await prisma.examination.findUnique({ where: { id: d.examinationId } });
    if (!exam || exam.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Selected examination is not published or available.' }, { status: 404 });
    }

    const regWin = await checkExaminationRegistrationOpen(exam.id);
    if (!regWin.isOpen) {
      return NextResponse.json(
        { error: regWin.message, code: `REGISTRATION_${regWin.state}` },
        { status: 403 }
      );
    }

    const eligibleClasses = safeJsonParse<string[]>(exam.eligibleClasses, []).map(String);
    if (eligibleClasses.length > 0 && !eligibleClasses.includes(String(student.currentClass))) {
      return NextResponse.json(
        { error: `Class ${student.currentClass} is not eligible for ${exam.title}. Eligible classes: ${eligibleClasses.join(', ')}.` },
        { status: 400 }
      );
    }

    // Fill ONLY missing fields on existing StudentProfile (NEVER overwrite existing verified fields!)
    const fillMissing: Record<string, any> = {};
    if (!student.dateOfBirth && d.dateOfBirth) {
      const pd = new Date(d.dateOfBirth);
      if (!Number.isNaN(pd.getTime())) fillMissing.dateOfBirth = pd;
    }
    if (!student.gender && d.gender?.trim()) fillMissing.gender = d.gender.trim();
    if (!student.parentName?.trim() && d.parentName?.trim()) fillMissing.parentName = d.parentName.trim();
    if ((!student.parentMobile || !isValidIndianMobile(student.parentMobile)) && d.parentMobile && isValidIndianMobile(d.parentMobile)) {
      fillMissing.parentMobile = d.parentMobile.replace(/\D/g, '').slice(-10);
    }
    if (!student.city?.trim() && d.city?.trim()) fillMissing.city = d.city.trim();
    if (!student.district?.trim() && d.district?.trim()) fillMissing.district = d.district.trim();
    if (!student.state?.trim() && d.state?.trim()) fillMissing.state = d.state.trim();
    if ((!student.pinCode || !/^\d{6}$/.test(student.pinCode)) && d.pinCode && /^\d{6}$/.test(d.pinCode.trim())) {
      fillMissing.pinCode = d.pinCode.trim();
    }
    if (!student.schoolAddress?.trim() && d.schoolAddress?.trim()) {
      fillMissing.schoolAddress = d.schoolAddress.trim();
    }

    const updatedStudent =
      Object.keys(fillMissing).length > 0
        ? await prisma.studentProfile.update({ where: { id: student.id }, data: fillMissing })
        : student;

    const stillMissing = getMissingMandatoryFields(updatedStudent);
    if (stillMissing.length > 0) {
      return NextResponse.json(
        { error: `Missing mandatory student details: ${stillMissing.join(', ')}. Please fill them to proceed.` },
        { status: 400 }
      );
    }

    // Check duplicate by (studentId, examinationId, academicSession)
    const existing = await prisma.registration.findFirst({
      where: {
        studentId: student.id,
        examinationId: exam.id,
        academicSession: exam.academicSession,
        status: { notIn: ['CANCELLED', 'REJECTED'] },
      },
      include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    if (existing && (existing.paymentStatus === 'PAID' || existing.status === 'APPROVED')) {
      return NextResponse.json(
        { error: 'This student is already registered for this examination.', regNumber: existing.regNumber },
        { status: 409 }
      );
    }

    // Optional School ID Card upload validation
    let idCardPatch: Record<string, any> = {};
    if (d.schoolIdCardDataUri?.trim()) {
      const check = validateSchoolIdCardDataUri(d.schoolIdCardDataUri);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      idCardPatch = {
        schoolIdCardData: check.dataUri,
        schoolIdCardFileName: (d.schoolIdCardFileName || 'school-id-card').slice(0, 120),
        schoolIdCardMimeType: check.mimeType,
        schoolIdCardSizeBytes: check.sizeBytes,
        schoolIdCardUploadedAt: new Date(),
      };
    }

    // Backend-authoritative fee
    const fee = exam.fee;
    const now = new Date();
    const isResumed = Boolean(existing);

    const registration = existing
      ? await prisma.registration.update({
          where: { id: existing.id },
          data: {
            classLevel: updatedStudent.currentClass,
            section: d.section?.trim() || updatedStudent.section || existing.section || 'A',
            baseFee: fee,
            finalFee: Math.max(0, fee - (existing.discountAmount || 0)),
            mode: existing.mode || 'SCHOOL_SINGLE',
            registrationSource: regSource,
            initiatedByUserId: session.userId,
            initiatedByName: actorName,
            initiatedByRole: session.role,
            isResumedDraft: true,
            status: 'PENDING_PAYMENT',
            submittedAt: now,
            ...idCardPatch,
          },
        })
      : await prisma.registration.create({
          data: {
            regNumber: generateRegNumber(exam.code, updatedStudent.currentClass),
            studentId: updatedStudent.id,
            examinationId: exam.id,
            schoolId: student.schoolId || school.id,
            classLevel: updatedStudent.currentClass,
            section: d.section?.trim() || updatedStudent.section || 'A',
            academicSession: exam.academicSession,
            mode: 'SCHOOL_SINGLE',
            registrationSource: regSource,
            initiatedByUserId: session.userId,
            initiatedByName: actorName,
            initiatedByRole: session.role,
            baseFee: fee,
            discountAmount: 0,
            finalFee: fee,
            status: 'PENDING_PAYMENT',
            paymentStatus: 'UNPAID',
            applicationStatus: 'SUBMITTED',
            // Preserve existing independent student identity verification status!
            schoolVerificationStatus:
              updatedStudent.identityVerificationStatus === 'VERIFIED' ? 'APPROVED' : 'PENDING_SCHOOL_VERIFICATION',
            submittedAt: now,
            ...idCardPatch,
          },
        });

    // Payment record (NEVER falsely marked SUCCESS!)
    let payment = existing?.payments[0] || null;
    if (!payment || payment.status === 'FAILED') {
      const hasCashDetails =
        d.paymentMode === 'CASH' && Boolean(d.collectedByName?.trim() && d.collectionDate?.trim());
      let receiptNumber: string | null = null;
      if (hasCashDetails) {
        receiptNumber = generateCashReceiptNumber(school.schoolCode);
        for (let i = 0; i < 5; i++) {
          const dup = await prisma.payment.findUnique({ where: { cashReceiptNumber: receiptNumber } });
          if (!dup) break;
          receiptNumber = generateCashReceiptNumber(school.schoolCode);
        }
      }
      const collectionDt = hasCashDetails ? new Date(d.collectionDate!) : null;
      payment = await prisma.payment.create({
        data: {
          orderRef: generateOrderRef(),
          registrationId: registration.id,
          schoolId: school.id,
          studentCode: updatedStudent.studentUid,
          schoolCode: school.schoolCode,
          payerName: school.schoolName,
          payerEmail: school.schoolEmail,
          amount: registration.finalFee,
          currency: 'INR',
          gateway: d.paymentMode === 'CASH' ? 'SCHOOL_CASH' : 'SANDBOX',
          method: d.paymentMode === 'CASH' ? 'CASH' : null,
          paymentMode: d.paymentMode,
          registrationSource: 'SCHOOL_BULK',
          status: hasCashDetails ? 'PENDING_CASH_CONFIRMATION' : 'CREATED',
          cashReceiptNumber: receiptNumber,
          transactionRef: receiptNumber,
          collectedByName: hasCashDetails ? d.collectedByName!.trim() : null,
          collectedByRole: hasCashDetails ? session.role : null,
          collectedByUserId: hasCashDetails ? session.userId : null,
          collectionDate: collectionDt && !Number.isNaN(collectionDt.getTime()) ? collectionDt : null,
          notes:
            d.cashNotes?.trim() ||
            `School-initiated registration by ${actorName} for existing student ${updatedStudent.studentUid}`,
        },
      });
    }

    // Immutable audit trail event on RegistrationVerificationEvent
    await prisma.registrationVerificationEvent.create({
      data: {
        registrationId: registration.id,
        schoolId: school.id,
        actorUserId: session.userId,
        actorName,
        actorRole: session.role,
        action: isResumed ? 'SCHOOL_RESUMED_DRAFT' : 'SCHOOL_SUBMITTED',
        previousStatus: existing?.status || null,
        newStatus: registration.status,
        remarks: `Submitted on behalf of existing student ${updatedStudent.studentUid} via ${regSource}. Payment Status: ${registration.paymentStatus}. Identity Verification Status preserved: ${updatedStudent.identityVerificationStatus}.`,
      },
    });

    await writeAuditLog({
      userId: session.userId,
      targetUserId: updatedStudent.userId,
      targetEmail: student.user?.email || undefined,
      action: isResumed ? 'SCHOOL_RESUMED_EXISTING_STUDENT_EXAM_REG' : 'SCHOOL_REGISTERED_EXISTING_STUDENT_EXAM',
      entity: 'Registration',
      entityId: registration.id,
      details: {
        regNumber: registration.regNumber,
        studentUid: updatedStudent.studentUid,
        schoolCode: school.schoolCode,
        examCode: exam.code,
        registrationSource: regSource,
        fee: registration.finalFee,
        paymentStatus: registration.paymentStatus,
        identityVerificationStatus: updatedStudent.identityVerificationStatus,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    // Notify student
    if (student.user?.email) {
      await sendEmailNotification({
        to: student.user.email,
        templateCode: 'STUDENT_EXAM_REGISTERED_BY_SCHOOL',
        eventType: 'SCHOOL_INITIATED_EXAM_REGISTRATION',
        userType: 'STUDENT',
        relatedEntity: 'Registration',
        relatedId: registration.regNumber,
        dedupeKey: `school-exam-reg:${registration.id}:${isResumed ? 'resumed' : 'new'}`,
        subject: `Examination Registration Submitted by Your School – ${exam.shortTitle} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${updatedStudent.fullName},`,
          '',
          `Your registered school (${school.schoolName}) has submitted an examination registration on your behalf.`,
          '',
          `Student ID: ${updatedStudent.studentUid}`,
          `Examination: ${exam.title} (${exam.code})`,
          `Examination Registration ID: ${registration.regNumber}`,
          `Applicable Fee: ₹${registration.finalFee}`,
          `Payment Status: ${registration.paymentStatus}`,
          `School Identity Verification Status: ${updatedStudent.identityVerificationStatus}`,
          '',
          `You can view this registration and track payment/verification status directly inside your Student Dashboard.`,
          `Portal: https://theimperialexpress.com/student`,
        ].join('\n'),
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      resumed: isResumed,
      registration: {
        id: registration.id,
        regNumber: registration.regNumber,
        studentUid: updatedStudent.studentUid,
        examinationTitle: exam.title,
        finalFee: registration.finalFee,
        status: registration.status,
        paymentStatus: registration.paymentStatus,
        registrationSource: registration.registrationSource,
        identityVerificationStatus: updatedStudent.identityVerificationStatus,
      },
      payment: payment
        ? {
            id: payment.id,
            orderRef: payment.orderRef,
            status: payment.status,
            paymentMode: payment.paymentMode,
            cashReceiptNumber: payment.cashReceiptNumber,
          }
        : null,
    });
  }

  // --- BULK EXISTING STUDENT REGISTRATION (PREVIEW & COMMIT) ---
  if (body?.action === 'bulk_preview' || body?.action === 'bulk_commit') {
    const parsed = bulkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid bulk request.' },
        { status: 400 }
      );
    }
    const d = parsed.data;

    if (d.action === 'bulk_commit' && d.paymentMode === 'ONLINE' && !(await isOnlinePaymentEnabled())) {
      return NextResponse.json(
        {
          error: ONLINE_PAYMENT_COMING_SOON_MESSAGE,
          title: 'Online Payment – Coming Soon',
          code: 'ONLINE_PAYMENT_COMING_SOON',
        },
        { status: 503 }
      );
    }

    const exam = await prisma.examination.findUnique({ where: { id: d.examinationId } });
    if (!exam || exam.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Selected examination is not published or available.' }, { status: 404 });
    }
    const regWin = await checkExaminationRegistrationOpen(exam.id);
    if (!regWin.isOpen) {
      return NextResponse.json(
        { error: regWin.message, code: `REGISTRATION_${regWin.state}` },
        { status: 403 }
      );
    }
    const eligibleClasses = safeJsonParse<string[]>(exam.eligibleClasses, []).map(String);
    const fee = exam.fee;

    const uniqueIds = Array.from(new Set(d.studentIds));
    const students = await prisma.studentProfile.findMany({
      where: { id: { in: uniqueIds } },
      include: {
        user: { select: { id: true, email: true } },
        registrations: {
          where: {
            examinationId: exam.id,
            academicSession: exam.academicSession,
            status: { notIn: ['CANCELLED', 'REJECTED'] },
          },
          include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } },
        },
      },
    });
    const byId = new Map(students.map((s) => [s.id, s]));

    const eligible: any[] = [];
    const resumable: any[] = [];
    const alreadyRegistered: any[] = [];
    const ineligible: any[] = [];
    const missingInfo: any[] = [];
    const forbiddenOrMissing: any[] = [];

    for (const sid of uniqueIds) {
      const s = byId.get(sid);
      if (!s) {
        forbiddenOrMissing.push({ studentId: sid, reason: 'Student record not found.' });
        continue;
      }
      if (session.role === 'SCHOOL_COORDINATOR' && s.schoolId !== school.id) {
        forbiddenOrMissing.push({ studentId: sid, studentUid: s.studentUid, fullName: s.fullName, reason: 'Access denied: student belongs to another school.' });
        continue;
      }
      const existing = s.registrations[0];
      if (existing) {
        if (existing.paymentStatus === 'PAID' || existing.status === 'APPROVED') {
          alreadyRegistered.push({
            studentId: s.id,
            studentUid: s.studentUid,
            fullName: s.fullName,
            regNumber: existing.regNumber,
            reason: 'Already registered for this examination.',
          });
        } else {
          resumable.push({
            studentId: s.id,
            studentUid: s.studentUid,
            fullName: s.fullName,
            currentClass: s.currentClass,
            regId: existing.id,
            regNumber: existing.regNumber,
            fee,
            identityVerificationStatus: normalizeIdentityStatus(s.identityVerificationStatus),
          });
        }
        continue;
      }
      if (eligibleClasses.length > 0 && !eligibleClasses.includes(String(s.currentClass))) {
        ineligible.push({
          studentId: s.id,
          studentUid: s.studentUid,
          fullName: s.fullName,
          currentClass: s.currentClass,
          reason: `Class ${s.currentClass} not eligible for ${exam.shortTitle}.`,
        });
        continue;
      }
      const missing = getMissingMandatoryFields(s);
      if (missing.length > 0) {
        missingInfo.push({
          studentId: s.id,
          studentUid: s.studentUid,
          fullName: s.fullName,
          currentClass: s.currentClass,
          missingFields: missing,
          reason: `Missing mandatory fields: ${missing.join(', ')}.`,
        });
        continue;
      }
      eligible.push({
        studentId: s.id,
        studentUid: s.studentUid,
        fullName: s.fullName,
        currentClass: s.currentClass,
        section: s.section || 'A',
        email: s.user?.email || '',
        fee,
        identityVerificationStatus: normalizeIdentityStatus(s.identityVerificationStatus),
      });
    }

    const totalFee = (eligible.length + resumable.length) * fee;

    if (d.action === 'bulk_preview') {
      return NextResponse.json({
        success: true,
        exam: { id: exam.id, code: exam.code, title: exam.title, shortTitle: exam.shortTitle, fee, academicSession: exam.academicSession },
        summary: {
          requested: uniqueIds.length,
          eligible: eligible.length,
          resumable: resumable.length,
          alreadyRegistered: alreadyRegistered.length,
          ineligible: ineligible.length,
          missingInfo: missingInfo.length,
          failed: forbiddenOrMissing.length,
          totalFee,
        },
        eligible,
        resumable,
        alreadyRegistered,
        ineligible,
        missingInfo,
        failed: forbiddenOrMissing,
      });
    }

    // --- BULK COMMIT ---
    const batchRef = `EXB-${school.schoolCode.slice(-6)}-${Date.now().toString(36).toUpperCase()}`;
    const created: any[] = [];
    const resumed: any[] = [];
    const failedCommit: any[] = [...forbiddenOrMissing];
    const hasCashDetails =
      d.paymentMode === 'CASH' && Boolean(d.collectedByName?.trim() && d.collectionDate?.trim());
    const collectionDt = hasCashDetails ? new Date(d.collectionDate!) : null;
    const now = new Date();

    for (const item of [...eligible.map((e) => ({ ...e, isResume: false })), ...resumable.map((r) => ({ ...r, isResume: true }))]) {
      try {
        const s = byId.get(item.studentId)!;
        const reg = item.isResume
          ? await prisma.registration.update({
              where: { id: item.regId },
              data: {
                batchRef,
                registrationSource: regSource,
                initiatedByUserId: session.userId,
                initiatedByName: actorName,
                initiatedByRole: session.role,
                isResumedDraft: true,
                submittedAt: now,
              },
            })
          : await prisma.registration.create({
              data: {
                regNumber: generateRegNumber(exam.code, s.currentClass),
                studentId: s.id,
                examinationId: exam.id,
                schoolId: school.id,
                classLevel: s.currentClass,
                section: s.section || 'A',
                academicSession: exam.academicSession,
                mode: 'SCHOOL_BULK',
                batchRef,
                registrationSource: regSource,
                initiatedByUserId: session.userId,
                initiatedByName: actorName,
                initiatedByRole: session.role,
                baseFee: fee,
                discountAmount: 0,
                finalFee: fee,
                status: 'PENDING_PAYMENT',
                paymentStatus: 'UNPAID',
                applicationStatus: 'SUBMITTED',
                schoolVerificationStatus:
                  s.identityVerificationStatus === 'VERIFIED' ? 'APPROVED' : 'PENDING_SCHOOL_VERIFICATION',
                submittedAt: now,
              },
            });

        const existingPay = s.registrations[0]?.payments?.[0];
        if (!existingPay || existingPay.status === 'FAILED') {
          let receiptNumber: string | null = null;
          if (hasCashDetails) {
            receiptNumber = generateCashReceiptNumber(school.schoolCode);
          }
          await prisma.payment.create({
            data: {
              orderRef: generateOrderRef(),
              registrationId: reg.id,
              schoolId: school.id,
              batchRef,
              studentCode: s.studentUid,
              schoolCode: school.schoolCode,
              payerName: school.schoolName,
              payerEmail: school.schoolEmail,
              amount: reg.finalFee,
              currency: 'INR',
              gateway: 'SCHOOL_CASH',
              method: 'CASH',
              paymentMode: 'CASH',
              registrationSource: 'SCHOOL_BULK',
              status: hasCashDetails ? 'PENDING_CASH_CONFIRMATION' : 'CREATED',
              cashReceiptNumber: receiptNumber,
              transactionRef: receiptNumber,
              collectedByName: hasCashDetails ? d.collectedByName!.trim() : null,
              collectedByRole: hasCashDetails ? session.role : null,
              collectedByUserId: hasCashDetails ? session.userId : null,
              collectionDate: collectionDt && !Number.isNaN(collectionDt.getTime()) ? collectionDt : null,
              notes: d.cashNotes?.trim() || `Bulk existing-student registration (${batchRef}) by ${actorName}`,
            },
          });
        }

        await prisma.registrationVerificationEvent.create({
          data: {
            registrationId: reg.id,
            schoolId: school.id,
            actorUserId: session.userId,
            actorName,
            actorRole: session.role,
            action: item.isResume ? 'SCHOOL_RESUMED_DRAFT' : 'SCHOOL_SUBMITTED',
            newStatus: reg.status,
            remarks: `Bulk registration (${batchRef}) for existing student ${s.studentUid}. Verification preserved: ${s.identityVerificationStatus}.`,
          },
        });

        if (item.isResume) {
          resumed.push({ studentUid: s.studentUid, fullName: s.fullName, regNumber: reg.regNumber, fee: reg.finalFee });
        } else {
          created.push({ studentUid: s.studentUid, fullName: s.fullName, regNumber: reg.regNumber, fee: reg.finalFee });
        }
      } catch (err: any) {
        failedCommit.push({
          studentId: item.studentId,
          studentUid: item.studentUid,
          fullName: item.fullName,
          reason: err?.message || 'Unexpected database error.',
        });
      }
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_BULK_EXISTING_STUDENT_EXAM_REG',
      entity: 'Registration',
      entityId: batchRef,
      details: {
        batchRef,
        schoolCode: school.schoolCode,
        examCode: exam.code,
        createdCount: created.length,
        resumedCount: resumed.length,
        alreadyRegisteredCount: alreadyRegistered.length,
        ineligibleCount: ineligible.length,
        missingInfoCount: missingInfo.length,
        failedCount: failedCommit.length,
      },
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({
      success: true,
      batchRef,
      exam: { id: exam.id, code: exam.code, title: exam.title, shortTitle: exam.shortTitle, fee },
      summary: {
        created: created.length,
        resumed: resumed.length,
        alreadyRegistered: alreadyRegistered.length,
        ineligible: ineligible.length,
        missingInfo: missingInfo.length,
        failed: failedCommit.length,
      },
      created,
      resumed,
      alreadyRegistered,
      ineligible,
      missingInfo,
      failed: failedCommit,
    });
  }

  return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
}
