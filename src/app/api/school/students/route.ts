import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { isOnlinePaymentEnabled, ONLINE_PAYMENT_COMING_SOON_MESSAGE } from '@/lib/online-payment-config';
import prisma from '@/lib/prisma';
import {
  getClientIp,
  getUserAgent,
  hashPassword,
  requireCompletedProfile,
  writeAuditLog,
} from '@/lib/auth';
import {
  buildPlaceholderStudentEmail,
  createStudentProfileWithAutoId,
  findDuplicateStudent,
  generateUniqueStudentUid,
  isValidIndianMobile10,
  normalizeClassLevel,
  normalizeGender,
  normalizeIndianMobile,
  parseStrictDob,
} from '@/lib/student-id';
import { validatePhotoDataUri } from '@/lib/student-photo';
import { checkExaminationRegistrationOpen } from '@/lib/activity-scheduler';
import { generateOrderRef, generateRegNumber, safeJsonParse } from '@/lib/utils';
import { CURRENT_POLICY_VERSION, GUARDIAN_CONSENT_ERROR, POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';

export const dynamic = 'force-dynamic';

async function resolveAuthorisedSchool(session: { userId: string; role: string; schoolId?: string | null }, requestedSchoolId?: string | null) {
  if (session.role === 'SCHOOL_COORDINATOR') {
    const own = session.schoolId
      ? await prisma.school.findUnique({ where: { id: session.schoolId } })
      : await prisma.school.findFirst({ where: { userId: session.userId } });
    if (!own) return { school: null, error: NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 }) };
    if (own.status !== 'APPROVED') {
      return { school: null, error: NextResponse.json({ error: 'Only Super Admin approved schools may manage students.' }, { status: 403 }) };
    }
    return { school: own, error: null };
  }
  // SUPER_ADMIN / ADMIN may inspect a specific school when provided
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

/**
 * GET /api/school/students
 * Strictly returns ONLY students belonging to the authenticated school.
 */
export async function GET(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const sp = new URL(req.url).searchParams;
  const { school, error } = await resolveAuthorisedSchool(session, sp.get('schoolId'));
  if (error || !school) return error!;

  const activeSession = await prisma.academicSession.findFirst({
    where: { isActive: true },
    orderBy: { startDate: 'desc' },
  });

  const [students, exams] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { schoolId: school.id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            mobile: true,
            isActive: true,
            profileStatus: true,
            dashboardAccessStatus: true,
          },
        },
        registrations: {
          include: {
            examination: {
              select: { id: true, code: true, shortTitle: true, title: true, examDate: true, admitCardsPublished: true },
            },
            payments: {
              select: { id: true, orderRef: true, amount: true, paymentMode: true, status: true, cashReceiptNumber: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            admitCard: { select: { id: true, published: true } },
            result: { select: { id: true, published: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        certificates: {
          where: { revoked: false },
          select: { id: true, certificateNumber: true, category: true },
          orderBy: { issueDate: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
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
        eligibleClasses: true,
        registrationOpenAt: true,
        registrationCloseAt: true,
      },
      orderBy: { examDate: 'asc' },
    }),
  ]);

  // Return ONLY genuinely live, published, open examinations from central Examination Management
  const openExams = [];
  for (const ex of exams) {
    const win = await checkExaminationRegistrationOpen(ex.id);
    if (win.isOpen) {
      openExams.push({
        ...ex,
        eligibleClassesList: safeJsonParse<string[]>(ex.eligibleClasses, []).map(String),
        registrationState: win.state,
        effectiveFee: ex.fee,
      });
    }
  }

  // Never dump base64 photoUrl inline; expose lightweight metadata flags instead
  const rows = students.map(({ photoUrl, ...s }) => {
    const latestReg = s.registrations[0] || null;
    const hasRejected = s.registrations.some((r) => r.status === 'REJECTED' || r.status === 'CANCELLED');
    const hasPending = s.registrations.some((r) => r.status === 'PENDING_PAYMENT' || r.paymentStatus === 'UNPAID');
    const regModes = Array.from(new Set(s.registrations.map((r) => r.mode).filter(Boolean)));
    return {
      ...s,
      hasPhoto: Boolean(photoUrl),
      email: s.user.email,
      isPlaceholderEmail: s.user.email.endsWith('@student.theimperialexpress.com'),
      isActive: s.user.isActive,
      profileStatus: s.user.profileStatus,
      dashboardAccessStatus: s.user.dashboardAccessStatus,
      latestRegistration: latestReg
        ? {
            id: latestReg.id,
            regNumber: latestReg.regNumber,
            mode: latestReg.mode,
            batchRef: latestReg.batchRef,
            status: latestReg.status,
            paymentStatus: latestReg.paymentStatus,
            examinationTitle: latestReg.examination.shortTitle || latestReg.examination.title,
            admitCardId: latestReg.admitCard?.published ? latestReg.admitCard.id : null,
            resultId: latestReg.result?.published ? latestReg.result.id : null,
            paymentOrderRef: latestReg.payments?.[0]?.orderRef || null,
            paymentOrderStatus: latestReg.payments?.[0]?.status || null,
            paymentOrderMode: latestReg.payments?.[0]?.paymentMode || null,
            paymentOrderAmount: latestReg.payments?.[0]?.amount ?? latestReg.finalFee,
            cashReceiptNumber: latestReg.payments?.[0]?.cashReceiptNumber || null,
          }
        : null,
      regCount: s.registrations.length,
      regModes,
      hasPendingReg: hasPending,
      hasRejectedReg: hasRejected,
      certificateCount: s.certificates.length,
      latestCertificateId: s.certificates[0]?.id || null,
    };
  });

  const summary = {
    total: rows.length,
    active: rows.filter((r) => r.isActive).length,
    pendingReg: rows.filter((r) => r.hasPendingReg).length,
    incompleteProfiles: rows.filter((r) => r.profileStatus !== 'COMPLETED' || !r.hasPhoto).length,
    rejectedReg: rows.filter((r) => r.hasRejectedReg).length,
    examRegistered: rows.filter((r) => r.regCount > 0).length,
  };

  return NextResponse.json({
    school: {
      id: school.id,
      schoolCode: school.schoolCode,
      schoolName: school.schoolName,
      udiseCode: school.udiseCode,
      schoolBoard: school.schoolBoard,
      city: school.city,
      state: school.state,
    },
    activeSession: activeSession?.name || '2026-27',
    summary,
    students: rows,
    openExams,
  });
}

/**
 * POST /api/school/students
 * School Single Student Registration.
 * - NEVER accepts manual Student ID or frontend schoolId!
 * - Student ID is automatically issued by the central engine.
 * - Supports optional examination registration with ONLINE or CASH mode (never auto-marked PAID!).
 */
export async function POST(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const { school, error } = await resolveAuthorisedSchool(session, body.schoolId ? String(body.schoolId) : null);
    if (error || !school) return error!;

    // Mandatory consent & policy checks
    if (body.policyAccepted !== true) {
      return NextResponse.json({ error: POLICY_VALIDATION_ERROR }, { status: 400 });
    }
    if (body.parentConsent !== true) {
      return NextResponse.json({ error: GUARDIAN_CONSENT_ERROR }, { status: 400 });
    }

    const fullName = String(body.fullName || '').trim();
    const dob = parseStrictDob(body.dateOfBirth);
    const gender = normalizeGender(body.gender);
    const parentName = String(body.parentName || '').trim();
    const parentMobile = normalizeIndianMobile(body.parentMobile);
    const emailRaw = String(body.email || '').trim().toLowerCase();
    const currentClass = normalizeClassLevel(body.currentClass);
    const section = String(body.section || 'A').trim().slice(0, 10) || 'A';
    const residentialAddress = String(body.residentialAddress || body.schoolAddress || '').trim().slice(0, 300) || null;
    const requestedSession = String(body.academicSession || '').trim();
    const examinationId = typeof body.examinationId === 'string' && body.examinationId.trim() ? body.examinationId.trim() : null;
    const paymentMode: 'ONLINE' | 'CASH' = body.paymentMode === 'CASH' ? 'CASH' : 'ONLINE';

    // Block Online Payment orders while Coming Soon / Disabled (keep authorised School Cash workflow active!)
    if (paymentMode === 'ONLINE' && !(await isOnlinePaymentEnabled())) {
      return NextResponse.json(
        {
          error: `${ONLINE_PAYMENT_COMING_SOON_MESSAGE} Please select Cash Payment (School Authorised Receipt) if you wish to proceed.`,
          title: 'Online Payment – Coming Soon',
          code: 'ONLINE_PAYMENT_COMING_SOON',
        },
        { status: 503 }
      );
    }

    if (fullName.length < 2) return NextResponse.json({ error: 'Student Full Name is required.' }, { status: 400 });
    if (!dob) return NextResponse.json({ error: 'Enter a valid Date of Birth (YYYY-MM-DD).' }, { status: 400 });
    if (!gender) return NextResponse.json({ error: 'Select a valid Gender.' }, { status: 400 });
    if (parentName.length < 2) return NextResponse.json({ error: 'Parent / Guardian Name is required.' }, { status: 400 });
    if (!isValidIndianMobile10(parentMobile)) {
      return NextResponse.json({ error: 'Enter a valid 10-digit Indian Parent / Guardian mobile number.' }, { status: 400 });
    }
    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      return NextResponse.json({ error: 'Enter a valid Email Address or leave it blank.' }, { status: 400 });
    }
    if (!currentClass) return NextResponse.json({ error: 'Select a valid Class (3 to 12).' }, { status: 400 });

    // Mandatory passport-size photograph check (auto-verified upon valid magic bytes!)
    const photoCheck = validatePhotoDataUri(body.photoDataUri);
    if (!photoCheck.valid) {
      return NextResponse.json({ error: photoCheck.error || 'Passport Size Photograph is Required.' }, { status: 400 });
    }

    // Strict duplicate check (email OR school + normalized name + parentMobile)
    const dup = await findDuplicateStudent({
      schoolId: school.id,
      fullName,
      parentMobile,
      email: emailRaw || null,
    });
    if (dup) {
      return NextResponse.json(
        { error: dup.reason, duplicateStudentUid: dup.student.studentUid },
        { status: 409 }
      );
    }

    // MANDATORY EXAMINATION SELECTION & LIVE ELIGIBILITY CHECK (non-negotiable!)
    if (!examinationId) {
      return NextResponse.json(
        { error: 'Please select an examination to continue. Examination selection and successful payment are mandatory to complete student registration.' },
        { status: 400 }
      );
    }

    const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
    if (!exam || exam.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Selected examination is not published or available for registration.' }, { status: 404 });
    }
    const regWin = await checkExaminationRegistrationOpen(exam.id);
    if (!regWin.isOpen) {
      return NextResponse.json({ error: regWin.message, code: `REGISTRATION_${regWin.state}` }, { status: 403 });
    }
    const eligibleList = safeJsonParse<string[]>(exam.eligibleClasses, []).map(String);
    if (eligibleList.length > 0 && !eligibleList.includes(String(currentClass))) {
      return NextResponse.json(
        {
          error: `Class ${currentClass} is not eligible for ${exam.shortTitle || exam.title}. Eligible classes: ${eligibleList.join(', ')}.`,
          code: 'CLASS_NOT_ELIGIBLE',
        },
        { status: 400 }
      );
    }
    // Authoritative fee snapshot fetched strictly from backend DB (NEVER trusts frontend fee!)
    const authoritativeFee = Number(exam.fee || 0);
    if (!Number.isFinite(authoritativeFee) || authoritativeFee <= 0) {
      return NextResponse.json({ error: 'Applicable examination fee is not configured yet. Please contact Super Admin.' }, { status: 400 });
    }

    const activeSessionRow = await prisma.academicSession.findFirst({ where: { isActive: true }, orderBy: { startDate: 'desc' } });
    const academicSession = requestedSession || exam?.academicSession || activeSessionRow?.name || '2026-27';

    // Allocate email strictly separating record creation from Student Portal activation
    let user = emailRaw ? await prisma.user.findUnique({ where: { email: emailRaw }, include: { studentProfile: true } }) : null;
    const preReservedUid = await generateUniqueStudentUid();
    const accountEmail = emailRaw || buildPlaceholderStudentEmail(preReservedUid);
    if (!user) {
      const randomPassword = crypto.randomBytes(32).toString('hex');
      user = await prisma.user.create({
        data: {
          email: accountEmail,
          mobile: parentMobile,
          passwordHash: await hashPassword(randomPassword),
          name: fullName,
          role: 'STUDENT',
          isActive: true,
          emailVerified: false,
          profileStatus: 'IN_PROGRESS',
          dashboardAccessStatus: 'PENDING',
          verificationStatus: 'NOT_REQUIRED',
          selectedAccountType: 'STUDENT',
          accessStatusReason: 'Registered by school. Student can activate personal portal via email/OTP & profile completion.',
        },
        include: { studentProfile: true },
      });
    } else if (user.studentProfile) {
      return NextResponse.json(
        { error: `Email already linked to Student ID ${user.studentProfile.studentUid}.` },
        { status: 409 }
      );
    }

    const now = new Date();
    // ALWAYS generate Student ID centrally — completely ignores any frontend `studentUid`!
    const student = await createStudentProfileWithAutoId({
      userId: user.id,
      schoolId: school.id,
      fullName,
      dateOfBirth: dob,
      gender,
      parentName,
      parentMobile,
      currentClass,
      section,
      academicSession,
      schoolName: school.schoolName,
      board: school.schoolBoard,
      schoolAddress: residentialAddress || school.schoolAddress,
      city: school.city,
      district: school.district,
      state: school.state,
      pinCode: school.pinCode,
      photoUrl: String(body.photoDataUri).trim(),
      photoStatus: 'VERIFIED',
      photoRemarks: 'Automatically verified upon valid school upload',
      photoUploadedAt: now,
      photoUpdatedAt: now,
      parentConsentGiven: true,
    });

    await prisma.policyAcceptance.create({
      data: {
        registrationType: 'STUDENT',
        accepted: true,
        policyVersion: CURRENT_POLICY_VERSION,
        studentId: student.id,
        studentUid: student.studentUid,
        schoolId: school.id,
        schoolCode: school.schoolCode,
        userId: session.userId,
        applicantEmail: accountEmail,
        ipAddress: ip,
        userAgent: ua.slice(0, 300),
        guardianConsent: true,
        guardianName: parentName,
        guardianRelationship: String(body.guardianRelationship || 'Parent / Guardian').slice(0, 60),
      },
    });

    const registration = await prisma.registration.create({
      data: {
        regNumber: generateRegNumber(exam.code, currentClass),
        studentId: student.id,
        examinationId: exam.id,
        schoolId: school.id,
        classLevel: currentClass,
        section,
        academicSession: exam.academicSession,
        mode: 'SCHOOL_SINGLE',
        registrationSource: session.role === 'SUPER_ADMIN' || session.role === 'ADMIN' ? 'SUPER_ADMIN_PORTAL' : 'SCHOOL_PORTAL',
        initiatedByUserId: session.userId,
        initiatedByName: session.name || school.schoolName,
        initiatedByRole: session.role,
        baseFee: authoritativeFee,
        discountAmount: 0,
        finalFee: authoritativeFee,
        status: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      },
    });
    const paymentOrder = await prisma.payment.create({
      data: {
        orderRef: generateOrderRef(),
        registrationId: registration.id,
        schoolId: school.id,
        schoolCode: school.schoolCode,
        payerName: school.schoolName,
        payerEmail: school.schoolEmail,
        amount: authoritativeFee,
        currency: 'INR',
        gateway: paymentMode === 'CASH' ? 'CASH' : process.env.RAZORPAY_KEY_ID ? 'RAZORPAY' : 'SANDBOX',
        paymentMode,
        registrationSource: 'SCHOOL_BULK',
        status: 'CREATED',
      },
    });

    await writeAuditLog({
      userId: session.userId,
      targetUserId: user.id,
      targetEmail: accountEmail,
      action: 'SCHOOL_SINGLE_STUDENT_REGISTERED',
      entity: 'StudentProfile',
      entityId: student.id,
      details: {
        studentUid: student.studentUid,
        schoolId: school.id,
        schoolCode: school.schoolCode,
        examinationId: exam?.id || null,
        regNumber: registration?.regNumber || null,
        paymentMode: exam ? paymentMode : null,
      },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({
      success: true,
      student: {
        id: student.id,
        studentUid: student.studentUid,
        fullName: student.fullName,
        currentClass: student.currentClass,
        section: student.section,
        academicSession: student.academicSession,
        photoStatus: student.photoStatus,
        schoolName: school.schoolName,
        schoolCode: school.schoolCode,
      },
      registration: { id: registration.id, regNumber: registration.regNumber, status: registration.status, paymentStatus: registration.paymentStatus, examinationTitle: exam.shortTitle || exam.title, finalFee: registration.finalFee },
      paymentOrder: { id: paymentOrder.id, orderRef: paymentOrder.orderRef, amount: paymentOrder.amount, paymentMode: paymentOrder.paymentMode, status: paymentOrder.status },
      message: `Student ID ${student.studentUid} generated! Examination registration (${registration.regNumber}) is PENDING PAYMENT of ₹${authoritativeFee}. Complete & verify payment to confirm registration.`,
    });
  } catch (err) {
    console.error('School single student registration error:', err);
    return NextResponse.json({ error: 'Unable to register student right now. Please try again.' }, { status: 500 });
  }
}

/**
 * PATCH /api/school/students
 * Edit a student record belonging strictly to the authenticated school.
 * NEVER allows changing studentUid or schoolId ownership!
 */
export async function PATCH(req: Request) {
  const { session, errorResponse } = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();

    // Resolve owning school first for strict isolation across both bulk & single mutations
    const ownSchool =
      session.role === 'SCHOOL_COORDINATOR'
        ? session.schoolId
          ? await prisma.school.findUnique({ where: { id: session.schoolId }, select: { id: true, status: true } })
          : await prisma.school.findFirst({ where: { userId: session.userId }, select: { id: true, status: true } })
        : null;

    if (body.action === 'BULK_ACTION') {
      const bulkOp = String(body.bulkOp || '').toUpperCase();
      const ids: string[] = Array.isArray(body.studentIds) ? body.studentIds.map(String).filter(Boolean) : [];
      if (ids.length === 0) return NextResponse.json({ error: 'Select at least one student.' }, { status: 400 });
      if (!['DISABLE', 'RESTORE'].includes(bulkOp)) {
        return NextResponse.json({ error: 'Unsupported bulk student action.' }, { status: 400 });
      }
      const nextActive = bulkOp === 'RESTORE';
      const rows = await prisma.studentProfile.findMany({
        where: { id: { in: ids }, ...(ownSchool ? { schoolId: ownSchool.id } : {}) },
        select: { id: true, userId: true, studentUid: true },
      });
      const userIds = rows.map((r) => r.userId);
      if (userIds.length > 0) {
        await prisma.user.updateMany({
          where: { id: { in: userIds } },
          data: { isActive: nextActive, ...(nextActive ? {} : { sessionVersion: { increment: 1 } }) },
        });
      }
      await writeAuditLog({
        userId: session.userId,
        action: `SCHOOL_STUDENTS_BULK_${bulkOp}`,
        entity: 'StudentProfile',
        details: { succeeded: userIds.length, requested: ids.length },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({
        success: true,
        succeeded: userIds.length,
        skipped: ids.length - userIds.length,
        message: `${nextActive ? 'Restored' : 'Disabled'} ${userIds.length} student account(s).`,
      });
    }

    const studentId = String(body.studentId || '').trim();
    if (!studentId) return NextResponse.json({ error: 'Student record ID is required.' }, { status: 400 });

    const student = await prisma.studentProfile.findUnique({
      where: { id: studentId },
      include: { user: { select: { id: true, isActive: true, email: true } } },
    });
    if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

    if (session.role === 'SCHOOL_COORDINATOR') {
      if (!ownSchool || student.schoolId !== ownSchool.id) {
        return NextResponse.json({ error: 'You are only authorised to manage students belonging to your own school.' }, { status: 403 });
      }
    }

    if (body.action === 'TOGGLE_ACTIVE') {
      const nextActive = Boolean(body.isActive);
      await prisma.user.update({
        where: { id: student.user.id },
        data: { isActive: nextActive, ...(nextActive ? {} : { sessionVersion: { increment: 1 } }) },
      });
      await writeAuditLog({
        userId: session.userId,
        targetUserId: student.user.id,
        action: nextActive ? 'SCHOOL_STUDENT_RESTORED' : 'SCHOOL_STUDENT_DISABLED',
        entity: 'StudentProfile',
        entityId: student.id,
        details: { studentUid: student.studentUid, nextActive },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, isActive: nextActive });
    }

    const updates: Record<string, any> = {};
    if (typeof body.fullName === 'string' && body.fullName.trim().length >= 2) updates.fullName = body.fullName.trim();
    if (typeof body.parentName === 'string' && body.parentName.trim().length >= 2) updates.parentName = body.parentName.trim();
    if (body.parentMobile && isValidIndianMobile10(body.parentMobile)) updates.parentMobile = normalizeIndianMobile(body.parentMobile);
    if (body.currentClass) {
      const cls = normalizeClassLevel(body.currentClass);
      if (cls) updates.currentClass = cls;
    }
    if (typeof body.section === 'string' && body.section.trim()) updates.section = body.section.trim().slice(0, 10);
    if (body.gender) {
      const g = normalizeGender(body.gender);
      if (g) updates.gender = g;
    }
    if (body.dateOfBirth) {
      const dob = parseStrictDob(body.dateOfBirth);
      if (dob) updates.dateOfBirth = dob;
    }
    if (typeof body.schoolAddress === 'string') updates.schoolAddress = body.schoolAddress.trim().slice(0, 300) || null;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid changes supplied.' }, { status: 400 });
    }

    const updated = await prisma.studentProfile.update({
      where: { id: student.id },
      data: updates,
      select: { id: true, studentUid: true, fullName: true, currentClass: true, section: true, parentName: true, parentMobile: true },
    });

    await writeAuditLog({
      userId: session.userId,
      targetUserId: student.user.id,
      action: 'SCHOOL_STUDENT_UPDATED',
      entity: 'StudentProfile',
      entityId: student.id,
      newValues: updates,
      details: { studentUid: student.studentUid },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({ success: true, student: updated });
  } catch (err) {
    console.error('School student PATCH error:', err);
    return NextResponse.json({ error: 'Unable to update student record.' }, { status: 500 });
  }
}
