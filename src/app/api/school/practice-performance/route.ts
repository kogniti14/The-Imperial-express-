import { NextRequest, NextResponse } from 'next/server';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import prisma from '@/lib/prisma';
import { requireCompletedProfile } from '@/lib/auth';
import { buildXlsxBuffer } from '@/lib/excel';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * STRICT READ-ONLY School-Wise Student PYQ & Practice Performance Monitoring API.
 * - A school can ONLY ever read students mapped to its own School ID.
 * - NO write/POST/PATCH/DELETE methods exist — schools can NEVER modify answers, scores, or sequence locks.
 */
export async function GET(req: NextRequest) {
  const auth = await requireCompletedProfile(['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;

  const school = session.schoolId
    ? await prisma.school.findUnique({ where: { id: session.schoolId } })
    : await prisma.school.findFirst({ where: { userId: session.userId } });

  if (!school) {
    return NextResponse.json({ error: 'No school profile linked to this account.' }, { status: 404 });
  }
  if (school.status !== 'APPROVED' && session.role !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'School account is not approved yet.' }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const inspectStudentId = (sp.get('studentId') || '').trim();
  const q = (sp.get('q') || '').trim().toLowerCase();
  const classFilter = (sp.get('classLevel') || '').trim();
  const statusFilter = (sp.get('status') || 'ALL').toUpperCase();
  const minScore = sp.get('minScore') ? Number(sp.get('minScore')) : null;
  const maxScore = sp.get('maxScore') ? Number(sp.get('maxScore')) : null;
  const exportFmt = (sp.get('export') || '').toLowerCase();

  // Fetch ONLY students belonging to THIS school with active paid+approved registrations
  const students = await prisma.studentProfile.findMany({
    where: { schoolId: school.id },
    include: {
      registrations: {
        where: { paymentStatus: 'PAID', status: 'APPROVED' },
        include: { examination: { select: { id: true, title: true, code: true } } },
      },
    },
    orderBy: [{ currentClass: 'asc' }, { fullName: 'asc' }],
  });

  // Load published PYQ & Practice Sets
  const publishedSets = await prisma.practiceSet.findMany({
    where: { status: 'PUBLISHED' },
    include: { _count: { select: { questions: true } } },
    orderBy: [{ setType: 'asc' }, { sequenceNumber: 'asc' }],
  });

  const studentIds = students.map((s) => s.id);
  const attempts = studentIds.length
    ? await prisma.practiceAttempt.findMany({
        where: { studentId: { in: studentIds } },
        include: {
          answers: { select: { selectedOption: true } },
          practiceSet: { select: { id: true, title: true, setCode: true, setType: true, subject: true, sequenceNumber: true } },
        },
        orderBy: { lastSavedAt: 'desc' },
      })
    : [];

  const attemptsByStu = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const arr = attemptsByStu.get(a.studentId) || [];
    arr.push(a);
    attemptsByStu.set(a.studentId, arr);
  }

  // Helper: compute exact sequential assigned sets for a single student
  function getStudentAssigned(stu: (typeof students)[number]) {
    const examIds = new Set(stu.registrations.map((r) => r.examinationId));
    const eligibleSets = publishedSets.filter((ps) => {
      const classOk = ps.classLevel === 'ALL' || ps.classLevel === stu.currentClass;
      const examOk = !ps.examinationId || examIds.has(ps.examinationId);
      return classOk && examOk;
    });
    const stuAtts = attemptsByStu.get(stu.id) || [];
    const attBySet = new Map(stuAtts.map((a) => [a.setId, a]));

    const prevDone: Record<string, boolean> = { PYQ: true, PRACTICE_SET: true };
    const detailed = eligibleSets.map((ps) => {
      const tKey = ps.setType === 'PYQ' ? 'PYQ' : 'PRACTICE_SET';
      const att = attBySet.get(ps.id) || null;
      const isPrevDone = prevDone[tKey] ?? true;

      let displayStatus: 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED' | 'LOCKED' | 'TECHNICAL_ERROR' = 'LOCKED';
      if (att?.status === 'COMPLETED') {
        displayStatus = 'COMPLETED';
        prevDone[tKey] = true;
      } else if (att?.status === 'IN_PROGRESS') {
        displayStatus = 'IN_PROGRESS';
        prevDone[tKey] = false;
      } else if (att?.status === 'TECHNICAL_ERROR') {
        displayStatus = 'TECHNICAL_ERROR';
        prevDone[tKey] = false;
      } else if (isPrevDone) {
        displayStatus = 'NOT_STARTED';
        prevDone[tKey] = false;
      } else {
        displayStatus = 'LOCKED';
        prevDone[tKey] = false;
      }

      const answeredCount = att ? att.answers.filter((an) => Boolean(an.selectedOption)).length : 0;

      return {
        setId: ps.id,
        setCode: ps.setCode,
        title: ps.title,
        setType: ps.setType,
        sequenceNumber: ps.sequenceNumber,
        subject: ps.subject,
        totalQuestions: ps._count.questions,
        totalMarks: ps.totalMarks || ps._count.questions * ps.marksPerCorrect,
        displayStatus,
        attemptedQuestions: answeredCount,
        correctCount: att?.status === 'COMPLETED' ? att.correctCount : null,
        incorrectCount: att?.status === 'COMPLETED' ? att.incorrectCount : null,
        unansweredCount: att?.status === 'COMPLETED' ? att.unansweredCount : null,
        marksObtained: att?.status === 'COMPLETED' ? att.marksObtained : null,
        percentage: att?.status === 'COMPLETED' ? att.percentage : null,
        timeTakenSeconds: att?.status === 'COMPLETED' ? att.timeTakenSeconds : null,
        startedAt: att?.startedAt || null,
        submittedAt: att?.submittedAt || null,
        lastSavedAt: att?.lastSavedAt || null,
      };
    });

    return { eligibleSets, detailed, stuAtts };
  }

  // ========== INDIVIDUAL STUDENT PERFORMANCE DETAIL ==========
  if (inspectStudentId) {
    const stu = students.find((s) => s.id === inspectStudentId);
    if (!stu) {
      // STRICT ISOLATION: School A requesting School B's student gets 403!
      return NextResponse.json(
        { error: 'Forbidden: Student does not belong to your school.' },
        { status: 403 }
      );
    }
    const { detailed, stuAtts } = getStudentAssigned(stu);
    const pyqs = detailed.filter((d) => d.setType === 'PYQ');
    const practiceSets = detailed.filter((d) => d.setType !== 'PYQ');
    const completed = detailed.filter((d) => d.displayStatus === 'COMPLETED');
    const inProg = detailed.filter((d) => d.displayStatus === 'IN_PROGRESS');
    const pcts = completed.map((c) => Number(c.percentage || 0));

    return NextResponse.json({
      student: {
        id: stu.id,
        studentUid: stu.studentUid,
        fullName: stu.fullName,
        currentClass: stu.currentClass,
        section: stu.section,
        schoolName: school.schoolName,
        schoolCode: school.schoolCode,
        examinations: stu.registrations.map((r) => ({ title: r.examination.title, code: r.examination.code, status: r.status })),
      },
      overall: {
        totalAssigned: detailed.length,
        totalCompleted: completed.length,
        totalInProgress: inProg.length,
        totalNotStarted: detailed.length - completed.length - inProg.length,
        totalQuestionsAttempted: detailed.reduce((sum, d) => sum + d.attemptedQuestions, 0),
        totalCorrect: completed.reduce((sum, d) => sum + (d.correctCount || 0), 0),
        totalIncorrect: completed.reduce((sum, d) => sum + (d.incorrectCount || 0), 0),
        totalMarksObtained: Math.round(completed.reduce((sum, d) => sum + (d.marksObtained || 0), 0) * 100) / 100,
        avgPercentage: pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 100) / 100 : 0,
        completionPercentage: detailed.length ? Math.round((completed.length / detailed.length) * 100) : 0,
        lastActivityAt: stuAtts[0]?.lastSavedAt || null,
      },
      pyqs,
      practiceSets,
    });
  }

  // ========== SCHOOL-WIDE AGGREGATION ==========
  let totalPyqsAssigned = 0;
  let pyqsCompleted = 0;
  let pyqsInProgress = 0;
  let pyqsNotStarted = 0;
  let totalSetsAssigned = 0;
  let setsCompleted = 0;
  let setsInProgress = 0;
  let setsNotStarted = 0;
  let studentsStarted = 0;
  let studentsNotStarted = 0;
  const allCompletedPcts: number[] = [];

  const studentRows = students.map((stu) => {
    const { detailed, stuAtts } = getStudentAssigned(stu);
    const pyqs = detailed.filter((d) => d.setType === 'PYQ');
    const sets = detailed.filter((d) => d.setType !== 'PYQ');

    const pComp = pyqs.filter((x) => x.displayStatus === 'COMPLETED').length;
    const pInc = pyqs.filter((x) => x.displayStatus === 'IN_PROGRESS').length;
    const pPend = Math.max(0, pyqs.length - pComp - pInc);

    const sComp = sets.filter((x) => x.displayStatus === 'COMPLETED').length;
    const sInc = sets.filter((x) => x.displayStatus === 'IN_PROGRESS').length;
    const sPend = Math.max(0, sets.length - sComp - sInc);

    totalPyqsAssigned += pyqs.length;
    pyqsCompleted += pComp;
    pyqsInProgress += pInc;
    pyqsNotStarted += pPend;
    totalSetsAssigned += sets.length;
    setsCompleted += sComp;
    setsInProgress += sInc;
    setsNotStarted += sPend;

    const compAll = detailed.filter((x) => x.displayStatus === 'COMPLETED');
    const incAll = detailed.filter((x) => x.displayStatus === 'IN_PROGRESS');
    const stuPcts = compAll.map((x) => Number(x.percentage || 0));
    allCompletedPcts.push(...stuPcts);

    if (stuAtts.length > 0) studentsStarted += 1;
    else studentsNotStarted += 1;

    const avgScorePct = stuPcts.length
      ? Math.round((stuPcts.reduce((a, b) => a + b, 0) / stuPcts.length) * 100) / 100
      : null;
    const overallProgressPct = detailed.length
      ? Math.round((compAll.length / detailed.length) * 100)
      : 0;

    let practiceStatus: 'COMPLETED' | 'IN_PROGRESS' | 'NOT_STARTED' = 'NOT_STARTED';
    if (detailed.length > 0 && compAll.length === detailed.length) practiceStatus = 'COMPLETED';
    else if (compAll.length > 0 || incAll.length > 0) practiceStatus = 'IN_PROGRESS';

    return {
      id: stu.id,
      studentUid: stu.studentUid,
      fullName: stu.fullName,
      currentClass: stu.currentClass,
      examNames: stu.registrations.map((r) => r.examination.title).join(', ') || 'No active exam',
      isEligible: stu.registrations.length > 0,
      pyqsAssigned: pyqs.length,
      pyqsCompleted: pComp,
      pyqsIncomplete: pInc,
      pyqsPending: pPend,
      setsAssigned: sets.length,
      setsCompleted: sComp,
      setsIncomplete: sInc,
      setsPending: sPend,
      avgScorePct,
      overallProgressPct,
      lastActivityAt: stuAtts[0]?.lastSavedAt || null,
      practiceStatus,
    };
  });

  const summary = {
    totalEligible: students.filter((s) => s.registrations.length > 0).length,
    totalStudents: students.length,
    studentsStarted,
    studentsNotStarted,
    totalPyqsAssigned,
    pyqsCompleted,
    pyqsInProgress,
    pyqsNotStarted,
    totalSetsAssigned,
    setsCompleted,
    setsInProgress,
    setsNotStarted,
    completedAttempts: allCompletedPcts.length,
    avgScorePct: allCompletedPcts.length
      ? Math.round((allCompletedPcts.reduce((a, b) => a + b, 0) / allCompletedPcts.length) * 100) / 100
      : 0,
    highestPct: allCompletedPcts.length ? Math.max(...allCompletedPcts) : 0,
    lowestPct: allCompletedPcts.length ? Math.min(...allCompletedPcts) : 0,
  };

  let filtered = studentRows;
  if (classFilter) filtered = filtered.filter((r) => r.currentClass === classFilter);
  if (statusFilter === 'COMPLETED') filtered = filtered.filter((r) => r.practiceStatus === 'COMPLETED');
  else if (statusFilter === 'IN_PROGRESS') filtered = filtered.filter((r) => r.practiceStatus === 'IN_PROGRESS');
  else if (statusFilter === 'NOT_STARTED') filtered = filtered.filter((r) => r.practiceStatus === 'NOT_STARTED');
  else if (statusFilter === 'STARTED') filtered = filtered.filter((r) => r.practiceStatus !== 'NOT_STARTED');
  else if (statusFilter === 'ELIGIBLE') filtered = filtered.filter((r) => r.isEligible);

  if (minScore !== null && Number.isFinite(minScore)) {
    filtered = filtered.filter((r) => r.avgScorePct !== null && r.avgScorePct >= minScore);
  }
  if (maxScore !== null && Number.isFinite(maxScore)) {
    filtered = filtered.filter((r) => r.avgScorePct !== null && r.avgScorePct <= maxScore);
  }
  if (q) {
    filtered = filtered.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.studentUid.toLowerCase().includes(q) ||
        r.examNames.toLowerCase().includes(q)
    );
  }

  // Export Excel (.xlsx)
  if (exportFmt === 'xlsx') {
    const buf = await buildXlsxBuffer(
      'PYQ & Practice Performance',
      ['Student Name', 'Student ID', 'Class', 'Examination', 'PYQs Assigned', 'PYQs Completed', 'PYQs Incomplete', 'PYQs Pending', 'Sets Assigned', 'Sets Completed', 'Sets Incomplete', 'Sets Pending', 'Avg Score %', 'Progress %', 'Status', 'Last Activity'],
      filtered.map((r) => [
        r.fullName,
        r.studentUid,
        `Class ${r.currentClass}`,
        r.examNames,
        r.pyqsAssigned,
        r.pyqsCompleted,
        r.pyqsIncomplete,
        r.pyqsPending,
        r.setsAssigned,
        r.setsCompleted,
        r.setsIncomplete,
        r.setsPending,
        r.avgScorePct ?? '—',
        r.overallProgressPct,
        r.practiceStatus,
        r.lastActivityAt ? new Date(r.lastActivityAt).toISOString().slice(0, 16).replace('T', ' ') : '—',
      ])
    );
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${school.schoolCode}-Practice-Performance.xlsx"`,
      },
    });
  }

  // Export PDF (.pdf)
  if (exportFmt === 'pdf') {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    let page = pdfDoc.addPage([842, 595]); // Landscape A4
    let y = 550;

    page.drawText('THE IMPERIAL EXPRESS — Student PYQ & Practice Performance Report', { x: 40, y, size: 14, font: bold, color: rgb(0.06, 0.1, 0.25) });
    y -= 18;
    page.drawText(`School: ${school.schoolName} (${school.schoolCode})  |  Generated: ${new Date().toLocaleString('en-IN')}`, { x: 40, y, size: 9, font, color: rgb(0.3, 0.3, 0.3) });
    y -= 18;
    page.drawText(`Eligible: ${summary.totalEligible}  |  Started: ${summary.studentsStarted}  |  Completed Attempts: ${summary.completedAttempts}  |  Avg Score: ${summary.avgScorePct}%`, { x: 40, y, size: 9, font: bold });
    y -= 24;

    const header = 'Student ID       | Name                        | Cls | PYQ(C/I/P) | Sets(C/I/P) | Avg %  | Prog % | Status';
    page.drawText(header, { x: 40, y, size: 8, font: bold });
    y -= 14;

    for (const r of filtered.slice(0, 60)) {
      if (y < 40) {
        page = pdfDoc.addPage([842, 595]);
        y = 550;
      }
      const line = `${r.studentUid.padEnd(16)} | ${r.fullName.slice(0, 27).padEnd(27)} | ${String(r.currentClass).padEnd(3)} | ${`${r.pyqsCompleted}/${r.pyqsIncomplete}/${r.pyqsPending}`.padEnd(10)} | ${`${r.setsCompleted}/${r.setsIncomplete}/${r.setsPending}`.padEnd(11)} | ${String(r.avgScorePct ?? '—').padEnd(6)} | ${`${r.overallProgressPct}%`.padEnd(6)} | ${r.practiceStatus}`;
      page.drawText(line, { x: 40, y, size: 7.5, font });
      y -= 12;
    }

    const bytes = await pdfDoc.save();
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${school.schoolCode}-Practice-Performance.pdf"`,
      },
    });
  }

  return NextResponse.json({
    school: { id: school.id, schoolCode: school.schoolCode, schoolName: school.schoolName },
    summary,
    students: filtered,
    recentAttempts: attempts.slice(0, 60).map((a) => ({
      id: a.id,
      studentId: a.studentId,
      studentName: students.find((s) => s.id === a.studentId)?.fullName || 'Student',
      studentUid: students.find((s) => s.id === a.studentId)?.studentUid || '',
      setTitle: a.practiceSet.title,
      setType: a.practiceSet.setType,
      subject: a.practiceSet.subject,
      status: a.status,
      marksObtained: a.status === 'COMPLETED' ? a.marksObtained : null,
      totalMarks: a.totalMarks,
      percentage: a.status === 'COMPLETED' ? a.percentage : null,
      submittedAt: a.submittedAt,
      lastSavedAt: a.lastSavedAt,
    })),
    refreshedAt: new Date().toISOString(),
  });
}
