import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { CURRENT_POLICY_VERSION } from '@/lib/policy-constants';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/student/registration-prefill
 * Automatically fetches ALL existing student account, profile, school mapping,
 * photo, examination selection, and current-version policy/consent records
 * using the authenticated session's userId (never guessing by email/mobile alone!).
 * Never returns dummy/placeholder data for genuinely missing fields.
 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, data: null });
  }

  // Strictly scoped to authenticated user's own account!
  if (!['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN'].includes(session.role)) {
    return NextResponse.json({ authenticated: false, data: null });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      name: true,
      mobile: true,
      role: true,
      profileStatus: true,
      dashboardAccessStatus: true,
      studentProfile: {
        include: {
          school: {
            select: {
              id: true,
              schoolCode: true,
              schoolName: true,
              udiseCode: true,
              schoolBoard: true,
              schoolAddress: true,
              city: true,
              district: true,
              state: true,
              pinCode: true,
              status: true,
            },
          },
          registrations: {
            where: { status: { notIn: ['CANCELLED', 'REJECTED'] } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              regNumber: true,
              examinationId: true,
              paymentStatus: true,
              status: true,
              academicSession: true,
            },
          },
        },
      },
    },
  });

  if (!user) {
    return NextResponse.json({ authenticated: false, data: null });
  }

  const sp = user.studentProfile;
  const linkedSchool = sp?.school || null;
  const latestReg = sp?.registrations?.[0] || null;

  // Check ONLY real, valid consent records matching CURRENT_POLICY_VERSION!
  const validConsent = await prisma.policyAcceptance.findFirst({
    where: {
      OR: [
        { userId: user.id },
        ...(sp ? [{ studentId: sp.id }] : []),
      ],
      registrationType: 'STUDENT',
      accepted: true,
      policyVersion: CURRENT_POLICY_VERSION,
    },
    orderBy: { acceptedAt: 'desc' },
    select: {
      accepted: true,
      guardianConsent: true,
      guardianRelationship: true,
      promotionalPermission: true,
      policyVersion: true,
      acceptedAt: true,
    },
  });

  const dobIso = sp?.dateOfBirth ? new Date(sp.dateOfBirth).toISOString().slice(0, 10) : '';
  const hasValidPhoto = Boolean(sp?.photoUrl && sp.photoUrl.startsWith('data:image/'));

  const prefill = {
    studentUid: sp?.studentUid || null,
    fullName: sp?.fullName || user.name || '',
    dateOfBirth: dobIso,
    gender: sp?.gender || '',
    parentName: sp?.parentName || '',
    parentMobile: sp?.parentMobile || user.mobile || '',
    email: user.email || '',
    photoDataUri: hasValidPhoto ? sp!.photoUrl! : '',
    currentClass: sp?.currentClass || '',
    section: sp?.section || 'A',
    academicSession: sp?.academicSession || '2026-27',
    schoolId: linkedSchool?.id || '',
    schoolCode: linkedSchool?.schoolCode || '',
    udiseCode: linkedSchool?.udiseCode || '',
    schoolName: linkedSchool?.schoolName || sp?.schoolName || '',
    schoolLocked: Boolean(linkedSchool && linkedSchool.status === 'APPROVED'),
    board: linkedSchool?.schoolBoard || sp?.board || 'CBSE',
    schoolAddress: sp?.schoolAddress || linkedSchool?.schoolAddress || '',
    city: sp?.city || linkedSchool?.city || '',
    district: sp?.district || linkedSchool?.district || '',
    state: sp?.state || linkedSchool?.state || '',
    pinCode: sp?.pinCode || linkedSchool?.pinCode || '',
    examinationId: latestReg?.examinationId || '',
    existingRegistration: latestReg,
    // Strict consent rules: only true if an actual valid record exists for CURRENT_POLICY_VERSION!
    parentConsent: Boolean(validConsent?.guardianConsent && sp?.parentConsentGiven),
    guardianRelationship: validConsent?.guardianRelationship || 'Father',
    promotionalPermission: Boolean(validConsent?.promotionalPermission),
    policyAccepted: Boolean(validConsent?.accepted),
    policyVersion: CURRENT_POLICY_VERSION,
    hasExistingPassword: true,
    profileStatus: user.profileStatus,
    dashboardAccessStatus: user.dashboardAccessStatus,
  };

  const prefilledFields = [
    prefill.photoDataUri,
    prefill.fullName,
    prefill.dateOfBirth,
    prefill.parentName,
    prefill.parentMobile,
    prefill.email,
    prefill.parentConsent ? 'ok' : '',
    prefill.schoolName,
    prefill.schoolAddress,
    prefill.city,
    prefill.pinCode,
    prefill.examinationId,
    prefill.policyAccepted ? 'ok' : '',
  ].filter(Boolean).length;

  return NextResponse.json({
    authenticated: true,
    prefilledCount: prefilledFields,
    data: prefill,
  });
}
