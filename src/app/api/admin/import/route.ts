import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { parseSpreadsheetBuffer } from '@/lib/excel';
import { recalculateRanksForExamination } from '@/lib/ranking';

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  try {
    const formData = await req.formData();
    const type = String(formData.get('type') || '');
    const examinationId = String(formData.get('examinationId') || '');
    const file = formData.get('file') as File | null;

    if (!file) return NextResponse.json({ error: 'Upload an Excel (.xlsx) or CSV file.' }, { status: 400 });
    const rows = await parseSpreadsheetBuffer(Buffer.from(await file.arrayBuffer()));
    if (rows.length === 0) return NextResponse.json({ error: 'File has no rows.' }, { status: 400 });

    if (type === 'questions') {
      let imported = 0;
      for (const r of rows) {
        const questionText = r.question || r.question_text || '';
        const options = [r.option_a || r.a, r.option_b || r.b, r.option_c || r.c, r.option_d || r.d].map((v) => v || '');
        if (!questionText || options.some((o) => !o)) continue;
        const q = await prisma.question.create({
          data: {
            subject: r.subject || 'Mathematics',
            classLevel: String(r.class || r.class_level || '8'),
            topic: r.topic || 'General',
            difficulty: (r.difficulty || 'MEDIUM').toUpperCase(),
            questionText,
            options: JSON.stringify(options),
            correctOption: Math.max(0, Math.min(3, Number(r.correct_option ?? 0))),
            explanation: r.explanation || null,
            marks: Number(r.marks || 2),
            negativeMarks: Number(r.negative_marks || 0),
            createdById: session.userId,
          },
        });
        if (examinationId) {
          await prisma.examQuestion.create({ data: { examinationId, questionId: q.id } });
        }
        imported += 1;
      }
      await writeAuditLog({ userId: session.userId, action: 'QUESTIONS_BULK_IMPORTED', entity: 'Question', details: { imported } });
      return NextResponse.json({ success: true, imported });
    }

    if (type === 'results') {
      if (!examinationId) return NextResponse.json({ error: 'Select target examination.' }, { status: 400 });
      let imported = 0;
      for (const r of rows) {
        const ref = r.reg_number || r.roll_number || '';
        const marks = Number(r.marks_obtained ?? r.marks);
        if (!ref || Number.isNaN(marks)) continue;

        const reg = await prisma.registration.findFirst({
          where: {
            examinationId,
            OR: [{ regNumber: ref }, { admitCard: { rollNumber: ref } }],
          },
          include: { examination: true, admitCard: true },
        });
        if (!reg) continue;
        const total = Number(r.total_marks || reg.examination.totalMarks);
        const pct = Math.round((marks / total) * 10000) / 100;

        await prisma.result.upsert({
          where: { registrationId: reg.id },
          update: { marksObtained: marks, totalMarks: total, percentage: pct },
          create: {
            registrationId: reg.id,
            studentId: reg.studentId,
            examinationId: reg.examinationId,
            schoolId: reg.schoolId,
            rollNumber: reg.admitCard?.rollNumber || reg.regNumber,
            classLevel: reg.classLevel,
            marksObtained: marks,
            totalMarks: total,
            percentage: pct,
            status: pct >= 40 ? 'PASS' : 'FAIL',
            published: false,
          },
        });
        imported += 1;
      }
      await recalculateRanksForExamination(examinationId);
      await writeAuditLog({ userId: session.userId, action: 'RESULTS_BULK_IMPORTED', entity: 'Result', entityId: examinationId, details: { imported } });
      return NextResponse.json({ success: true, imported });
    }

    return NextResponse.json({ error: 'Unknown import type.' }, { status: 400 });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Bulk import failed.' }, { status: 500 });
  }
}
