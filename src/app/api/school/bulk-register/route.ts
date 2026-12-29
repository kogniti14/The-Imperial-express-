import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, hashPassword, writeAuditLog } from '@/lib/auth';
import { parseSpreadsheetBuffer, buildXlsxBuffer } from '@/lib/excel';
import { generateOrderRef, generateRegNumber, generateStudentUid, randomToken } from '@/lib/utils';
import { checkExaminationRegistrationOpen } from '@/lib/activity-scheduler';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const bulkSetting = await prisma.systemSetting.findUnique({ where: { key: 'allow_school_bulk_registration' } });
  if (bulkSetting?.value === 'false') {
    return NextResponse.json({ error: 'School bulk registration is currently disabled by the administrator.' }, { status: 403 });
  }

  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });

  if (!school) return NextResponse.json({ error: 'School account not found.' }, { status: 404 });
  if (school.status !== 'APPROVED' && session.role === 'SCHOOL_COORDINATOR') {
    return NextResponse.json({ error: 'Only approved schools may perform bulk registration.' }, { status: 403 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const examinationId = String(formData.get('examinationId') || '');

    if (!file || !examinationId) {
      return NextResponse.json({ error: 'Select an examination and upload a CSV/XLSX student sheet.' }, { status: 400 });
    }

    const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
    if (!exam) return NextResponse.json({ error: 'Selected examination not found.' }, { status: 404 });

    const regWin = await checkExaminationRegistrationOpen(exam.id);
    if (!regWin.isOpen && session.role !== 'SUPER_ADMIN') {
      return NextResponse.json(
        { error: regWin.message, code: `REGISTRATION_${regWin.state}` },
        { status: 403 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const rows = await parseSpreadsheetBuffer(buffer);
    if (rows.length === 0) {
      return NextResponse.json({ error: 'The uploaded spreadsheet contains no student rows.' }, { status: 400 });
    }
    if (rows.length > 500) {
      return NextResponse.json({ error: 'Maximum 500 students per bulk upload batch.' }, { status: 400 });
    }

    const batchRef = `BATCH-${school.schoolCode.slice(-5)}-${randomToken(5)}`;
    const defaultPwHash = await hashPassword('Student@123');
    const created: Array<{ name: string; regNumber: string; classLevel: string }> = [];
    const skipped: Array<{ row: number; reason: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const fullName = r.full_name || r.name || r.student_name || '';
      const email = (r.email || r.student_email || '').toLowerCase();
      const parentName = r.parent_name || r.guardian_name || 'Parent/Guardian';
      const parentMobile = (r.parent_mobile || r.mobile || '').replace(/\D/g, '').slice(-10);
      const classLevel = (r.current_class || r.class || '').replace(/[^0-9]/g, '');
      const section = r.section || 'A';
      const gender = r.gender || 'Prefer not to say';
      const dob = r.date_of_birth || r.dob || '';

      if (!fullName || !email || !classLevel) {
        skipped.push({ row: i + 2, reason: 'Missing required full_name, email, or current_class.' });
        continue;
      }

      let user = await prisma.user.findUnique({ where: { email }, include: { studentProfile: true } });
      if (!user) {
        user = await prisma.user.create({
          data: {
            email,
            mobile: parentMobile || null,
            passwordHash: defaultPwHash,
            name: fullName,
            role: 'STUDENT',
          },
          include: { studentProfile: true },
        });
      }

      let student = user.studentProfile;
      if (!student) {
        student = await prisma.studentProfile.create({
          data: {
            userId: user.id,
            studentUid: generateStudentUid(),
            schoolId: school.id,
            fullName,
            dateOfBirth: dob ? new Date(dob) : null,
            gender,
            parentName,
            parentMobile: parentMobile || school.schoolContactNumber,
            currentClass: classLevel,
            section,
            academicSession: exam.academicSession,
            schoolName: school.schoolName,
            board: school.schoolBoard,
            schoolAddress: school.schoolAddress,
            city: school.city,
            district: school.district,
            state: school.state,
            pinCode: school.pinCode,
            parentConsentGiven: true,
          },
        });
      }

      const dup = await prisma.registration.findFirst({
        where: {
          studentId: student.id,
          examinationId: exam.id,
          academicSession: exam.academicSession,
        },
      });
      if (dup) {
        skipped.push({ row: i + 2, reason: `${fullName} already registered (${dup.regNumber}).` });
        continue;
      }

      const reg = await prisma.registration.create({
        data: {
          regNumber: generateRegNumber(exam.code, classLevel),
          studentId: student.id,
          examinationId: exam.id,
          schoolId: school.id,
          classLevel,
          section,
          academicSession: exam.academicSession,
          mode: 'SCHOOL_BULK',
          batchRef,
          baseFee: exam.fee,
          discountAmount: 0,
          finalFee: exam.fee,
          status: 'PENDING_PAYMENT',
          paymentStatus: 'UNPAID',
        },
      });

      created.push({ name: fullName, regNumber: reg.regNumber, classLevel });
    }

    let paymentOrder = null;
    if (created.length > 0) {
      const totalAmount = created.length * exam.fee;
      paymentOrder = await prisma.payment.create({
        data: {
          orderRef: generateOrderRef(),
          schoolId: school.id,
          schoolCode: school.schoolCode,
          batchRef,
          payerName: school.schoolName,
          payerEmail: school.schoolEmail,
          amount: totalAmount,
          currency: 'INR',
          gateway: process.env.RAZORPAY_KEY_ID ? 'RAZORPAY' : 'SANDBOX',
          paymentMode: 'ONLINE',
          registrationSource: 'SCHOOL_BULK',
          status: 'CREATED',
        },
      });
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_BULK_REGISTRATION',
      entity: 'Registration',
      details: { batchRef, schoolCode: school.schoolCode, createdCount: created.length, skippedCount: skipped.length },
    });

    return NextResponse.json({
      success: true,
      batchRef,
      createdCount: created.length,
      skippedCount: skipped.length,
      created,
      skipped,
      paymentOrder,
    });
  } catch (err) {
    console.error('Bulk register error:', err);
    return NextResponse.json({ error: 'Failed to process spreadsheet upload.' }, { status: 500 });
  }
}

export async function GET() {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;
  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });
  if (!school) return NextResponse.json({ error: 'School not found' }, { status: 404 });
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Only Super Admin approved schools can export student lists.' }, { status: 403 });
  }

  const students = await prisma.studentProfile.findMany({
    where: { schoolId: school.id },
    include: { user: { select: { email: true } } },
    orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
  });

  const buf = await buildXlsxBuffer(
    'School Students',
    ['Student UID', 'Full Name', 'Email', 'Class', 'Section', 'Parent Name', 'Parent Mobile'],
    students.map((s) => [s.studentUid, s.fullName, s.user.email, s.currentClass, s.section, s.parentName, s.parentMobile])
  );
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Students-${school.schoolCode}.xlsx"`,
    },
  });
}
