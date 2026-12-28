import { NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  buildSchoolVars,
  buildStudentVars,
  findUnknownPlaceholders,
  generateCampaignCode,
  renderPersonalizedTemplate,
} from '@/lib/email-campaign';

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN']);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const campaignId = url.searchParams.get('campaignId');
  const audience = url.searchParams.get('audience') || '';
  const status = url.searchParams.get('status') || '';

  if (campaignId) {
    const campaign = await prisma.emailCampaign.findUnique({
      where: { id: campaignId },
      include: { recipients: { orderBy: [{ status: 'asc' }, { recipientType: 'asc' }], take: 1000 } },
    });
    if (!campaign) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
    return NextResponse.json({ campaign });
  }

  const [studentsCount, schoolsCount, sampleStudent, sampleSchool, exams, campaigns] = await Promise.all([
    prisma.studentProfile.count(),
    prisma.school.count(),
    prisma.studentProfile.findFirst({
      include: {
        user: { select: { email: true } },
        school: { select: { schoolCode: true, schoolName: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.school.findFirst({
      include: { _count: { select: { students: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.examination.findMany({ select: { id: true, title: true, shortTitle: true }, orderBy: { examDate: 'asc' } }),
    prisma.emailCampaign.findMany({
      where: {
        ...(audience && audience !== 'ALL' ? { audience } : {}),
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
  ]);

  return NextResponse.json({
    counts: {
      students: studentsCount,
      schools: schoolsCount,
      both: studentsCount + schoolsCount,
    },
    samples: {
      student: sampleStudent
        ? {
            fullName: sampleStudent.fullName,
            studentUid: sampleStudent.studentUid,
            // Strict Student ID -> School ID mapping!
            schoolName: sampleStudent.school?.schoolName || null,
            schoolCode: sampleStudent.school?.schoolCode || null,
          }
        : { fullName: 'Aarav Sharma', studentUid: 'IE-STU-SAMPLE', schoolName: 'Sample Registered School', schoolCode: 'IE-SCH-001' },
      school: sampleSchool
        ? {
            schoolName: sampleSchool.schoolName,
            schoolCode: sampleSchool.schoolCode,
            schoolEmail: sampleSchool.schoolEmail,
            totalRegisteredStudents: sampleSchool._count.students,
          }
        : { schoolName: 'Sample Registered School', schoolCode: 'IE-SCH-001', schoolEmail: 'school@example.com', totalRegisteredStudents: 0 },
    },
    exams,
    campaigns,
  });
}

const sendSchema = z.object({
  action: z.literal('send_campaign'),
  title: z.string().min(2).max(160),
  subject: z.string().min(2).max(200),
  bodyText: z.string().min(5).max(8000),
  audience: z.enum(['STUDENTS', 'SCHOOLS', 'BOTH']),
  examinationId: z.string().optional(),
});

const testSchema = z.object({
  action: z.literal('send_test'),
  testEmail: z.string().email(),
  subject: z.string().min(2).max(200),
  bodyText: z.string().min(5).max(8000),
  previewAs: z.enum(['STUDENT', 'SCHOOL']).default('STUDENT'),
  examinationId: z.string().optional(),
});

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN']);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();

    // 1. SEND TEST EMAIL (not recorded as a campaign recipient!)
    if (body?.action === 'send_test') {
      const parsed = testSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: 'Enter a valid test email, subject, and body.' }, { status: 400 });
      const d = parsed.data;
      const unknown = findUnknownPlaceholders(`${d.subject} ${d.bodyText}`);
      if (unknown.length > 0) {
        return NextResponse.json({ error: `Unrecognised placeholder(s): ${unknown.join(', ')}` }, { status: 400 });
      }
      const exam = d.examinationId
        ? await prisma.examination.findUnique({ where: { id: d.examinationId }, select: { title: true } })
        : null;
      const vars =
        d.previewAs === 'SCHOOL'
          ? buildSchoolVars({ schoolName: 'Sample Registered School', schoolCode: 'IE-SCH-001', schoolEmail: d.testEmail, totalRegisteredStudents: 25, examinationName: exam?.title })
          : buildStudentVars({ fullName: 'Sample Student', studentUid: 'IE-STU-001', schoolName: 'Sample Registered School', schoolCode: 'IE-SCH-001', examinationName: exam?.title });

      const res = await sendEmailNotification({
        to: d.testEmail,
        subject: `[TEST] ${renderPersonalizedTemplate(d.subject, vars)}`,
        message: renderPersonalizedTemplate(d.bodyText, vars),
      });
      return NextResponse.json({ success: true, status: res.status, delivered: res.delivered });
    }

    // 2. CREATE & DISPATCH PERSONALISED 1-TO-1 CAMPAIGN
    if (body?.action === 'send_campaign') {
      const parsed = sendSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid campaign details.' }, { status: 400 });
      const d = parsed.data;

      const unknown = findUnknownPlaceholders(`${d.subject} ${d.bodyText}`);
      if (unknown.length > 0) {
        return NextResponse.json({ error: `Unrecognised placeholder(s) found: ${unknown.join(', ')}. Fix them before sending.` }, { status: 400 });
      }

      const exam = d.examinationId
        ? await prisma.examination.findUnique({ where: { id: d.examinationId }, select: { title: true } })
        : null;

      const recipientDrafts: Array<{
        recipientType: 'STUDENT' | 'SCHOOL';
        recipientEmail: string;
        recipientName: string;
        studentUid?: string | null;
        schoolCode?: string | null;
        schoolName?: string | null;
        renderedSubject: string;
        renderedBody: string;
      }> = [];

      const seen = new Set<string>();

      if (d.audience === 'STUDENTS' || d.audience === 'BOTH') {
        const students = await prisma.studentProfile.findMany({
          include: {
            user: { select: { email: true } },
            // MANDATORY: Fetch school strictly via Student ID -> School ID relationship!
            school: { select: { schoolCode: true, schoolName: true } },
          },
        });
        for (const stu of students) {
          const email = stu.user?.email?.trim().toLowerCase();
          if (!email) continue;
          const key = `STUDENT|${email}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const vars = buildStudentVars({
            fullName: stu.fullName,
            studentUid: stu.studentUid,
            schoolName: stu.school?.schoolName || null,
            schoolCode: stu.school?.schoolCode || null,
            examinationName: exam?.title,
          });
          recipientDrafts.push({
            recipientType: 'STUDENT',
            recipientEmail: email,
            recipientName: stu.fullName,
            studentUid: stu.studentUid,
            schoolCode: stu.school?.schoolCode || null,
            schoolName: stu.school?.schoolName || null,
            renderedSubject: renderPersonalizedTemplate(d.subject, vars),
            renderedBody: renderPersonalizedTemplate(d.bodyText, vars),
          });
        }
      }

      if (d.audience === 'SCHOOLS' || d.audience === 'BOTH') {
        const schools = await prisma.school.findMany({
          include: { _count: { select: { students: true } } },
        });
        for (const sch of schools) {
          const email = sch.schoolEmail?.trim().toLowerCase();
          if (!email) continue;
          const key = `SCHOOL|${email}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const vars = buildSchoolVars({
            schoolName: sch.schoolName,
            schoolCode: sch.schoolCode,
            schoolEmail: sch.schoolEmail,
            totalRegisteredStudents: sch._count.students,
            examinationName: exam?.title,
          });
          recipientDrafts.push({
            recipientType: 'SCHOOL',
            recipientEmail: email,
            recipientName: sch.schoolName,
            schoolCode: sch.schoolCode,
            schoolName: sch.schoolName,
            renderedSubject: renderPersonalizedTemplate(d.subject, vars),
            renderedBody: renderPersonalizedTemplate(d.bodyText, vars),
          });
        }
      }

      if (recipientDrafts.length === 0) {
        return NextResponse.json({ error: 'No registered recipients with valid email addresses found for this audience.' }, { status: 400 });
      }

      const campaign = await prisma.emailCampaign.create({
        data: {
          campaignCode: generateCampaignCode(),
          title: d.title.trim(),
          subject: d.subject.trim(),
          bodyHtml: d.bodyText.trim(),
          bodyText: d.bodyText.trim(),
          audience: d.audience,
          examinationId: d.examinationId || null,
          status: 'SENDING',
          totalRecipients: recipientDrafts.length,
          pendingCount: recipientDrafts.length,
          createdById: session.userId,
          createdByName: session.name,
          sentAt: new Date(),
          recipients: {
            create: recipientDrafts,
          },
        },
        include: { recipients: true },
      });

      // Dispatch individually addressed 1-to-1 emails (NO CC/BCC!)
      let sent = 0;
      let failed = 0;
      for (const r of campaign.recipients) {
        const res = await sendEmailNotification({
          to: r.recipientEmail,
          subject: r.renderedSubject,
          message: r.renderedBody,
        }).catch((err) => ({
          delivered: false,
          status: 'FAILED' as const,
          error: err instanceof Error ? err.message : 'Email error',
        }));

        await prisma.emailCampaignRecipient.update({
          where: { id: r.id },
          data: {
            status: res.status,
            ...(res.status === 'SENT' ? { sentAt: new Date(), error: null } : { error: ('error' in res ? res.error : null) || null }),
          },
        });
        if (res.status === 'SENT') sent += 1;
        else failed += 1;
      }

      const finalStatus = failed === 0 ? 'COMPLETED' : sent > 0 ? 'PARTIAL_FAILED' : 'PARTIAL_FAILED';
      const finished = await prisma.emailCampaign.update({
        where: { id: campaign.id },
        data: {
          status: finalStatus,
          sentCount: sent,
          failedCount: failed,
          pendingCount: 0,
          completedAt: new Date(),
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'EMAIL_CAMPAIGN_SENT',
        entity: 'EmailCampaign',
        entityId: campaign.id,
        details: { campaignCode: campaign.campaignCode, audience: d.audience, total: recipientDrafts.length, sent, failed },
      });

      return NextResponse.json({
        success: true,
        campaign: finished,
        message: `Campaign ${campaign.campaignCode} processed for ${recipientDrafts.length} recipient(s): ${sent} sent, ${failed} failed/logged.`,
      });
    }

    // 3. RETRY FAILED RECIPIENTS ONLY (never resends SENT!)
    if (body?.action === 'retry_failed' && body.campaignId) {
      const pendingRows = await prisma.emailCampaignRecipient.findMany({
        where: {
          campaignId: body.campaignId,
          status: { in: ['FAILED', 'LOGGED_NOT_CONFIGURED', 'PENDING'] },
        },
      });
      let sent = 0;
      for (const r of pendingRows) {
        const res = await sendEmailNotification({
          to: r.recipientEmail,
          subject: r.renderedSubject,
          message: r.renderedBody,
        }).catch(() => ({ status: 'FAILED' as const }));
        if (res.status === 'SENT') {
          await prisma.emailCampaignRecipient.update({
            where: { id: r.id },
            data: { status: 'SENT', sentAt: new Date(), error: null },
          });
          sent += 1;
        }
      }
      const allRows = await prisma.emailCampaignRecipient.findMany({ where: { campaignId: body.campaignId }, select: { status: true } });
      const totalSent = allRows.filter((x) => x.status === 'SENT').length;
      const totalFailed = allRows.filter((x) => x.status !== 'SENT').length;
      await prisma.emailCampaign.update({
        where: { id: body.campaignId },
        data: { sentCount: totalSent, failedCount: totalFailed, pendingCount: 0, status: totalFailed === 0 ? 'COMPLETED' : 'PARTIAL_FAILED' },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'EMAIL_CAMPAIGN_RETRY',
        entity: 'EmailCampaign',
        entityId: body.campaignId,
        details: { retried: pendingRows.length, newlySent: sent },
      });
      return NextResponse.json({ success: true, newlySent: sent });
    }

    return NextResponse.json({ error: 'Unsupported campaign action.' }, { status: 400 });
  } catch (err) {
    console.error('[email-campaigns] Error:', err);
    return NextResponse.json({ error: 'Email campaign operation failed.' }, { status: 500 });
  }
}
