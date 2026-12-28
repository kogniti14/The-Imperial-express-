import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { recalculateRanksForExamination } from '@/lib/ranking';
import { generateCertificateNumber, generateVerificationCode } from '@/lib/utils';
import { assertDualBrandingReadyForIssuance } from '@/lib/school-branding';
import {
  dispatchResultPublishedEmails,
  dispatchSchoolCertificateEmails,
} from '@/lib/exam-workflow-emails';

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] as const;

function computeGrade(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 35) return 'D';
  return 'F';
}

function computePassStatus(pct: number): string {
  if (pct >= 85) return 'DISTINCTION';
  if (pct >= 75) return 'MERIT';
  if (pct >= 35) return 'PASS';
  return 'FAIL';
}

export async function GET(req: Request) {
  const { session, errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const examinationId = url.searchParams.get('examinationId') || undefined;
  const schoolId = url.searchParams.get('schoolId') || undefined;
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();

  const [exams, schools, regs, certs, notifySetting] = await Promise.all([
    prisma.examination.findMany({ orderBy: { examDate: 'asc' } }),
    prisma.school.findMany({ select: { id: true, schoolCode: true, schoolName: true }, orderBy: { schoolName: 'asc' } }),
    prisma.registration.findMany({
      where: {
        status: { notIn: ['CANCELLED', 'REJECTED'] },
        ...(examinationId ? { examinationId } : {}),
        ...(schoolId ? { OR: [{ schoolId }, { student: { schoolId } }] } : {}),
      },
      include: {
        student: { select: { id: true, studentUid: true, fullName: true, schoolName: true, schoolId: true, currentClass: true } },
        examination: { select: { id: true, shortTitle: true, title: true, totalMarks: true } },
        admitCard: { select: { rollNumber: true } },
        result: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 600,
    }),
    prisma.certificate.findMany({
      where: {
        ...(examinationId ? { examinationId } : {}),
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        school: { select: { schoolCode: true, schoolName: true } },
        student: { select: { studentUid: true, fullName: true } },
      },
      orderBy: { issueDate: 'desc' },
      take: 400,
    }),
    prisma.systemSetting.findUnique({ where: { key: 'notify_students_on_result_publish' } }).catch(() => null),
  ]);

  let notEntered = 0;
  let draftSaved = 0;
  let verified = 0;
  let reportCardsGenerated = 0;
  let published = 0;
  const invalidStudents: Array<{ regNumber: string; studentName: string; studentUid: string; reason: string }> = [];

  const rows = regs.map((r) => {
    const res = r.result;
    let stage: 'NOT_ENTERED' | 'DRAFT' | 'SAVED_UNPUBLISHED' | 'VERIFIED' | 'PUBLISHED' = 'NOT_ENTERED';
    if (res) {
      if (res.published) stage = 'PUBLISHED';
      else if (res.workflowStatus === 'VERIFIED') stage = 'VERIFIED';
      else if (res.workflowStatus === 'DRAFT') stage = 'DRAFT';
      else stage = 'SAVED_UNPUBLISHED';

      if (res.reportCardGenerated) reportCardsGenerated += 1;
      if (res.marksObtained < 0 || res.marksObtained > res.totalMarks) {
        invalidStudents.push({
          regNumber: r.regNumber,
          studentName: r.student.fullName,
          studentUid: r.student.studentUid,
          reason: `Marks (${res.marksObtained}) out of valid range 0–${res.totalMarks}.`,
        });
      }
    }
    if (stage === 'NOT_ENTERED') notEntered += 1;
    else if (stage === 'DRAFT' || stage === 'SAVED_UNPUBLISHED') draftSaved += 1;
    else if (stage === 'VERIFIED') verified += 1;
    else if (stage === 'PUBLISHED') published += 1;

    return {
      registrationId: r.id,
      regNumber: r.regNumber,
      rollNumber: r.admitCard?.rollNumber || res?.rollNumber || null,
      student: r.student,
      examination: r.examination,
      classLevel: r.classLevel,
      stage,
      result: res,
    };
  });

  const filteredRows = q
    ? rows.filter((row) =>
        `${row.student.studentUid} ${row.student.fullName} ${row.student.schoolName} ${row.regNumber} ${row.rollNumber || ''} ${row.examination.shortTitle}`
          .toLowerCase()
          .includes(q)
      )
    : rows;

  const missingList = rows
    .filter((r) => r.stage === 'NOT_ENTERED')
    .map((r) => ({
      regNumber: r.regNumber,
      studentName: r.student.fullName,
      studentUid: r.student.studentUid,
      reason: 'Marks not entered yet.',
    }));

  return NextResponse.json({
    role: session.role,
    exams,
    schools,
    studentResultEmailEnabled: notifySetting?.value === 'true',
    rows: filteredRows,
    certificates: certs,
    summary: {
      totalRegistered: regs.length,
      notEntered,
      marksEntered: regs.length - notEntered,
      draftSaved,
      verified,
      reportCardsGenerated,
      published,
      eligibleForPublication: verified + draftSaved,
      invalidCount: invalidStudents.length,
      invalidStudents,
      missingCount: missingList.length,
      missingStudents: missingList.slice(0, 30),
      certTotal: certs.length,
      certIssued: certs.filter((c) => !c.revoked).length,
      certReissued: certs.filter((c) => Boolean(c.reissuedFromId)).length,
      certSchoolEmailPending: certs.filter((c) => !c.revoked && c.schoolEmailStatus !== 'SENT').length,
    },
  });
}

const saveMarksSchema = z.object({
  action: z.literal('save_marks'),
  registrationId: z.string().min(1),
  marksObtained: z.number().min(0),
  totalMarks: z.number().positive(),
  subjectBreakdown: z.record(z.string(), z.number().min(0)).optional(),
  workflowStatus: z.enum(['DRAFT', 'SAVED_UNPUBLISHED', 'VERIFIED']).optional(),
  reason: z.string().max(400).optional(),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();

    // 1. SAVE INDIVIDUAL STUDENT MARKS — STRICTLY DRAFT / UNPUBLISHED!
    if (body?.action === 'save_marks') {
      const parsed = saveMarksSchema.safeParse({
        ...body,
        marksObtained: Number(body.marksObtained),
        totalMarks: Number(body.totalMarks),
      });
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid marks.' }, { status: 400 });
      }
      const d = parsed.data;
      if (d.marksObtained > d.totalMarks) {
        return NextResponse.json(
          { error: `Marks obtained (${d.marksObtained}) cannot exceed maximum marks (${d.totalMarks}).` },
          { status: 400 }
        );
      }

      const reg = await prisma.registration.findUnique({
        where: { id: d.registrationId },
        include: {
          student: { select: { id: true, studentUid: true, schoolId: true, fullName: true } },
          examination: { select: { id: true, totalMarks: true } },
          admitCard: { select: { rollNumber: true } },
          result: true,
        },
      });
      if (!reg) return NextResponse.json({ error: 'Registration not found.' }, { status: 404 });

      // Prevent silently overwriting already-published results!
      if (reg.result?.published) {
        return NextResponse.json(
          { error: 'This result is already published. Use an authorized revised-result correction workflow instead of silently overwriting.' },
          { status: 409 }
        );
      }

      const pct = Number(((d.marksObtained / d.totalMarks) * 100).toFixed(2));
      const grade = computeGrade(pct);
      const passStatus = computePassStatus(pct);
      const wfStatus = d.workflowStatus || 'SAVED_UNPUBLISHED';
      const rollNumber = reg.admitCard?.rollNumber || reg.result?.rollNumber || `PEND-${reg.regNumber.slice(-6)}`;
      const prevMarks = reg.result?.marksObtained ?? 0;

      // MANDATORY RULE: Saving marks NEVER sets published: true, NEVER emails, NEVER issues certificates!
      const saved = reg.result
        ? await prisma.result.update({
            where: { id: reg.result.id },
            data: {
              marksObtained: d.marksObtained,
              totalMarks: d.totalMarks,
              percentage: pct,
              grade,
              status: passStatus,
              workflowStatus: wfStatus,
              subjectBreakdown: d.subjectBreakdown ? JSON.stringify(d.subjectBreakdown) : reg.result.subjectBreakdown,
              published: false,
              ...(wfStatus === 'VERIFIED' ? { verifiedAt: new Date(), verifiedByName: session.name } : {}),
            },
          })
        : await prisma.result.create({
            data: {
              registrationId: reg.id,
              studentId: reg.studentId,
              examinationId: reg.examinationId,
              schoolId: reg.student.schoolId || reg.schoolId,
              rollNumber,
              classLevel: reg.classLevel,
              marksObtained: d.marksObtained,
              totalMarks: d.totalMarks,
              percentage: pct,
              grade,
              status: passStatus,
              workflowStatus: wfStatus,
              subjectBreakdown: d.subjectBreakdown ? JSON.stringify(d.subjectBreakdown) : null,
              published: false,
              ...(wfStatus === 'VERIFIED' ? { verifiedAt: new Date(), verifiedByName: session.name } : {}),
            },
          });

      await prisma.resultAuditLog.create({
        data: {
          resultId: saved.id,
          changedById: session.userId,
          previousMarks: prevMarks,
          newMarks: d.marksObtained,
          reason: d.reason || `Marks saved (${wfStatus}) — unpublished.`,
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'MARKS_SAVED_UNPUBLISHED',
        entity: 'Result',
        entityId: saved.id,
        details: { studentUid: reg.student.studentUid, marksObtained: d.marksObtained, totalMarks: d.totalMarks, percentage: pct, grade, workflowStatus: wfStatus, published: false },
      });

      return NextResponse.json({
        success: true,
        result: saved,
        message: `Marks saved for ${reg.student.fullName} as ${wfStatus.replace(/_/g, ' ')} (hidden from student & school until Publish All Results).`,
      });
    }

    // 2. MARK VERIFIED (Still unpublished!)
    if (body?.action === 'verify_all') {
      const examinationId = body.examinationId;
      if (!examinationId) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });
      const updated = await prisma.result.updateMany({
        where: {
          examinationId,
          published: false,
          marksObtained: { gte: 0 },
        },
        data: {
          workflowStatus: 'VERIFIED',
          verifiedAt: new Date(),
          verifiedByName: session.name,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'RESULTS_VERIFIED_BATCH',
        entity: 'Result',
        entityId: examinationId,
        details: { count: updated.count },
      });
      return NextResponse.json({
        success: true,
        verifiedCount: updated.count,
        message: `Verified ${updated.count} saved result(s). They remain unpublished until you click Publish All Results.`,
      });
    }

    // 3. GENERATE ALL REPORT CARDS (SEPARATE FROM PUBLICATION — STAYS UNPUBLISHED!)
    if (body?.action === 'generate_report_cards') {
      const { examinationId, schoolId } = body;
      if (!examinationId) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });
      const now = new Date();
      const updated = await prisma.result.updateMany({
        where: {
          examinationId,
          ...(schoolId ? { schoolId } : {}),
          marksObtained: { gte: 0 },
        },
        data: {
          reportCardGenerated: true,
          reportCardGeneratedAt: now,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'REPORT_CARDS_GENERATED_UNPUBLISHED',
        entity: 'Result',
        entityId: examinationId,
        details: { count: updated.count, schoolId: schoolId || 'ALL' },
      });
      return NextResponse.json({
        success: true,
        count: updated.count,
        message: `Generated ${updated.count} Report Card(s) for review. Results remain UNPUBLISHED until you click Publish All Results.`,
      });
    }

    // 4. PUBLISH ALL RESULTS + AUTOMATIC CERTIFICATE GENERATION & ISSUANCE (SUPER_ADMIN ONLY!)
    if (body?.action === 'publish_all_results') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin can publish all results.' },
          { status: 403 }
        );
      }

      const { examinationId, allowPartial } = body;
      if (!examinationId) return NextResponse.json({ error: 'Select an examination.' }, { status: 400 });

      const exam = await prisma.examination.findUnique({ where: { id: examinationId } });
      if (!exam) return NextResponse.json({ error: 'Examination not found.' }, { status: 404 });

      const [totalRegs, results] = await Promise.all([
        prisma.registration.findMany({
          where: { examinationId, status: { notIn: ['CANCELLED', 'REJECTED'] } },
          include: { student: { select: { fullName: true, studentUid: true, schoolId: true } }, result: true },
        }),
        prisma.result.findMany({
          where: { examinationId },
          include: {
            student: { select: { id: true, fullName: true, studentUid: true, schoolId: true, schoolName: true } },
            school: { select: { id: true, schoolCode: true, schoolName: true } },
          },
        }),
      ]);

      const missing = totalRegs.filter((r) => !r.result);
      const invalid = results.filter((r) => r.marksObtained < 0 || r.marksObtained > r.totalMarks);
      if (invalid.length > 0) {
        return NextResponse.json(
          {
            error: `Cannot publish: ${invalid.length} student(s) have invalid marks out of range.`,
            invalid: invalid.map((r) => ({ studentName: r.student.fullName, studentUid: r.student.studentUid, marks: r.marksObtained, max: r.totalMarks })),
          },
          { status: 400 }
        );
      }
      if (missing.length > 0 && !allowPartial) {
        return NextResponse.json(
          {
            error: `${missing.length} registered student(s) do not have marks entered yet. Enter their marks first, or explicitly confirm partial publication.`,
            code: 'MISSING_MARKS',
            missingCount: missing.length,
            missing: missing.slice(0, 20).map((m) => ({ studentName: m.student.fullName, studentUid: m.student.studentUid })),
          },
          { status: 400 }
        );
      }

      const toPublish = results.filter((r) => !r.published);
      const now = new Date();
      const publishedIds: string[] = [];

      for (const res of toPublish) {
        const effSchoolId = res.student.schoolId || res.schoolId;
        let snap: Record<string, any> = {};
        if (effSchoolId && !res.schoolLogoData) {
          const check = await assertDualBrandingReadyForIssuance(effSchoolId);
          if (check.ok) {
            snap = {
              schoolId: effSchoolId,
              schoolLogoData: check.branding.logoData,
              schoolLogoVersion: check.branding.logoVersion,
              schoolLogoSha256: check.branding.logoSha256,
            };
          }
        }
        await prisma.result.update({
          where: { id: res.id },
          data: {
            published: true,
            workflowStatus: 'PUBLISHED',
            reportCardGenerated: true,
            reportCardGeneratedAt: res.reportCardGeneratedAt || now,
            publishedAt: now,
            publishedById: session.userId,
            publishedByName: session.name,
            ...snap,
          },
        });
        publishedIds.push(res.id);
      }

      await prisma.examination.update({
        where: { id: examinationId },
        data: { resultsPublished: true },
      });

      // Recalculate official rankings after publication
      await recalculateRanksForExamination(examinationId).catch(() => null);

      // ===== AUTOMATIC CERTIFICATE GENERATION & ISSUANCE =====
      const newlyPublishedResults = await prisma.result.findMany({
        where: { examinationId, published: true, status: { in: ['PASS', 'MERIT', 'DISTINCTION'] } },
        include: {
          student: { select: { id: true, fullName: true, studentUid: true, schoolId: true, schoolName: true } },
          school: { select: { id: true, schoolCode: true, schoolName: true } },
        },
      });

      const createdCertIds: string[] = [];
      for (const r of newlyPublishedResults) {
        const existingCert = await prisma.certificate.findFirst({
          where: { resultId: r.id, revoked: false },
        });
        if (existingCert) continue;

        const effSchoolId = r.student.schoolId || r.schoolId;
        let logoSnap: Record<string, any> = { brandingStatus: 'IMPERIAL_ONLY' };
        if (effSchoolId) {
          const check = await assertDualBrandingReadyForIssuance(effSchoolId);
          if (check.ok) {
            logoSnap = {
              schoolLogoData: check.branding.logoData,
              schoolLogoVersion: check.branding.logoVersion,
              schoolLogoSha256: check.branding.logoSha256,
              brandingStatus: 'DUAL_BRANDED',
            };
          }
        }

        const category = r.status === 'DISTINCTION' ? 'EXCELLENCE' : r.status === 'MERIT' ? 'MERIT' : 'PARTICIPATION';
        const rankText = r.nationalRank ? `National Rank #${r.nationalRank}` : r.schoolRank ? `School Rank #${r.schoolRank}` : null;

        const cert = await prisma.certificate.create({
          data: {
            certificateNumber: generateCertificateNumber(exam.code),
            verificationCode: generateVerificationCode(),
            studentId: r.studentId,
            schoolId: effSchoolId || null,
            examinationId: exam.id,
            resultId: r.id,
            category,
            recipientName: r.student.fullName,
            schoolName: r.school?.schoolName || r.student.schoolName,
            classLevel: r.classLevel,
            examinationTitle: exam.title,
            achievementText: `For demonstrating commendable academic merit in ${exam.title} with ${r.percentage}% (${r.grade || r.status}).`,
            rankText,
            academicSession: exam.academicSession,
            issueDate: now,
            issuedById: session.userId,
            issuedByName: session.name,
            schoolEmailStatus: 'NOT_SENT',
            ...logoSnap,
          },
        });
        createdCertIds.push(cert.id);
      }

      // Send Result emails (Schools + optional Students if Super Admin enabled)
      const resultEmailSummary = await dispatchResultPublishedEmails(publishedIds);

      // Send Certificate Issued emails EXCLUSIVELY TO SCHOOLS (never students!)
      const certEmailSummary = await dispatchSchoolCertificateEmails(createdCertIds);

      await writeAuditLog({
        userId: session.userId,
        action: 'PUBLISH_ALL_RESULTS_AND_AUTO_CERTS',
        entity: 'Examination',
        entityId: examinationId,
        details: {
          publishedCount: publishedIds.length,
          partialAllowed: Boolean(allowPartial),
          certificatesIssued: createdCertIds.length,
          resultEmailSummary,
          certEmailSummary,
        },
      });

      return NextResponse.json({
        success: true,
        publishedCount: publishedIds.length,
        certificatesIssued: createdCertIds.length,
        resultEmailSummary,
        certEmailSummary,
        message: `Published ${publishedIds.length} result(s) and automatically issued ${createdCertIds.length} eligible certificate(s). School notifications dispatched (certificate emails sent ONLY to schools, never students).`,
      });
    }

    // 5. TOGGLE STUDENT RESULT EMAILS (DEFAULT FALSE)
    if (body?.action === 'toggle_student_result_emails') {
      if (session.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Super Admin only.' }, { status: 403 });
      const val = body.enabled ? 'true' : 'false';
      await prisma.systemSetting.upsert({
        where: { key: 'notify_students_on_result_publish' },
        update: { value: val },
        create: { key: 'notify_students_on_result_publish', value: val, group: 'NOTIFICATIONS', description: 'Send result published email to individual students' },
      });
      return NextResponse.json({ success: true, enabled: val === 'true' });
    }

    // 6. RETRY CERTIFICATE SCHOOL EMAILS (SCHOOLS ONLY!)
    if (body?.action === 'retry_certificate_emails') {
      if (session.role !== 'SUPER_ADMIN') return NextResponse.json({ error: 'Super Admin only.' }, { status: 403 });
      const unsent = await prisma.certificate.findMany({
        where: { revoked: false, schoolEmailStatus: { in: ['FAILED', 'LOGGED_NOT_CONFIGURED', 'NOT_SENT'] } },
        select: { id: true },
      });
      const summary = await dispatchSchoolCertificateEmails(unsent.map((c) => c.id));
      return NextResponse.json({ success: true, summary });
    }

    return NextResponse.json({ error: 'Unknown exam document action.' }, { status: 400 });
  } catch (err) {
    console.error('[admin/exam-documents] Error:', err);
    return NextResponse.json({ error: 'Exam document operation failed.' }, { status: 500 });
  }
}
