import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { hashPassword, getSession, signSessionToken, attachSessionCookie, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { validatePhotoDataUri } from '@/lib/student-photo';
import { validateSchoolIdCardDataUri } from '@/lib/school-verification';
import { checkExaminationRegistrationOpen } from '@/lib/activity-scheduler';
import { CURRENT_POLICY_VERSION, GUARDIAN_CONSENT_ERROR, POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';
import { validatePaymentModeForRequest } from '@/lib/payment-policy';
import { isOnlinePaymentEnabled, ONLINE_PAYMENT_COMING_SOON_MESSAGE } from '@/lib/online-payment-config';
import { generateRegNumber, generateOrderRef, isValidIndianMobile, safeJsonParse } from '@/lib/utils';
import { generateUniqueStudentUid } from '@/lib/student-id';
import { ensurePendingIdentityVerificationRequest } from '@/lib/identity-verification';
import { sendEmailNotification } from '@/lib/notifications';

const schema = z.object({
  // Step 1: Personal
  fullName: z.string().min(2, 'Full name is required'),
  photoDataUri: z.string().optional(),
  dateOfBirth: z.string().min(4, 'Date of birth is required'),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
  parentName: z.string().min(2, 'Parent/Guardian name is required'),
  parentMobile: z.string().refine(isValidIndianMobile, 'Enter a valid 10-digit Indian mobile number'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters').optional(),
  parentConsent: z.literal(true, { message: GUARDIAN_CONSENT_ERROR }),
  guardianRelationship: z.enum(['Father', 'Mother', 'Lawful Guardian']).optional().default('Father'),
  promotionalPermission: z.boolean().optional().default(false),

  // Step 2: Academic
  currentClass: z.string().min(1, 'Select current class'),
  section: z.string().optional().default('A'),
  academicSession: z.string().optional().default('2026-27'),
  schoolId: z.string().optional(),
  schoolCode: z.string().optional(),
  schoolName: z.string().min(2, 'School name is required'),
  schoolIdCardDataUri: z.string().optional(),
  schoolIdCardFileName: z.string().optional(),
  board: z.string().min(2, 'Select school board'),
  schoolAddress: z.string().min(3, 'School address is required'),
  city: z.string().min(2, 'City is required'),
  district: z.string().optional(),
  state: z.string().min(2, 'State is required'),
  pinCode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit PIN code'),

  // Step 3: Examination
  examinationId: z.string().min(1, 'Select an examination'),
  couponCode: z.string().optional(),

  // Mandatory Policy Acceptance (never bypassed!)
  policyAccepted: z.literal(true, { message: POLICY_VALIDATION_ERROR }),
  policyVersion: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const modeSetting = await prisma.systemSetting.findUnique({ where: { key: 'allow_individual_registration' } });
    if (modeSetting?.value === 'false') {
      return NextResponse.json(
        { error: 'Individual student registration is currently closed by the administrator. Please register through your school.' },
        { status: 403 }
      );
    }

    const body = await req.json();

    // STRICT ROLE-BASED PAYMENT CONTROL:
    // Individual Student Registration MUST be ONLINE ONLY — reject any tampered Cash request!
    const modeCheck = validatePaymentModeForRequest({
      requestedMode: body?.paymentMode,
      requestedMethod: body?.paymentMethod || body?.method,
      source: 'INDIVIDUAL',
      role: 'STUDENT',
    });
    if (!modeCheck.ok) {
      return NextResponse.json({ error: modeCheck.error, code: 'CASH_NOT_ALLOWED_FOR_INDIVIDUAL' }, { status: modeCheck.status });
    }

    // Master server-side switch: block individual online payment order creation when Coming Soon / Disabled
    if (!(await isOnlinePaymentEnabled())) {
      return NextResponse.json(
        {
          error: ONLINE_PAYMENT_COMING_SOON_MESSAGE,
          title: 'Online Payment – Coming Soon',
          code: 'ONLINE_PAYMENT_COMING_SOON',
        },
        { status: 503 }
      );
    }

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Validation failed' }, { status: 400 });
    }
    const d = parsed.data;
    const email = d.email.trim().toLowerCase();

    const exam = await prisma.examination.findUnique({ where: { id: d.examinationId } });
    if (!exam || exam.status !== 'PUBLISHED') {
      return NextResponse.json({ error: 'Selected examination is not available for registration.' }, { status: 404 });
    }

    const eligible = safeJsonParse<string[]>(exam.eligibleClasses, []);
    if (eligible.length > 0 && !eligible.includes(d.currentClass)) {
      return NextResponse.json(
        { error: `Class ${d.currentClass} is not eligible for ${exam.title}. Eligible classes: ${eligible.join(', ')}.` },
        { status: 400 }
      );
    }

    const regWin = await checkExaminationRegistrationOpen(d.examinationId);
    if (!regWin.isOpen) {
      return NextResponse.json(
        { error: regWin.message, code: `REGISTRATION_${regWin.state}` },
        { status: 403 }
      );
    }

    // Create or find student account
    const currentSession = await getSession();
    let user = await prisma.user.findUnique({
      where: { email },
      include: { studentProfile: true },
    });

    if (user && (!currentSession || currentSession.userId !== user.id)) {
      // Allow re-registering existing student only if they have no duplicate for this exam
      // Check duplicate right below
    }

    if (!user) {
      const pw = d.password || `IE@${d.parentMobile.slice(-6)}`;
      user = await prisma.user.create({
        data: {
          email,
          mobile: d.parentMobile.replace(/\D/g, '').slice(-10),
          passwordHash: await hashPassword(pw),
          name: d.fullName.trim(),
          role: 'STUDENT',
        },
        include: { studentProfile: true },
      });
    }

    // Link to approved school by ID, School Code, or exact School Name
    let matchedSchool = null;
    if (d.schoolId?.trim()) {
      matchedSchool = await prisma.school.findFirst({
        where: { id: d.schoolId.trim(), status: 'APPROVED' },
        select: { id: true, schoolCode: true, schoolName: true },
      });
    }
    if (!matchedSchool && d.schoolCode?.trim()) {
      matchedSchool = await prisma.school.findFirst({
        where: { schoolCode: d.schoolCode.trim().toUpperCase(), status: 'APPROVED' },
        select: { id: true, schoolCode: true, schoolName: true },
      });
    }
    if (!matchedSchool) {
      matchedSchool = await prisma.school.findFirst({
        where: { status: 'APPROVED', schoolName: { equals: d.schoolName.trim() } },
        select: { id: true, schoolCode: true, schoolName: true },
      });
    }

    let student = user.studentProfile;
    if (!student) {
      // Strictly compulsory Passport Size Photograph for all new student registrations
      const photoCheck = validatePhotoDataUri(d.photoDataUri);
      if (!photoCheck.valid) {
        return NextResponse.json(
          { error: photoCheck.error || 'Passport Size Photograph is Required.' },
          { status: 400 }
        );
      }

      // Guaranteed-unique automatic Student ID
      const studentUid = await generateUniqueStudentUid();
      const now = new Date();
      student = await prisma.studentProfile.create({
        data: {
          userId: user.id,
          studentUid,
          schoolId: matchedSchool?.id || null,
          fullName: d.fullName.trim(),
          dateOfBirth: new Date(d.dateOfBirth),
          gender: d.gender,
          parentName: d.parentName.trim(),
          parentMobile: d.parentMobile.replace(/\D/g, '').slice(-10),
          currentClass: d.currentClass,
          section: d.section || 'A',
          academicSession: d.academicSession || exam.academicSession,
          schoolName: matchedSchool?.schoolName || d.schoolName.trim(),
          board: d.board,
          schoolAddress: d.schoolAddress.trim(),
          city: d.city.trim(),
          district: d.district?.trim() || d.city.trim(),
          state: d.state,
          pinCode: d.pinCode,
          photoUrl: d.photoDataUri!.trim(),
          photoStatus: 'VERIFIED',
          photoRemarks: 'Automatically verified upon valid image upload',
          photoUploadedAt: now,
          photoUpdatedAt: now,
          parentConsentGiven: true,
        },
      });
    } else {
      const updates: Record<string, any> = {};
      // Preserve existing verified school mapping — never silently unlink!
      if (!student.schoolId && matchedSchool) {
        updates.schoolId = matchedSchool.id;
        updates.schoolName = matchedSchool.schoolName;
      }
      // Update ONLY missing or newly provided fields — NEVER overwrite valid data with empty values!
      if (!student.fullName && d.fullName.trim()) updates.fullName = d.fullName.trim();
      if (!student.dateOfBirth && d.dateOfBirth) {
        const pd = new Date(d.dateOfBirth);
        if (!Number.isNaN(pd.getTime())) updates.dateOfBirth = pd;
      }
      if (!student.gender && d.gender) updates.gender = d.gender;
      if (!student.parentName && d.parentName.trim()) updates.parentName = d.parentName.trim();
      if (!student.parentMobile && d.parentMobile) updates.parentMobile = d.parentMobile.replace(/\D/g, '').slice(-10);
      if (d.currentClass && d.currentClass !== student.currentClass) updates.currentClass = d.currentClass;
      if (d.section && (!student.section || student.section === 'A')) updates.section = d.section;
      if (!student.schoolName && d.schoolName.trim()) updates.schoolName = d.schoolName.trim();
      if (!student.board && d.board) updates.board = d.board;
      if (!student.schoolAddress && d.schoolAddress.trim()) updates.schoolAddress = d.schoolAddress.trim();
      if (!student.city && d.city.trim()) updates.city = d.city.trim();
      if (!student.district && (d.district?.trim() || d.city.trim())) updates.district = d.district?.trim() || d.city.trim();
      if (!student.state && d.state) updates.state = d.state;
      if (!student.pinCode && d.pinCode) updates.pinCode = d.pinCode;
      if (!student.parentConsentGiven && d.parentConsent) updates.parentConsentGiven = true;
      if (!student.photoUrl && d.photoDataUri) {
        const photoCheck = validatePhotoDataUri(d.photoDataUri);
        if (photoCheck.valid) {
          const now = new Date();
          updates.photoUrl = d.photoDataUri.trim();
          updates.photoStatus = 'VERIFIED';
          updates.photoRemarks = 'Automatically verified upon valid image upload';
          updates.photoUploadedAt = now;
          updates.photoUpdatedAt = now;
        }
      }
      if (Object.keys(updates).length > 0) {
        student = await prisma.studentProfile.update({
          where: { id: student.id },
          data: updates,
        });
      }
    }

    // Activate eligible Student Portal access safely (never override RESTRICTED/SUSPENDED/DISABLED!)
    if (
      user.role === 'STUDENT' &&
      !['RESTRICTED', 'SUSPENDED', 'DISABLED'].includes(user.dashboardAccessStatus || 'ACTIVE') &&
      (user.profileStatus !== 'COMPLETED' || user.dashboardAccessStatus !== 'ACTIVE')
    ) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          profileStatus: 'COMPLETED',
          dashboardAccessStatus: 'ACTIVE',
          verificationStatus: 'NOT_REQUIRED',
          profileCompletedAt: user.profileCompletedAt || new Date(),
        },
        include: { studentProfile: true },
      });
    }

    // Automatically ensure a Pending School Identity Verification Request (idempotent; NEVER auto-verifies!)
    await ensurePendingIdentityVerificationRequest({
      studentId: student.id,
      actorUserId: user.id,
      actorName: student.fullName,
      actorRole: 'STUDENT',
      notifySchool: Boolean(student.schoolId),
      notifyStudent: true,
    }).catch(() => {});

    // Prevent duplicate registration for same student + exam + session
    const duplicate = await prisma.registration.findFirst({
      where: {
        studentId: student.id,
        examinationId: exam.id,
        academicSession: exam.academicSession,
        status: { notIn: ['CANCELLED', 'REJECTED'] },
      },
    });

    if (duplicate && duplicate.paymentStatus === 'PAID') {
      return NextResponse.json(
        { error: `Duplicate registration blocked: this student is already registered for ${exam.shortTitle} (${duplicate.regNumber}).` },
        { status: 409 }
      );
    }

    // Fee + Coupon calculation strictly server-side
    const baseFee = exam.fee;
    let discountAmount = 0;
    let appliedCoupon: string | null = null;

    if (d.couponCode?.trim()) {
      const couponEnabled = await prisma.systemSetting.findUnique({ where: { key: 'coupons_enabled' } });
      if (couponEnabled?.value !== 'false') {
        const cp = await prisma.coupon.findUnique({ where: { code: d.couponCode.trim().toUpperCase() } });
        if (
          cp &&
          cp.isActive &&
          (!cp.expiresAt || cp.expiresAt > new Date()) &&
          cp.usedCount < cp.maxUses &&
          baseFee >= cp.minAmount
        ) {
          discountAmount =
            cp.discountType === 'PERCENT'
              ? Math.min(baseFee, Math.round((baseFee * cp.discountValue) / 100))
              : Math.min(baseFee, cp.discountValue);
          appliedCoupon = cp.code;
        }
      }
    }

    const finalFee = Math.max(0, baseFee - discountAmount);

    // STRICT MANDATORY SCHOOL ID CARD UPLOAD for individual examination registrations
    const idCardCheck = validateSchoolIdCardDataUri(d.schoolIdCardDataUri);
    if (!idCardCheck.valid) {
      return NextResponse.json(
        { error: idCardCheck.error, code: 'SCHOOL_ID_CARD_REQUIRED' },
        { status: 400 }
      );
    }

    const registration = duplicate
      ? await prisma.registration.update({
          where: { id: duplicate.id },
          data: {
            baseFee,
            discountAmount,
            finalFee,
            couponCode: appliedCoupon,
            status: 'PENDING_PAYMENT',
            paymentStatus: 'UNPAID',
            // Never allow silently changing schoolId once a verification request exists
            ...(!duplicate.schoolId && matchedSchool?.id ? { schoolId: matchedSchool.id } : {}),
            schoolIdCardData: idCardCheck.dataUri,
            schoolIdCardFileName: (d.schoolIdCardFileName || 'school-id-card').slice(0, 120),
            schoolIdCardMimeType: idCardCheck.mimeType,
            schoolIdCardSizeBytes: idCardCheck.sizeBytes,
            schoolIdCardUploadedAt: new Date(),
            applicationStatus: 'DRAFT',
            schoolVerificationStatus: matchedSchool ? 'PENDING_SCHOOL_VERIFICATION' : 'NOT_REQUIRED',
          },
        })
      : await prisma.registration.create({
          data: {
            regNumber: generateRegNumber(exam.code, d.currentClass),
            studentId: student.id,
            examinationId: exam.id,
            schoolId: matchedSchool?.id || null,
            classLevel: d.currentClass,
            section: d.section || 'A',
            academicSession: exam.academicSession,
            mode: 'INDIVIDUAL',
            registrationSource: 'STUDENT_PORTAL',
            initiatedByUserId: user.id,
            initiatedByName: student.fullName,
            initiatedByRole: 'STUDENT',
            baseFee,
            discountAmount,
            finalFee,
            couponCode: appliedCoupon,
            status: 'PENDING_PAYMENT',
            paymentStatus: 'UNPAID',
            schoolIdCardData: idCardCheck.dataUri,
            schoolIdCardFileName: (d.schoolIdCardFileName || 'school-id-card').slice(0, 120),
            schoolIdCardMimeType: idCardCheck.mimeType,
            schoolIdCardSizeBytes: idCardCheck.sizeBytes,
            schoolIdCardUploadedAt: new Date(),
            applicationStatus: 'DRAFT',
            schoolVerificationStatus: matchedSchool ? 'PENDING_SCHOOL_VERIFICATION' : 'NOT_REQUIRED',
          },
        });

    const orderRef = generateOrderRef();
    const payment = await prisma.payment.create({
      data: {
        orderRef,
        registrationId: registration.id,
        schoolId: matchedSchool?.id || null,
        studentCode: student.studentUid,
        schoolCode: matchedSchool?.schoolCode || null,
        payerName: d.parentName.trim(),
        payerEmail: email,
        amount: finalFee,
        currency: 'INR',
        gateway: process.env.RAZORPAY_KEY_ID ? 'RAZORPAY' : 'SANDBOX',
        paymentMode: 'ONLINE',
        registrationSource: 'INDIVIDUAL',
        status: 'CREATED',
      },
    });

    const acceptedVersion = CURRENT_POLICY_VERSION;
    if (d.policyVersion && d.policyVersion !== CURRENT_POLICY_VERSION) {
      return NextResponse.json(
        { error: `Our policies were updated to v${CURRENT_POLICY_VERSION}. Please review and accept the latest policies before submitting.` },
        { status: 400 }
      );
    }

    await prisma.policyAcceptance.create({
      data: {
        registrationType: 'STUDENT',
        accepted: true,
        policyVersion: acceptedVersion,
        studentId: student.id,
        studentUid: student.studentUid,
        schoolId: matchedSchool?.id || student.schoolId || null,
        schoolCode: matchedSchool?.schoolCode || null,
        userId: user.id,
        applicantEmail: email,
        guardianConsent: true,
        guardianName: d.parentName.trim(),
        guardianRelationship: d.guardianRelationship || 'Father',
        promotionalPermission: Boolean(d.promotionalPermission),
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req).slice(0, 300),
      },
    });

    await writeAuditLog({
      userId: user.id,
      action: 'STUDENT_REGISTRATION_INITIATED',
      entity: 'Registration',
      entityId: registration.id,
      details: { regNumber: registration.regNumber, exam: exam.code, finalFee, policyVersion: acceptedVersion },
    });

    // Send Student Account Created / Registration Initiated email (never blocks registration on mail outage!)
    await sendEmailNotification({
      to: email,
      templateCode: 'STUDENT_ACCOUNT_CREATED',
      eventType: 'STUDENT_ACCOUNT_CREATED',
      userType: 'STUDENT',
      relatedEntity: 'StudentProfile',
      relatedId: student.studentUid,
      dedupeKey: `student-account-created:${student.id}`,
      subject: 'Your Student Account Has Been Successfully Created – THE IMPERIAL EXPRESS',
      message: [
        `Dear ${student.fullName},`,
        '',
        `Your student account on THE IMPERIAL EXPRESS has been created successfully.`,
        '',
        `Student ID: ${student.studentUid}`,
        `Registered Email: ${email}`,
        `Selected Examination: ${exam.title} (${exam.code})`,
        `Registration No: ${registration.regNumber}`,
        `Payment Status: PENDING (Complete payment to confirm examination registration)`,
        '',
        `Student Portal: https://theimperialexpress.com/login/student`,
        `Official Support: info@theimperialexpress.com`,
      ].join('\n'),
    }).catch(() => {});

    const res = NextResponse.json({
      success: true,
      registration: {
        id: registration.id,
        regNumber: registration.regNumber,
        studentUid: student.studentUid,
        studentName: student.fullName,
        examTitle: exam.title,
        examCode: exam.code,
        baseFee,
        discountAmount,
        finalFee,
        couponCode: appliedCoupon,
      },
      payment: {
        id: payment.id,
        orderRef: payment.orderRef,
        amount: payment.amount,
        currency: payment.currency,
        gateway: payment.gateway,
      },
    });

    // Establish or refresh student session cookie with COMPLETED + ACTIVE status!
    if (!currentSession || currentSession.profileStatus !== 'COMPLETED' || currentSession.dashboardAccessStatus !== 'ACTIVE') {
      const token = await signSessionToken({
        userId: user.id,
        email: user.email,
        name: user.name,
        role: 'STUDENT',
        schoolId: student.schoolId || null,
        studentId: student.id,
        profileStatus: 'COMPLETED',
        dashboardAccessStatus: 'ACTIVE',
        verificationStatus: 'NOT_REQUIRED',
        sessionVersion: user.sessionVersion,
      });
      attachSessionCookie(res, token);
    }

    return res;
  } catch (err) {
    console.error('Student registration error:', err);
    return NextResponse.json({ error: 'Unable to submit registration. Please check your details and try again.' }, { status: 500 });
  }
}
