import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { isOnlinePaymentEnabled, ONLINE_PAYMENT_COMING_SOON_MESSAGE } from '@/lib/online-payment-config';
import prisma from '@/lib/prisma';
import { requireAuth, hashPassword, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { parseSpreadsheetBuffer, buildXlsxBuffer } from '@/lib/excel';
import { buildMultiSheetXlsx } from '@/lib/xlsx-builder';
import { generateOrderRef, generateRegNumber, randomToken, safeJsonParse } from '@/lib/utils';
import { checkExaminationRegistrationOpen } from '@/lib/activity-scheduler';
import {
  buildPlaceholderStudentEmail,
  createStudentProfileWithAutoId,
  findDuplicateStudent,
  generateUniqueStudentUid,
  isValidIndianMobile10,
  normalizeClassLevel,
  normalizeGender,
  normalizeIndianMobile,
  normalizeStudentName,
  parseStrictDob,
} from '@/lib/student-id';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ROWS_PER_BATCH = 500;

export interface BulkClassifiedRow {
  rowNumber: number;
  category: 'VALID' | 'ERROR' | 'DUPLICATE' | 'INCOMPLETE';
  fullName: string;
  dateOfBirth: string;
  gender: string;
  parentName: string;
  parentMobile: string;
  email: string;
  currentClass: string;
  section: string;
  academicSession: string;
  residentialAddress: string;
  errors: Array<{ column: string; message: string }>;
  existingStudentUid?: string;
}

function pickField(r: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    if (r[k] !== undefined && String(r[k]).trim() !== '') return String(r[k]).trim();
  }
  return '';
}

async function classifyRows(
  rawRows: Array<Record<string, string>>,
  schoolId: string,
  defaultSession: string,
  eligibleClasses: string[],
  examShortTitle: string
): Promise<BulkClassifiedRow[]> {
  const seenKeys = new Set<string>();
  const seenEmails = new Set<string>();
  const classified: BulkClassifiedRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const rowNumber = i + 2; // Excel row index (1-based header row = 1)
    // STRICT RULE: Explicitly ignore any manual student_id / student_uid column!
    const fullName = pickField(r, ['full_name', 'student_name', 'name']);
    const dobRaw = pickField(r, ['date_of_birth', 'dob', 'birth_date']);
    const genderRaw = pickField(r, ['gender', 'sex']);
    const parentName = pickField(r, ['parent_name', 'guardian_name', 'parent_guardian_name', 'father_name']);
    const mobileRaw = pickField(r, ['parent_mobile', 'mobile', 'phone', 'guardian_mobile', 'parent_phone']);
    const emailRaw = pickField(r, ['email', 'student_email', 'parent_email']).toLowerCase();
    const classRaw = pickField(r, ['current_class', 'class', 'grade']);
    const section = pickField(r, ['section']) || 'A';
    const academicSession = pickField(r, ['academic_session', 'session']) || defaultSession;
    const residentialAddress = pickField(r, ['residential_address', 'address']);

    const missing: Array<{ column: string; message: string }> = [];
    const invalid: Array<{ column: string; message: string }> = [];

    if (!fullName) missing.push({ column: 'full_name', message: 'Student Full Name is required.' });
    else if (fullName.length < 2) invalid.push({ column: 'full_name', message: 'Must be at least 2 characters.' });

    const parsedDob = parseStrictDob(dobRaw);
    if (!dobRaw) missing.push({ column: 'date_of_birth', message: 'Date of Birth is required (YYYY-MM-DD).' });
    else if (!parsedDob) invalid.push({ column: 'date_of_birth', message: `Invalid date "${dobRaw}". Use YYYY-MM-DD.` });

    const normGender = normalizeGender(genderRaw);
    if (!genderRaw) missing.push({ column: 'gender', message: 'Gender is required (Male/Female/Other).' });
    else if (!normGender) invalid.push({ column: 'gender', message: `Invalid gender "${genderRaw}". Use Male, Female, or Other.` });

    if (!parentName) missing.push({ column: 'parent_name', message: 'Parent / Guardian Name is required.' });

    const normMobile = normalizeIndianMobile(mobileRaw);
    if (!mobileRaw) missing.push({ column: 'parent_mobile', message: 'Parent Mobile Number is required.' });
    else if (!isValidIndianMobile10(mobileRaw)) {
      invalid.push({ column: 'parent_mobile', message: `Invalid 10-digit Indian mobile "${mobileRaw}".` });
    }

    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      invalid.push({ column: 'email', message: `Invalid email format "${emailRaw}".` });
    }

    const normClass = normalizeClassLevel(classRaw);
    if (!classRaw) missing.push({ column: 'current_class', message: 'Class is required (3 to 12).' });
    else if (!normClass) invalid.push({ column: 'current_class', message: `Invalid class "${classRaw}". Allowed: 3 to 12.` });
    else if (eligibleClasses.length > 0 && !eligibleClasses.includes(normClass)) {
      invalid.push({
        column: 'current_class',
        message: `Class ${normClass} is not eligible for ${examShortTitle}. Eligible classes: ${eligibleClasses.join(', ')}.`,
      });
    }

    let category: BulkClassifiedRow['category'] = 'VALID';
    const errors = [...missing, ...invalid];
    let existingStudentUid: string | undefined;

    if (missing.length > 0) {
      category = 'INCOMPLETE';
    } else if (invalid.length > 0) {
      category = 'ERROR';
    } else {
      // Check in-file duplicates first
      const key = `${normalizeStudentName(fullName)}|${normMobile}`;
      if (seenKeys.has(key) || (emailRaw && seenEmails.has(emailRaw))) {
        category = 'DUPLICATE';
        errors.push({
          column: seenKeys.has(key) ? 'full_name' : 'email',
          message: 'Duplicate row inside uploaded spreadsheet.',
        });
      } else {
        seenKeys.add(key);
        if (emailRaw) seenEmails.add(emailRaw);

        // Check existing database duplicates
        const dbDup = await findDuplicateStudent({
          schoolId,
          fullName,
          parentMobile: normMobile,
          email: emailRaw || null,
        });
        if (dbDup) {
          category = 'DUPLICATE';
          existingStudentUid = dbDup.student.studentUid;
          errors.push({ column: 'full_name', message: dbDup.reason });
        }
      }
    }

    classified.push({
      rowNumber,
      category,
      fullName,
      dateOfBirth: parsedDob ? parsedDob.toISOString().slice(0, 10) : dobRaw,
      gender: normGender || genderRaw,
      parentName,
      parentMobile: normMobile || mobileRaw,
      email: emailRaw,
      currentClass: normClass || classRaw,
      section: section.slice(0, 10),
      academicSession,
      residentialAddress: residentialAddress.slice(0, 300),
      errors,
      existingStudentUid,
    });
  }

  return classified;
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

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
    const contentType = req.headers.get('content-type') || '';

    // Support downloading structured Excel Import Report from JSON payload
    if (contentType.includes('application/json')) {
      const body = await req.json();
      if (body.action === 'export_report') {
        const createdRows = Array.isArray(body.created) ? body.created : [];
        const errorRows = Array.isArray(body.errors) ? body.errors : [];
        const dupRows = Array.isArray(body.duplicates) ? body.duplicates : [];
        const batchRef = String(body.batchRef || 'IMPORT-REPORT').replace(/[^A-Za-z0-9-_]/g, '');

        const buf = await buildMultiSheetXlsx([
          {
            name: 'Registered Students',
            headers: ['Row', 'Student ID (Auto-Generated)', 'Full Name', 'Class', 'Section', 'Parent Mobile', 'Reg Number', 'Payment Status'],
            rows: createdRows.map((c: any) => [c.rowNumber || '', c.studentUid, c.fullName, c.currentClass, c.section, c.parentMobile || '', c.regNumber || '—', c.paymentStatus || 'NOT_REGISTERED']),
          },
          {
            name: 'Errors & Incomplete',
            headers: ['Row', 'Category', 'Full Name', 'Parent Mobile', 'Error Column & Reason'],
            rows: errorRows.map((e: any) => [e.rowNumber || '', e.category || 'ERROR', e.fullName || '', e.parentMobile || '', (e.errors || []).map((x: any) => `${x.column}: ${x.message}`).join(' | ') || e.reason || '']),
          },
          {
            name: 'Duplicates',
            headers: ['Row', 'Full Name', 'Parent Mobile', 'Existing Student ID', 'Reason'],
            rows: dupRows.map((d: any) => [d.rowNumber || '', d.fullName || '', d.parentMobile || '', d.existingStudentUid || 'In-file duplicate', (d.errors || []).map((x: any) => x.message).join(' | ') || d.reason || '']),
          },
        ]);

        return new NextResponse(new Uint8Array(buf), {
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="Bulk-Import-Report-${batchRef}.xlsx"`,
          },
        });
      }
      return NextResponse.json({ error: 'Unsupported JSON action.' }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const examinationId = String(formData.get('examinationId') || '').trim();
    const paymentMode: 'ONLINE' | 'CASH' = String(formData.get('paymentMode') || 'ONLINE') === 'CASH' ? 'CASH' : 'ONLINE';
    const mode = String(formData.get('mode') || 'commit').toLowerCase(); // 'preview' | 'commit'

    // Block Online Payment orders on commit while Coming Soon / Disabled (keep authorised School Cash workflow active!)
    if (mode === 'commit' && paymentMode === 'ONLINE' && !(await isOnlinePaymentEnabled())) {
      return NextResponse.json(
        {
          error: `${ONLINE_PAYMENT_COMING_SOON_MESSAGE} Please select Cash Payment (School Authorised Receipt) to continue.`,
          title: 'Online Payment – Coming Soon',
          code: 'ONLINE_PAYMENT_COMING_SOON',
        },
        { status: 503 }
      );
    }

    if (!file) {
      return NextResponse.json({ error: 'Upload an Excel (.xlsx) or CSV (.csv) student spreadsheet.' }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'Uploaded file exceeds the 5 MB limit.' }, { status: 400 });
    }
    const lowerName = (file.name || '').toLowerCase();
    if (!/\.(xlsx|csv|xls)$/.test(lowerName)) {
      return NextResponse.json({ error: 'Only .xlsx and .csv files are accepted.' }, { status: 400 });
    }

    // MANDATORY EXAMINATION SELECTION & LIVE OPEN CHECK (non-negotiable!)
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
      return NextResponse.json(
        { error: regWin.message, code: `REGISTRATION_${regWin.state}` },
        { status: 403 }
      );
    }
    const authoritativeFee = Number(exam.fee || 0);
    if (!Number.isFinite(authoritativeFee) || authoritativeFee <= 0) {
      return NextResponse.json({ error: 'Applicable examination fee is not configured yet. Please contact Super Admin.' }, { status: 400 });
    }
    const eligibleClasses = safeJsonParse<string[]>(exam.eligibleClasses, []).map(String);

    const buffer = Buffer.from(await file.arrayBuffer());
    const rawRows = await parseSpreadsheetBuffer(buffer);
    if (rawRows.length === 0) {
      return NextResponse.json({ error: 'The uploaded spreadsheet contains no student rows.' }, { status: 400 });
    }
    if (rawRows.length > MAX_ROWS_PER_BATCH) {
      return NextResponse.json({ error: `Maximum ${MAX_ROWS_PER_BATCH} students per bulk upload batch.` }, { status: 400 });
    }

    const activeSessionRow = await prisma.academicSession.findFirst({ where: { isActive: true }, orderBy: { startDate: 'desc' } });
    const defaultSession = exam?.academicSession || activeSessionRow?.name || '2026-27';

    const classified = await classifyRows(rawRows, school.id, defaultSession, eligibleClasses, exam.shortTitle || exam.title);
    const validRows = classified.filter((r) => r.category === 'VALID');
    const errorRows = classified.filter((r) => r.category === 'ERROR');
    const incompleteRows = classified.filter((r) => r.category === 'INCOMPLETE');
    const duplicateRows = classified.filter((r) => r.category === 'DUPLICATE');

    const classCounts = new Map<string, number>();
    for (const r of validRows) {
      classCounts.set(r.currentClass, (classCounts.get(r.currentClass) || 0) + 1);
    }
    const classBreakdown = Array.from(classCounts.entries())
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([classLevel, count]) => ({ classLevel, count, unitFee: authoritativeFee, subtotal: count * authoritativeFee }));

    const summary = {
      total: classified.length,
      valid: validRows.length,
      errors: errorRows.length,
      incomplete: incompleteRows.length,
      duplicates: duplicateRows.length,
    };

    // DRY-RUN PREVIEW (writes zero database records!)
    if (mode === 'preview') {
      return NextResponse.json({
        success: true,
        mode: 'preview',
        summary,
        estimatedFee: validRows.length * authoritativeFee,
        unitFee: authoritativeFee,
        classBreakdown,
        examination: {
          id: exam.id,
          shortTitle: exam.shortTitle,
          title: exam.title,
          fee: authoritativeFee,
          academicSession: exam.academicSession,
          eligibleClassesList: eligibleClasses,
        },
        rows: classified,
      });
    }

    // COMMIT: Process ONLY valid non-duplicate rows with central automatic Student IDs!
    const batchRef = `BATCH-${school.schoolCode.slice(-5)}-${randomToken(5)}`;
    const created: Array<{
      rowNumber: number;
      studentUid: string;
      fullName: string;
      currentClass: string;
      section: string;
      parentMobile: string;
      regNumber: string | null;
      paymentStatus: string;
    }> = [];
    const failed: Array<{ rowNumber: number; fullName: string; parentMobile: string; reason: string; raw: BulkClassifiedRow }> = [];

    for (const row of validRows) {
      try {
        const parsedDob = parseStrictDob(row.dateOfBirth);
        const randomPassword = crypto.randomBytes(32).toString('hex');
        const preUid = await generateUniqueStudentUid();
        const accountEmail = row.email || buildPlaceholderStudentEmail(preUid);

        let user = row.email ? await prisma.user.findUnique({ where: { email: row.email }, include: { studentProfile: true } }) : null;
        if (!user) {
          user = await prisma.user.create({
            data: {
              email: accountEmail,
              mobile: row.parentMobile,
              passwordHash: await hashPassword(randomPassword),
              name: row.fullName,
              role: 'STUDENT',
              isActive: true,
              emailVerified: false,
              profileStatus: 'IN_PROGRESS',
              dashboardAccessStatus: 'PENDING',
              verificationStatus: 'NOT_REQUIRED',
              selectedAccountType: 'STUDENT',
              accessStatusReason: `Imported via school bulk batch ${batchRef}. Student portal activation requires profile completion & photo upload.`,
            },
            include: { studentProfile: true },
          });
        }

        if (user.studentProfile) {
          failed.push({
            rowNumber: row.rowNumber,
            fullName: row.fullName,
            parentMobile: row.parentMobile,
            reason: `Account already linked to ${user.studentProfile.studentUid}.`,
            raw: row,
          });
          continue;
        }

        const student = await createStudentProfileWithAutoId({
          userId: user.id,
          schoolId: school.id,
          fullName: row.fullName,
          dateOfBirth: parsedDob,
          gender: row.gender,
          parentName: row.parentName,
          parentMobile: row.parentMobile,
          currentClass: row.currentClass,
          section: row.section || 'A',
          academicSession: row.academicSession || defaultSession,
          schoolName: school.schoolName,
          board: school.schoolBoard,
          schoolAddress: row.residentialAddress || school.schoolAddress,
          city: school.city,
          district: school.district,
          state: school.state,
          pinCode: school.pinCode,
          parentConsentGiven: true,
        });

        const reg = await prisma.registration.create({
          data: {
            regNumber: generateRegNumber(exam.code, row.currentClass),
            studentId: student.id,
            examinationId: exam.id,
            schoolId: school.id,
            classLevel: row.currentClass,
            section: row.section || 'A',
            academicSession: exam.academicSession,
            mode: 'SCHOOL_BULK',
            batchRef,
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
        const regNumber = reg.regNumber;

        created.push({
          rowNumber: row.rowNumber,
          studentUid: student.studentUid,
          fullName: student.fullName,
          currentClass: student.currentClass,
          section: student.section || 'A',
          parentMobile: student.parentMobile,
          regNumber,
          paymentStatus: 'UNPAID',
        });
      } catch (rowErr) {
        failed.push({
          rowNumber: row.rowNumber,
          fullName: row.fullName,
          parentMobile: row.parentMobile,
          reason: rowErr instanceof Error ? rowErr.message.split('\n')[0] : 'Database write error',
          raw: row,
        });
      }
    }

    // Never auto-mark bulk uploads as PAID! Always create pending consolidated payment order.
    let paymentOrder = null;
    if (created.length > 0) {
      paymentOrder = await prisma.payment.create({
        data: {
          orderRef: generateOrderRef(),
          schoolId: school.id,
          schoolCode: school.schoolCode,
          batchRef,
          payerName: school.schoolName,
          payerEmail: school.schoolEmail,
          amount: created.length * authoritativeFee,
          currency: 'INR',
          gateway: paymentMode === 'CASH' ? 'CASH' : process.env.RAZORPAY_KEY_ID ? 'RAZORPAY' : 'SANDBOX',
          paymentMode,
          registrationSource: 'SCHOOL_BULK',
          status: 'CREATED',
        },
      });
    }

    await writeAuditLog({
      userId: session.userId,
      action: 'SCHOOL_BULK_REGISTRATION',
      entity: 'Registration',
      details: {
        batchRef,
        schoolId: school.id,
        schoolCode: school.schoolCode,
        fileName: file.name,
        total: classified.length,
        createdCount: created.length,
        failedCount: failed.length,
        duplicateCount: duplicateRows.length,
        invalidCount: errorRows.length + incompleteRows.length,
        examinationId: exam?.id || null,
        paymentMode: exam ? paymentMode : null,
      },
      status: 'SUCCESS',
      ipAddress: ip,
      userAgent: ua,
    });

    return NextResponse.json({
      success: true,
      mode: 'commit',
      batchRef,
      createdCount: created.length,
      skippedCount: duplicateRows.length + errorRows.length + incompleteRows.length + failed.length,
      summary: {
        total: classified.length,
        created: created.length,
        failed: failed.length,
        duplicates: duplicateRows.length,
        errors: errorRows.length,
        incomplete: incompleteRows.length,
      },
      created,
      failed,
      duplicates: duplicateRows,
      invalid: [...errorRows, ...incompleteRows],
      paymentOrder,
    });
  } catch (err) {
    console.error('Bulk register error:', err);
    return NextResponse.json({ error: 'Failed to process spreadsheet upload.' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { session, errorResponse } = await requireAuth(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (errorResponse) return errorResponse;

  const sp = new URL(req.url).searchParams;
  if (sp.get('view') === 'batches' && ['SUPER_ADMIN', 'ADMIN'].includes(session.role)) {
    const logs = await prisma.auditLog.findMany({
      where: { action: 'SCHOOL_BULK_REGISTRATION' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ batches: logs });
  }

  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });
  if (!school) return NextResponse.json({ error: 'School not found' }, { status: 404 });
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Only Super Admin approved schools can export student lists.' }, { status: 403 });
  }

  const students = await prisma.studentProfile.findMany({
    where: { schoolId: school.id },
    include: {
      user: { select: { email: true, profileStatus: true, dashboardAccessStatus: true } },
      registrations: { select: { regNumber: true, mode: true, batchRef: true, status: true, paymentStatus: true }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
  });

  const buf = await buildXlsxBuffer(
    'School Students',
    ['Student ID', 'Full Name', 'Email', 'Class', 'Section', 'Parent Name', 'Parent Mobile', 'Session', 'Profile Status', 'Latest Reg No', 'Mode', 'Payment Status'],
    students.map((s) => [
      s.studentUid,
      s.fullName,
      s.user.email.endsWith('@student.theimperialexpress.com') ? '' : s.user.email,
      s.currentClass,
      s.section,
      s.parentName,
      s.parentMobile,
      s.academicSession,
      s.user.profileStatus,
      s.registrations[0]?.regNumber || '',
      s.registrations[0]?.mode || '',
      s.registrations[0]?.paymentStatus || 'UNPAID',
    ])
  );
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Students-${school.schoolCode}.xlsx"`,
    },
  });
}
