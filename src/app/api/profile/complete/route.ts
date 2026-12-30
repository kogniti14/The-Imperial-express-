import crypto from 'crypto';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  requireAuth,
  signSessionToken,
  attachSessionCookie,
  SESSION_TTL_JWT,
  SESSION_TTL_SECONDS,
  writeAuditLog,
  getClientIp,
  getUserAgent,
  type UserRole,
} from '@/lib/auth';
import { validatePhotoDataUri } from '@/lib/student-photo';
import {
  decodeBinaryDataUri,
  isValidUdiseCode,
  MAX_SCHOOL_LOGO_BYTES,
  REQUIRED_DOC_KEYS,
  REQUIRED_PHOTO_KEYS,
  SCHOOL_DOC_SLOTS,
  SCHOOL_PHOTO_SLOTS,
} from '@/lib/school-validation';
import { CURRENT_POLICY_VERSION, GUARDIAN_CONSENT_ERROR, POLICY_VALIDATION_ERROR } from '@/lib/policy-constants';
import { sendEmailNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

function isValidIndianMobile(raw?: string | null): boolean {
  if (!raw) return false;
  const digits = raw.replace(/\D/g, '');
  const last10 = digits.length > 10 && digits.startsWith('91') ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(last10);
}

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length > 10 && digits.startsWith('91') ? digits.slice(-10) : digits;
}

export async function GET() {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      name: true,
      mobile: true,
      role: true,
      authProvider: true,
      profileStatus: true,
      dashboardAccessStatus: true,
      verificationStatus: true,
      accessStatusReason: true,
      profileCompletedAt: true,
      selectedAccountType: true,
      studentProfile: {
        select: {
          id: true,
          studentUid: true,
          fullName: true,
          currentClass: true,
          section: true,
          parentName: true,
          parentMobile: true,
          schoolName: true,
          schoolId: true,
          board: true,
          city: true,
          district: true,
          state: true,
          pinCode: true,
          dateOfBirth: true,
          gender: true,
          photoUrl: true,
          parentConsentGiven: true,
        },
      },
      school: {
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          udiseCode: true,
          registrationCode: true,
          schoolCategory: true,
          managementType: true,
          schoolBoard: true,
          affiliationNumber: true,
          yearEstablished: true,
          schoolAddress: true,
          city: true,
          district: true,
          block: true,
          state: true,
          pinCode: true,
          schoolEmail: true,
          schoolContactNumber: true,
          principalName: true,
          principalContact: true,
          coordinatorName: true,
          coordinatorEmail: true,
          coordinatorContact: true,
          status: true,
          logoStatus: true,
        },
      },
    },
  });

  if (!user) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  }

  const res = NextResponse.json({
    user,
    policyVersion: CURRENT_POLICY_VERSION,
  });

  // If Super Admin approved a school or activated dashboard access while waiting on /complete-profile, refresh JWT seamlessly!
  if (
    (session.profileStatus !== user.profileStatus || session.dashboardAccessStatus !== user.dashboardAccessStatus) &&
    user.profileStatus === 'COMPLETED' &&
    user.dashboardAccessStatus === 'ACTIVE'
  ) {
    const refreshed = await signSessionToken(
      {
        ...session,
        name: user.name,
        role: user.role as UserRole,
        schoolId: user.school?.id || null,
        studentId: user.studentProfile?.id || null,
        profileStatus: 'COMPLETED',
        dashboardAccessStatus: 'ACTIVE',
        verificationStatus: (user.verificationStatus || 'NOT_REQUIRED') as import('@/lib/auth').VerificationStatus,
      },
      SESSION_TTL_JWT
    );
    attachSessionCookie(res, refreshed, SESSION_TTL_SECONDS);
  }
  return res;
}

export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const body = await req.json().catch(() => ({}));
  const accountType = body.accountType === 'SCHOOL' ? 'SCHOOL' : body.accountType === 'STUDENT' ? 'STUDENT' : null;
  if (!accountType) {
    return NextResponse.json({ error: 'Select STUDENT or SCHOOL account type.' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { profileStatus: true, role: true } });
  if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  if (user.profileStatus === 'COMPLETED' || user.profileStatus === 'PENDING_VERIFICATION') {
    return NextResponse.json({ error: 'Profile is already submitted and cannot switch account type.' }, { status: 400 });
  }

  const updated = await prisma.user.update({
    where: { id: session.userId },
    data: {
      selectedAccountType: accountType,
      profileStatus: 'IN_PROGRESS',
    },
    select: { id: true, profileStatus: true, selectedAccountType: true },
  });

  return NextResponse.json({ success: true, user: updated });
}

export async function POST(req: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { studentProfile: true, school: true },
    });
    if (!dbUser) {
      return NextResponse.json({ error: 'Authenticated account not found.' }, { status: 404 });
    }
    if (['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(dbUser.role)) {
      return NextResponse.json({ error: 'Staff accounts do not require public profile completion.' }, { status: 400 });
    }

    const body = await req.json();
    const accountType: 'STUDENT' | 'SCHOOL' =
      body.accountType === 'SCHOOL' ? 'SCHOOL' : 'STUDENT';

    // Mandatory policy acceptance check on backend
    if (body.policyAccepted !== true) {
      return NextResponse.json({ error: POLICY_VALIDATION_ERROR }, { status: 400 });
    }

    const year = new Date().getFullYear().toString().slice(-2);

    if (accountType === 'STUDENT') {
      const fullName = String(body.fullName || '').trim();
      const parentName = String(body.parentName || '').trim();
      const parentMobileRaw = String(body.parentMobile || body.mobile || '').trim();
      const currentClass = String(body.currentClass || '').trim();
      const section = String(body.section || 'A').trim() || 'A';
      const schoolName = String(body.schoolName || '').trim();
      const schoolId = typeof body.schoolId === 'string' && body.schoolId.trim() ? body.schoolId.trim() : null;
      const board = String(body.board || 'CBSE').trim() || 'CBSE';
      const schoolAddress = String(body.schoolAddress || '').trim() || null;
      const city = String(body.city || '').trim();
      const district = String(body.district || '').trim() || null;
      const state = String(body.state || '').trim();
      const pinCode = String(body.pinCode || '').trim();
      const gender = String(body.gender || '').trim() || null;
      const dobRaw = String(body.dateOfBirth || '').trim();
      const photoDataUri = String(body.photoDataUri || '').trim();
      const guardianConsent = body.guardianConsent === true;
      const guardianRelationship = String(body.guardianRelationship || 'Parent / Guardian').trim();
      const promotionalPermission = body.promotionalPermission === true;

      if (fullName.length < 2) return NextResponse.json({ error: 'Student Full Name is required.' }, { status: 400 });
      if (parentName.length < 2) return NextResponse.json({ error: 'Parent / Guardian Name is required.' }, { status: 400 });
      if (!isValidIndianMobile(parentMobileRaw)) {
        return NextResponse.json({ error: 'Enter a valid 10-digit Parent / Guardian mobile number.' }, { status: 400 });
      }
      if (!currentClass) return NextResponse.json({ error: 'Student Class is required.' }, { status: 400 });
      if (schoolName.length < 2) return NextResponse.json({ error: 'School Name / Association is required.' }, { status: 400 });
      if (city.length < 2) return NextResponse.json({ error: 'City is required.' }, { status: 400 });
      if (state.length < 2) return NextResponse.json({ error: 'State is required.' }, { status: 400 });
      if (!/^[1-9]\d{5}$/.test(pinCode)) return NextResponse.json({ error: 'Enter a valid 6-digit PIN Code.' }, { status: 400 });
      if (!guardianConsent) return NextResponse.json({ error: GUARDIAN_CONSENT_ERROR }, { status: 400 });

      const photoCheck = validatePhotoDataUri(photoDataUri);
      if (!photoCheck.valid && !dbUser.studentProfile?.photoUrl) {
        return NextResponse.json({ error: photoCheck.error || 'Passport Size Photograph is Required.' }, { status: 400 });
      }

      // If linked to an existing School ID, verify it exists (never match blindly by name!)
      let validSchoolId: string | null = null;
      let resolvedSchoolName = schoolName;
      if (schoolId) {
        const sc = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, schoolName: true } });
        if (sc) {
          validSchoolId = sc.id;
          resolvedSchoolName = sc.schoolName;
        }
      }

      const normMobile = normalizeMobile(parentMobileRaw);
      const studentUid = dbUser.studentProfile?.studentUid || `IE-STU-${year}-${crypto.randomInt(100000, 999999)}`;
      const parsedDob = dobRaw ? new Date(dobRaw) : null;

      const savedProfile = dbUser.studentProfile
        ? await prisma.studentProfile.update({
            where: { id: dbUser.studentProfile.id },
            data: {
              fullName,
              parentName,
              parentMobile: normMobile,
              currentClass,
              section,
              schoolId: validSchoolId,
              schoolName: resolvedSchoolName,
              board,
              schoolAddress,
              city,
              district,
              state,
              pinCode,
              gender,
              dateOfBirth: parsedDob && !Number.isNaN(parsedDob.getTime()) ? parsedDob : dbUser.studentProfile.dateOfBirth,
              parentConsentGiven: true,
              ...(photoCheck.valid
                ? {
                    photoUrl: photoDataUri,
                    photoStatus: 'VERIFIED',
                    photoRemarks: 'Automatically verified upon valid image upload',
                    photoUploadedAt: new Date(),
                    photoUpdatedAt: new Date(),
                  }
                : {}),
            },
          })
        : await prisma.studentProfile.create({
            data: {
              userId: dbUser.id,
              studentUid,
              fullName,
              parentName,
              parentMobile: normMobile,
              currentClass,
              section,
              schoolId: validSchoolId,
              schoolName: resolvedSchoolName,
              board,
              schoolAddress,
              city,
              district,
              state,
              pinCode,
              gender,
              dateOfBirth: parsedDob && !Number.isNaN(parsedDob.getTime()) ? parsedDob : null,
              parentConsentGiven: true,
              photoUrl: photoDataUri,
              photoStatus: 'VERIFIED',
              photoRemarks: 'Automatically verified upon valid image upload',
              photoUploadedAt: new Date(),
              photoUpdatedAt: new Date(),
            },
          });

      await prisma.user.update({
        where: { id: dbUser.id },
        data: {
          name: fullName,
          mobile: normMobile,
          role: 'STUDENT',
          selectedAccountType: 'STUDENT',
          profileStatus: 'COMPLETED',
          dashboardAccessStatus: 'ACTIVE',
          verificationStatus: 'NOT_REQUIRED',
          accessStatusReason: null,
          profileCompletedAt: new Date(),
        },
      });

      await prisma.policyAcceptance.create({
        data: {
          registrationType: 'STUDENT',
          accepted: true,
          policyVersion: CURRENT_POLICY_VERSION,
          studentId: savedProfile.id,
          studentUid: savedProfile.studentUid,
          schoolId: validSchoolId,
          userId: dbUser.id,
          applicantEmail: dbUser.email,
          ipAddress: ip,
          userAgent: ua.slice(0, 300),
          guardianConsent: true,
          guardianName: parentName,
          guardianRelationship,
          promotionalPermission,
        },
      });

      await writeAuditLog({
        userId: dbUser.id,
        targetUserId: dbUser.id,
        targetEmail: dbUser.email,
        action: 'PROFILE_COMPLETED',
        entity: 'StudentProfile',
        entityId: savedProfile.id,
        details: { studentUid: savedProfile.studentUid, accountType: 'STUDENT', policyVersion: CURRENT_POLICY_VERSION },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      await sendEmailNotification({
        to: dbUser.email,
        subject: 'Your Account Profile Has Been Successfully Completed',
        message: `Dear ${fullName},\n\nYour student account profile on THE IMPERIAL EXPRESS has been completed successfully.\n\nStudent ID: ${savedProfile.studentUid}\nClass: ${currentClass}\nSchool: ${resolvedSchoolName}\n\nYou now have full access to your Student Dashboard.\nWebsite: https://theimperialexpress.com`,
      }).catch(() => {});

      const newToken = await signSessionToken(
        {
          userId: dbUser.id,
          email: dbUser.email,
          name: fullName,
          role: 'STUDENT' as UserRole,
          schoolId: validSchoolId,
          studentId: savedProfile.id,
          profileStatus: 'COMPLETED',
          dashboardAccessStatus: 'ACTIVE',
          verificationStatus: 'NOT_REQUIRED',
          sessionVersion: dbUser.sessionVersion,
        },
        SESSION_TTL_JWT
      );

      const res = NextResponse.json({
        success: true,
        profileStatus: 'COMPLETED',
        dashboardAccessStatus: 'ACTIVE',
        verificationStatus: 'NOT_REQUIRED',
        message: 'Your Student Profile Has Been Successfully Completed! Welcome to THE IMPERIAL EXPRESS Student Portal.',
        studentUid: savedProfile.studentUid,
        redirectTo: '/student',
      });
      return attachSessionCookie(res, newToken, SESSION_TTL_SECONDS);
    }

    // SCHOOL ACCOUNT PROFILE COMPLETION
    const schoolName = String(body.schoolName || '').trim();
    const udiseCode = String(body.udiseCode || '').trim();
    const registrationCode = String(body.registrationCode || '').trim();
    const schoolCategory = String(body.schoolCategory || '').trim();
    const managementType = String(body.managementType || '').trim();
    const schoolBoard = String(body.schoolBoard || '').trim();
    const affiliationNumber = String(body.affiliationNumber || '').trim() || null;
    const yearEstablished = Number(body.yearEstablished || 0);
    const schoolAddress = String(body.schoolAddress || '').trim();
    const state = String(body.state || '').trim();
    const district = String(body.district || '').trim();
    const block = String(body.block || '').trim();
    const city = String(body.city || district || '').trim();
    const pinCode = String(body.pinCode || '').trim();
    const schoolEmail = String(body.schoolEmail || dbUser.email).trim().toLowerCase();
    const schoolContactNumber = String(body.schoolContactNumber || '').trim();
    const principalName = String(body.principalName || '').trim();
    const principalContact = String(body.principalContact || '').trim();
    const coordinatorName = String(body.coordinatorName || dbUser.name).trim();
    const coordinatorEmail = String(body.coordinatorEmail || dbUser.email).trim().toLowerCase();
    const coordinatorContact = String(body.coordinatorContact || '').trim();
    const logoDataUri = String(body.logoDataUri || '').trim();
    const photos: Record<string, string> = body.photos && typeof body.photos === 'object' ? body.photos : {};
    const documents: Record<string, { fileName?: string; dataUri?: string }> =
      body.documents && typeof body.documents === 'object' ? body.documents : {};

    if (schoolName.length < 3) return NextResponse.json({ error: 'Official School Name is required.' }, { status: 400 });
    if (!isValidUdiseCode(udiseCode)) return NextResponse.json({ error: 'Enter a valid 11-digit UDISE Code.' }, { status: 400 });
    const dupUdise = await prisma.school.findFirst({
      where: { udiseCode, ...(dbUser.school ? { id: { not: dbUser.school.id } } : {}) },
      select: { id: true },
    });
    if (dupUdise) {
      return NextResponse.json({ error: 'A school with this UDISE Code is already registered.' }, { status: 409 });
    }
    if (!registrationCode) return NextResponse.json({ error: 'School Registration / Recognition Code is required.' }, { status: 400 });
    if (!schoolCategory) return NextResponse.json({ error: 'School Category is required.' }, { status: 400 });
    if (!managementType) return NextResponse.json({ error: 'School Management Type is required.' }, { status: 400 });
    if (!schoolBoard) return NextResponse.json({ error: 'School Board is required.' }, { status: 400 });
    if (!yearEstablished || yearEstablished < 1800 || yearEstablished > new Date().getFullYear()) {
      return NextResponse.json({ error: 'Enter a valid Year of Establishment.' }, { status: 400 });
    }
    if (schoolAddress.length < 5) return NextResponse.json({ error: 'Complete School Address is required.' }, { status: 400 });
    if (!state || !district || !block) return NextResponse.json({ error: 'State, District, and Block are required.' }, { status: 400 });
    if (!/^[1-9]\d{5}$/.test(pinCode)) return NextResponse.json({ error: 'Enter a valid 6-digit PIN Code.' }, { status: 400 });
    if (!isValidIndianMobile(schoolContactNumber)) return NextResponse.json({ error: 'Enter a valid 10-digit School Contact Number.' }, { status: 400 });
    if (!principalName || !isValidIndianMobile(principalContact)) {
      return NextResponse.json({ error: 'Principal Name and valid 10-digit Contact Number are required.' }, { status: 400 });
    }
    if (!coordinatorName || !coordinatorEmail.includes('@') || !isValidIndianMobile(coordinatorContact)) {
      return NextResponse.json({ error: 'Authorised Coordinator details are required.' }, { status: 400 });
    }

    const decodedLogo = decodeBinaryDataUri(logoDataUri, false);
    if (!decodedLogo || decodedLogo.buffer.length > MAX_SCHOOL_LOGO_BYTES) {
      return NextResponse.json({ error: 'Valid Official School Logo (PNG/JPG/WEBP, max 3 MB) is mandatory.' }, { status: 400 });
    }

    for (const reqKey of REQUIRED_PHOTO_KEYS) {
      const slot = SCHOOL_PHOTO_SLOTS.find((s) => s.key === reqKey);
      if (!decodeBinaryDataUri(photos[reqKey], false)) {
        return NextResponse.json({ error: `Mandatory school photograph missing or invalid: ${slot?.label || reqKey}.` }, { status: 400 });
      }
    }
    for (const reqKey of REQUIRED_DOC_KEYS) {
      const slot = SCHOOL_DOC_SLOTS.find((s) => s.key === reqKey);
      if (!decodeBinaryDataUri(documents[reqKey]?.dataUri, true)) {
        return NextResponse.json({ error: `Mandatory verification document missing or invalid: ${slot?.label || reqKey}.` }, { status: 400 });
      }
    }

    const schoolCode = dbUser.school?.schoolCode || `IE-SCH-${year}-${crypto.randomInt(100000, 999999)}`;
    const logoSha = crypto.createHash('sha256').update(decodedLogo.buffer).digest('hex');

    const savedSchool = dbUser.school
      ? await prisma.school.update({
          where: { id: dbUser.school.id },
          data: {
            schoolName,
            udiseCode,
            registrationCode,
            schoolCategory,
            managementType,
            schoolBoard,
            affiliationNumber,
            yearEstablished,
            schoolAddress,
            city,
            district,
            block,
            state,
            pinCode,
            schoolEmail,
            schoolContactNumber: normalizeMobile(schoolContactNumber),
            principalName,
            principalContact: normalizeMobile(principalContact),
            coordinatorName,
            coordinatorEmail,
            coordinatorContact: normalizeMobile(coordinatorContact),
            logoData: logoDataUri,
            logoMimeType: decodedLogo.mime,
            logoSizeBytes: decodedLogo.buffer.length,
            logoStatus: 'PENDING',
            logoUploadedAt: new Date(),
            logoVersion: { increment: 1 },
          },
        })
      : await prisma.school.create({
          data: {
            userId: dbUser.id,
            schoolCode,
            schoolName,
            udiseCode,
            registrationCode,
            schoolCategory,
            managementType,
            schoolBoard,
            affiliationNumber,
            yearEstablished,
            schoolAddress,
            city,
            district,
            block,
            state,
            pinCode,
            schoolEmail,
            schoolContactNumber: normalizeMobile(schoolContactNumber),
            principalName,
            principalContact: normalizeMobile(principalContact),
            coordinatorName,
            coordinatorEmail,
            coordinatorContact: normalizeMobile(coordinatorContact),
            status: 'PENDING',
            logoData: logoDataUri,
            logoMimeType: decodedLogo.mime,
            logoSizeBytes: decodedLogo.buffer.length,
            logoStatus: 'PENDING',
            logoUploadedAt: new Date(),
            logoVersion: 1,
          },
        });

    await prisma.schoolLogoHistory.create({
      data: {
        schoolId: savedSchool.id,
        version: savedSchool.logoVersion || 1,
        logoData: logoDataUri,
        mimeType: decodedLogo.mime,
        sizeBytes: decodedLogo.buffer.length,
        sha256: logoSha,
        status: 'UPLOADED',
        actorId: dbUser.id,
        actorName: coordinatorName,
      },
    });

    for (const slot of SCHOOL_PHOTO_SLOTS) {
      const dec = decodeBinaryDataUri(photos[slot.key], false);
      if (dec) {
        await prisma.schoolPhoto.upsert({
          where: { schoolId_category: { schoolId: savedSchool.id, category: slot.key } },
          create: {
            schoolId: savedSchool.id,
            category: slot.key,
            label: slot.label,
            fileData: photos[slot.key],
            mimeType: dec.mime,
            sizeBytes: dec.buffer.length,
            status: 'PENDING',
          },
          update: {
            fileData: photos[slot.key],
            mimeType: dec.mime,
            sizeBytes: dec.buffer.length,
            status: 'PENDING',
          },
        });
      }
    }

    for (const slot of SCHOOL_DOC_SLOTS) {
      const d = documents[slot.key];
      const dec = decodeBinaryDataUri(d?.dataUri, true);
      if (dec && d?.dataUri) {
        await prisma.schoolDocument.create({
          data: {
            schoolId: savedSchool.id,
            docType: slot.key,
            label: slot.label,
            fileName: String(d.fileName || `${slot.key}.${dec.mime.includes('pdf') ? 'pdf' : 'jpg'}`).slice(0, 140),
            fileData: d.dataUri,
            mimeType: dec.mime,
            sizeBytes: dec.buffer.length,
            status: 'PENDING',
          },
        });
      }
    }

    await prisma.user.update({
      where: { id: dbUser.id },
      data: {
        name: coordinatorName,
        mobile: normalizeMobile(coordinatorContact),
        role: 'SCHOOL_COORDINATOR',
        selectedAccountType: 'SCHOOL',
        profileStatus: 'COMPLETED',
        dashboardAccessStatus: 'PENDING',
        verificationStatus: 'PENDING',
        accessStatusReason: 'School profile submitted. Waiting for Super Admin document & UDISE verification.',
        profileCompletedAt: new Date(),
      },
    });

    await prisma.policyAcceptance.create({
      data: {
        registrationType: 'SCHOOL',
        accepted: true,
        policyVersion: CURRENT_POLICY_VERSION,
        schoolId: savedSchool.id,
        schoolCode: savedSchool.schoolCode,
        userId: dbUser.id,
        applicantEmail: dbUser.email,
        ipAddress: ip,
        userAgent: ua.slice(0, 300),
      },
    });

    await writeAuditLog({
      userId: dbUser.id,
      targetUserId: dbUser.id,
      targetEmail: dbUser.email,
      action: 'SCHOOL_PROFILE_SUBMITTED',
      entity: 'School',
      entityId: savedSchool.id,
      details: { schoolCode: savedSchool.schoolCode, udiseCode, profileStatus: 'PENDING_VERIFICATION' },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    await sendEmailNotification({
      to: dbUser.email,
      subject: 'Your Account Profile Has Been Successfully Completed',
      message: `Dear ${coordinatorName},\n\nYour institutional profile for ${schoolName} (School ID: ${savedSchool.schoolCode}) has been submitted successfully and is currently pending Super Admin verification.\n\nYou will receive an email confirmation once your school account is approved.\nWebsite: https://theimperialexpress.com`,
    }).catch(() => {});

    const newToken = await signSessionToken(
      {
        userId: dbUser.id,
        email: dbUser.email,
        name: coordinatorName,
        role: 'SCHOOL_COORDINATOR' as UserRole,
        schoolId: savedSchool.id,
        studentId: null,
        profileStatus: 'COMPLETED',
        dashboardAccessStatus: 'PENDING',
        verificationStatus: 'PENDING',
        sessionVersion: dbUser.sessionVersion,
      },
      SESSION_TTL_JWT
    );

    const res = NextResponse.json({
      success: true,
      profileStatus: 'COMPLETED',
      dashboardAccessStatus: 'PENDING',
      verificationStatus: 'PENDING',
      schoolCode: savedSchool.schoolCode,
      redirectTo: '/complete-profile',
    });
    return attachSessionCookie(res, newToken, SESSION_TTL_SECONDS);
  } catch (err) {
    console.error('Complete profile error:', err);
    return NextResponse.json({ error: 'Unable to save profile right now. Please try again.' }, { status: 500 });
  }
}
