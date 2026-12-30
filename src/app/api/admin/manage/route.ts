import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, hashPassword, writeAuditLog } from '@/lib/auth';
import { generateCertificateNumber, generateVerificationCode, slugify } from '@/lib/utils';
import crypto from 'crypto';
import { sendEmailNotification } from '@/lib/notifications';
import { recalculateRanksForExamination } from '@/lib/ranking';
import { buildVerifyUrl, getPublicBaseUrl } from '@/lib/public-url';
import { getSiteConfig, SITE_CONTENT_DEFAULTS } from '@/lib/site-config';
import {
  assertDualBrandingReadyForIssuance,
  resolveSchoolBrandingForSchoolId,
  SCHOOL_LOGO_PENDING_MESSAGE,
} from '@/lib/school-branding';

const ALL_ADMIN_READ = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'] as const;
const WRITE_ADMINS = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] as const;
const SUPER_ONLY = ['SUPER_ADMIN', 'ADMIN'] as const;

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth([...ALL_ADMIN_READ]);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(req.url);
  const entity = searchParams.get('entity') || '';

  try {
    switch (entity) {
      case 'students': {
        const list = await prisma.studentProfile.findMany({
          include: {
            user: { select: { email: true, mobile: true, isActive: true, profileStatus: true } },
            school: { select: { schoolName: true, schoolCode: true } },
            registrations: { select: { mode: true, batchRef: true, paymentStatus: true }, orderBy: { createdAt: 'desc' }, take: 1 },
            _count: { select: { registrations: true, results: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 300,
        });
        return NextResponse.json({
          items: list.map(({ photoUrl, ...rest }) => ({ ...rest, hasPhoto: Boolean(photoUrl) })),
        });
      }
      case 'schools': {
        const list = await prisma.school.findMany({
          include: { user: { select: { email: true, name: true } }, _count: { select: { students: true, registrations: true } } },
          orderBy: { createdAt: 'desc' },
          take: 300,
        });
        return NextResponse.json({
          items: list.map(({ logoData, ...rest }) => ({ ...rest, hasLogo: Boolean(logoData) })),
        });
      }
      case 'users':
        return NextResponse.json({
          items: await prisma.user.findMany({
            select: {
              id: true,
              name: true,
              email: true,
              mobile: true,
              role: true,
              isActive: true,
              emailVerified: true,
              failedLoginCount: true,
              lockedUntil: true,
              lastLoginAt: true,
              createdAt: true,
              updatedAt: true,
              studentProfile: { select: { studentUid: true, currentClass: true, schoolName: true } },
              school: { select: { schoolCode: true, schoolName: true, status: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 400,
          }),
        });
      case 'examinations':
        return NextResponse.json({
          items: await prisma.examination.findMany({
            include: { _count: { select: { registrations: true, admitCards: true, results: true, examQuestions: true } } },
            orderBy: { examDate: 'asc' },
          }),
        });
      case 'registrations':
        return NextResponse.json({
          items: await prisma.registration.findMany({
            include: {
              student: { select: { fullName: true, studentUid: true, schoolName: true } },
              examination: { select: { shortTitle: true, title: true } },
              school: { select: { schoolName: true, schoolCode: true } },
              admitCard: { select: { rollNumber: true, published: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 400,
          }),
        });
      case 'payments':
        return NextResponse.json({
          items: await prisma.payment.findMany({
            include: {
              registration: { select: { regNumber: true, examination: { select: { shortTitle: true } } } },
              school: { select: { schoolName: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 400,
          }),
        });
      case 'questions':
        return NextResponse.json({
          items: await prisma.question.findMany({
            include: { examQuestions: { include: { examination: { select: { id: true, shortTitle: true } } } } },
            orderBy: { createdAt: 'desc' },
            take: 400,
          }),
        });
      case 'results':
        return NextResponse.json({
          items: await prisma.result.findMany({
            include: {
              student: { select: { fullName: true, schoolName: true, state: true } },
              examination: { select: { id: true, shortTitle: true, title: true } },
              auditLogs: { orderBy: { createdAt: 'desc' }, take: 3 },
            },
            orderBy: [{ examinationId: 'asc' }, { nationalRank: 'asc' }, { percentage: 'desc' }],
            take: 400,
          }),
        });
      case 'certificates':
        return NextResponse.json({
          items: await prisma.certificate.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
          templates: await prisma.certificateTemplate.findMany({ orderBy: { createdAt: 'desc' } }),
        });
      case 'awards':
        return NextResponse.json({
          items: await prisma.award.findMany({ orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }] }),
        });
      case 'resources':
        return NextResponse.json({
          items: await prisma.resource.findMany({
            include: { examination: { select: { shortTitle: true } } },
            orderBy: { createdAt: 'desc' },
          }),
        });
      case 'announcements':
        return NextResponse.json({ items: await prisma.announcement.findMany({ orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }] }) });
      case 'gallery':
        return NextResponse.json({ items: await prisma.galleryItem.findMany({ orderBy: { sortOrder: 'asc' } }) });
      case 'cms':
        return NextResponse.json({ items: await prisma.cmsPage.findMany({ orderBy: { slug: 'asc' } }) });
      case 'site_content':
        return NextResponse.json({ values: await getSiteConfig() });
      case 'faqs':
        return NextResponse.json({ items: await prisma.faq.findMany({ orderBy: { sortOrder: 'asc' } }) });
      case 'enquiries':
        return NextResponse.json({ items: await prisma.contactEnquiry.findMany({ orderBy: { createdAt: 'desc' } }) });
      case 'tickets':
        return NextResponse.json({
          items: await prisma.supportTicket.findMany({
            include: { replies: { orderBy: { createdAt: 'asc' } } },
            orderBy: { updatedAt: 'desc' },
          }),
        });
      case 'notifications':
        return NextResponse.json({
          templates: await prisma.notificationTemplate.findMany({ orderBy: { code: 'asc' } }),
          logs: await prisma.notificationLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
        });
      case 'settings':
        return NextResponse.json({
          settings: await prisma.systemSetting.findMany({ orderBy: [{ group: 'asc' }, { key: 'asc' }] }),
          coupons: await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } }),
          classes: await prisma.classLevel.findMany({ orderBy: { sortOrder: 'asc' } }),
          subjects: await prisma.subject.findMany({ orderBy: { code: 'asc' } }),
          centres: await prisma.examCentre.findMany({ orderBy: { code: 'asc' } }),
          sessions: await prisma.academicSession.findMany({ orderBy: { name: 'desc' } }),
          integrations: {
            razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
            webhookConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
            smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
            smsConfigured: Boolean(process.env.SMS_PROVIDER && process.env.SMS_API_KEY),
            jwtStrong: Boolean(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32),
            databaseMode: (process.env.DATABASE_URL || '').startsWith('postgres') ? 'PostgreSQL' : 'SQLite (Local)',
            smtpFrom: process.env.SMTP_FROM || 'info@theimperialexpress.com',
          },
        });
      case 'audit':
        return NextResponse.json({
          items: await prisma.auditLog.findMany({
            include: { user: { select: { name: true, email: true, role: true } } },
            orderBy: { createdAt: 'desc' },
            take: 150,
          }),
        });
      default:
        return NextResponse.json({ error: 'Unknown management entity.' }, { status: 400 });
    }
  } catch (err) {
    console.error('Admin GET error:', err);
    return NextResponse.json({ error: 'Database query failed.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER']);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const { entity, action = 'create', id, data = {} } = body;

    // Evaluation team (TEACHER) is strictly scoped to copy-checking/marks updates only
    if (
      session.role === 'TEACHER' &&
      !(entity === 'results' && ['create_manual', 'correct_marks'].includes(action))
    ) {
      return NextResponse.json(
        { error: 'Evaluation staff may only enter or update marks. Certificates may only be issued by the Super Admin.' },
        { status: 403 }
      );
    }

    // STUDENT BLOCK / UNBLOCK FOR DISCIPLINE — STRICTLY SUPER_ADMIN ONLY
    if (entity === 'students' && (action === 'block' || action === 'unblock')) {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin can block or unblock students.' },
          { status: 403 }
        );
      }
      const student = await prisma.studentProfile.findUnique({
        where: { id },
        include: { user: true },
      });
      if (!student) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

      const isBlocking = action === 'block';
      await prisma.user.update({
        where: { id: student.userId },
        data: { isActive: !isBlocking },
      });

      await writeAuditLog({
        userId: session.userId,
        action: isBlocking ? 'STUDENT_BLOCKED_DISCIPLINE' : 'STUDENT_UNBLOCKED',
        entity: 'StudentProfile',
        entityId: student.id,
        details: { studentUid: student.studentUid, email: student.user.email, reason: data.reason || 'Disciplinary action' },
      });

      await sendEmailNotification({
        to: student.user.email,
        subject: isBlocking
          ? `Account Suspended – ${student.studentUid} | THE IMPERIAL EXPRESS`
          : `Account Restored – ${student.studentUid} | THE IMPERIAL EXPRESS`,
        message: isBlocking
          ? `Dear ${student.fullName} (Student ID: ${student.studentUid}),\n\nYour portal access has been temporarily blocked by the Super Admin.\nReason: ${data.reason || 'Disciplinary / policy compliance review'}\n\nFor appeals, please contact info@theimperialexpress.com.`
          : `Dear ${student.fullName} (Student ID: ${student.studentUid}),\n\nYour portal access has been restored by the Super Admin. You may now log in using your email, mobile, or Student ID.`,
      });

      return NextResponse.json({ success: true, isActive: !isBlocking });
    }

    // SCHOOL APPROVAL / REJECTION — STRICTLY SUPER_ADMIN ONLY
    if (entity === 'schools' && (action === 'approve' || action === 'reject' || action === 'suspend')) {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin is authorised to approve, reject, or suspend school accounts.' },
          { status: 403 }
        );
      }
      const statusMap = { approve: 'APPROVED', reject: 'REJECTED', suspend: 'SUSPENDED' } as const;
      const newStatus = statusMap[action as keyof typeof statusMap];
      const school = await prisma.school.update({
        where: { id },
        data: {
          status: newStatus,
          remarks: data.remarks || null,
          verifiedAt: action === 'approve' ? new Date() : null,
        },
        include: { user: { select: { name: true, email: true } } },
      });

      const appUrl = getPublicBaseUrl(req);
      if (action === 'approve') {
        await prisma.user.update({
          where: { id: school.userId },
          data: {
            profileStatus: 'COMPLETED',
            dashboardAccessStatus: 'ACTIVE',
            verificationStatus: 'VERIFIED',
            accessStatusReason: null,
            profileCompletedAt: new Date(),
          },
        }).catch(() => {});
        await sendEmailNotification({
          to: school.schoolEmail,
          subject: `School Account Approved – ${school.schoolCode} | THE IMPERIAL EXPRESS`,
          message: [
            `Dear ${school.user.name} / ${school.principalName},`,
            '',
            `Congratulations! Your institution has been verified and APPROVED by the Super Admin of THE IMPERIAL EXPRESS.`,
            '',
            `--------------------------------------------------`,
            `School Name        : ${school.schoolName}`,
            `Unique School Code : ${school.schoolCode}`,
            `Registered Email   : ${school.schoolEmail}`,
            `Board              : ${school.schoolBoard}`,
            `Account Status     : APPROVED (FULL PORTAL ACCESS ACTIVE)`,
            `Approved On        : ${new Date().toLocaleString('en-IN')}`,
            `--------------------------------------------------`,
            '',
            `You now have full access to the School Portal:`,
            `Login URL: ${appUrl}/login/school`,
            `Use your registered email (${school.schoolEmail}) and the password created during registration.`,
            '',
            `Inside your portal you can now:`,
            `• Share your Unique School Code (${school.schoolCode}) with students so their registrations link automatically to your school portal`,
            `• Download Excel templates & perform bulk student registrations`,
            `• Manage admit cards, examination schedules, results, school rankings & certificates`,
            '',
            `For support, contact info@theimperialexpress.com.`,
            '',
            `Warm regards,`,
            `Super Admin – THE IMPERIAL EXPRESS`,
          ].join('\n'),
        });
      } else if (action === 'reject') {
        await sendEmailNotification({
          to: school.schoolEmail,
          subject: `School Registration Update – ${school.schoolCode} | THE IMPERIAL EXPRESS`,
          message: `Dear ${school.principalName},\n\nYour school registration for ${school.schoolName} (Code: ${school.schoolCode}) was not approved at this time.\n${data.remarks ? `Reason: ${data.remarks}\n` : ''}\nFor clarification, please write to info@theimperialexpress.com.`,
        });
      }

      await writeAuditLog({
        userId: session.userId,
        action: `SCHOOL_${newStatus}`,
        entity: 'School',
        entityId: id,
        details: { schoolCode: school.schoolCode, schoolEmail: school.schoolEmail },
      });
      return NextResponse.json({ success: true, item: school });
    }

    // REGISTRATION STATUS UPDATE
    if (entity === 'registrations' && action === 'status') {
      const reg = await prisma.registration.update({
        where: { id },
        data: { status: data.status, remarks: data.remarks || null, approvedAt: data.status === 'APPROVED' ? new Date() : undefined },
        include: { student: { include: { user: true } }, examination: true },
      });
      if (data.status === 'APPROVED') {
        await sendEmailNotification({
          to: reg.student.user.email,
          templateCode: 'REG_APPROVED',
          vars: { name: reg.student.fullName, regNumber: reg.regNumber, examTitle: reg.examination.title },
        });
      }
      await writeAuditLog({ userId: session.userId, action: `REG_${data.status}`, entity: 'Registration', entityId: id });
      return NextResponse.json({ success: true, item: reg });
    }

    // PAYMENT REFUND
    if (entity === 'payments' && action === 'refund') {
      const payment = await prisma.payment.update({
        where: { id },
        data: {
          status: 'REFUNDED',
          refundedAt: new Date(),
          refundAmount: Number(data.refundAmount || 0) || undefined,
          refundReason: data.reason || 'Approved administrative refund',
        },
      });
      if (payment.registrationId) {
        await prisma.registration.update({
          where: { id: payment.registrationId },
          data: { paymentStatus: 'REFUNDED', status: 'CANCELLED' },
        });
      }
      await writeAuditLog({ userId: session.userId, action: 'PAYMENT_REFUNDED', entity: 'Payment', entityId: id, details: data.reason });
      return NextResponse.json({ success: true, item: payment });
    }

    // EXAMINATIONS CRUD
    if (entity === 'examinations') {
      if (action === 'delete') {
        await prisma.examination.update({ where: { id }, data: { status: 'ARCHIVED' } });
        return NextResponse.json({ success: true });
      }
      const examCode = String(data.code || '').toUpperCase().trim();
      const examTitle = String(data.title || '').trim();
      if (examCode.length > 40) {
        return NextResponse.json({ error: 'Exam Code must be 40 characters or fewer (e.g. IE-EX-2027).' }, { status: 400 });
      }
      if (examTitle.length > 160) {
        return NextResponse.json({ error: 'Exam Title must be 160 characters or fewer.' }, { status: 400 });
      }
      if (action === 'update') {
        const existing = await prisma.examination.findUnique({ where: { id } });
        if (!existing) return NextResponse.json({ error: 'Examination not found.' }, { status: 404 });
        const item = await prisma.examination.update({
          where: { id },
          data: {
            ...(examCode ? { code: examCode } : {}),
            ...(examTitle ? { title: examTitle } : {}),
            ...(data.shortTitle !== undefined ? { shortTitle: String(data.shortTitle || examCode || existing.shortTitle).toUpperCase().trim().slice(0, 40) } : {}),
            ...(data.description !== undefined ? { description: String(data.description) } : {}),
            ...(data.academicSession !== undefined ? { academicSession: String(data.academicSession) } : {}),
            ...(data.subject !== undefined ? { subject: String(data.subject) } : {}),
            ...(data.eligibleClasses !== undefined ? { eligibleClasses: typeof data.eligibleClasses === 'string' ? data.eligibleClasses : JSON.stringify(data.eligibleClasses) } : {}),
            ...(data.fee !== undefined ? { fee: Math.max(0, Number(data.fee)) } : {}),
            ...(data.registrationOpenAt ? { registrationOpenAt: new Date(data.registrationOpenAt) } : {}),
            ...(data.registrationCloseAt ? { registrationCloseAt: new Date(data.registrationCloseAt) } : {}),
            ...(data.examDate ? { examDate: new Date(data.examDate) } : {}),
            ...(data.examTimeSlot !== undefined ? { examTimeSlot: String(data.examTimeSlot) } : {}),
            ...(data.durationMinutes !== undefined ? { durationMinutes: Math.max(5, Number(data.durationMinutes)) } : {}),
            ...(data.totalMarks !== undefined ? { totalMarks: Math.max(1, Number(data.totalMarks)) } : {}),
            ...(data.totalQuestions !== undefined ? { totalQuestions: Math.max(1, Number(data.totalQuestions)) } : {}),
            ...(data.negativeMarking !== undefined ? { negativeMarking: Math.max(0, Number(data.negativeMarking)) } : {}),
            ...(data.examMode !== undefined ? { examMode: String(data.examMode) } : {}),
            ...(data.guidelinesText !== undefined ? { guidelinesText: String(data.guidelinesText || '') || null } : {}),
            ...(data.status !== undefined ? { status: String(data.status) } : {}),
            ...(typeof data.answerKeyReleased === 'boolean' ? { answerKeyReleased: data.answerKeyReleased } : {}),
            ...(typeof data.resultsPublished === 'boolean' ? { resultsPublished: data.resultsPublished } : {}),
            ...(typeof data.admitCardsPublished === 'boolean' ? { admitCardsPublished: data.admitCardsPublished } : {}),
          },
        });
        await writeAuditLog({
          userId: session.userId,
          action: 'EXAM_UPDATE',
          entity: 'Examination',
          entityId: item.id,
          previousValues: { title: existing.title, status: existing.status, fee: existing.fee },
          newValues: { title: item.title, status: item.status, fee: item.fee },
        });
        return NextResponse.json({ success: true, item });
      }
      const payload = {
        code: examCode,
        slug: data.slug || `${slugify(examTitle || examCode)}-${Date.now().toString(36).slice(-4)}`,
        title: examTitle,
        shortTitle: String(data.shortTitle || examCode || '').toUpperCase().trim().slice(0, 40),
        description: String(data.description || ''),
        academicSession: String(data.academicSession || '2026-27'),
        subject: String(data.subject || 'Mathematics'),
        eligibleClasses: typeof data.eligibleClasses === 'string' ? data.eligibleClasses : JSON.stringify(data.eligibleClasses || ['4', '5', '6', '7', '8', '9']),
        fee: Number(data.fee || 600),
        registrationOpenAt: new Date(data.registrationOpenAt || Date.now()),
        registrationCloseAt: new Date(data.registrationCloseAt || Date.now() + 60 * 86400_000),
        examDate: new Date(data.examDate || Date.now() + 90 * 86400_000),
        examTimeSlot: String(data.examTimeSlot || '10:00 AM - 11:00 AM IST'),
        durationMinutes: Number(data.durationMinutes || 60),
        totalMarks: Number(data.totalMarks || 100),
        totalQuestions: Number(data.totalQuestions || 50),
        negativeMarking: Number(data.negativeMarking || 0),
        examMode: String(data.examMode || 'HYBRID'),
        guidelinesText: data.guidelinesText ? String(data.guidelinesText) : null,
        status: data.status === 'DRAFT' ? 'DRAFT' : data.status === 'ARCHIVED' ? 'ARCHIVED' : 'PUBLISHED',
        answerKeyReleased: Boolean(data.answerKeyReleased),
        resultsPublished: Boolean(data.resultsPublished),
        admitCardsPublished: Boolean(data.admitCardsPublished),
      };
      const item = await prisma.examination.create({ data: payload });
      await writeAuditLog({ userId: session.userId, action: 'EXAM_CREATE', entity: 'Examination', entityId: item.id, newValues: { code: item.code, title: item.title, status: item.status } });
      return NextResponse.json({ success: true, item });
    }

    // QUESTION BANK CRUD
    if (entity === 'questions') {
      if (action === 'delete') {
        await prisma.question.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      const opts = Array.isArray(data.options) ? data.options : [data.optA, data.optB, data.optC, data.optD];
      const item = action === 'update'
        ? await prisma.question.update({
            where: { id },
            data: {
              subject: data.subject,
              classLevel: String(data.classLevel),
              topic: data.topic,
              difficulty: data.difficulty || 'MEDIUM',
              questionText: data.questionText,
              options: JSON.stringify(opts),
              correctOption: Number(data.correctOption || 0),
              explanation: data.explanation || null,
              marks: Number(data.marks || 2),
              negativeMarks: Number(data.negativeMarks || 0),
            },
          })
        : await prisma.question.create({
            data: {
              subject: data.subject,
              classLevel: String(data.classLevel),
              topic: data.topic,
              difficulty: data.difficulty || 'MEDIUM',
              questionText: data.questionText,
              options: JSON.stringify(opts),
              correctOption: Number(data.correctOption || 0),
              explanation: data.explanation || null,
              marks: Number(data.marks || 2),
              negativeMarks: Number(data.negativeMarks || 0),
              createdById: session.userId,
            },
          });
      if (data.examinationId && action === 'create') {
        await prisma.examQuestion.upsert({
          where: { examinationId_questionId: { examinationId: data.examinationId, questionId: item.id } },
          update: {},
          create: { examinationId: data.examinationId, questionId: item.id },
        });
      }
      return NextResponse.json({ success: true, item });
    }

    // RESULTS: manual update with audit trail & publish toggle
    if (entity === 'results') {
      if (action === 'correct_marks') {
        const existing = await prisma.result.findUnique({ where: { id } });
        if (!existing) return NextResponse.json({ error: 'Result not found' }, { status: 404 });
        const newMarks = Number(data.marksObtained);
        const pct = Math.round((newMarks / existing.totalMarks) * 10000) / 100;
        await prisma.$transaction([
          prisma.resultAuditLog.create({
            data: {
              resultId: id,
              changedById: session.userId,
              previousMarks: existing.marksObtained,
              newMarks,
              reason: String(data.reason || 'Administrative evaluation correction'),
            },
          }),
          prisma.result.update({
            where: { id },
            data: {
              marksObtained: newMarks,
              percentage: pct,
              ...(typeof data.published === 'boolean'
                ? { published: data.published, publishedAt: data.published ? new Date() : null }
                : {}),
            },
          }),
        ]);
        await recalculateRanksForExamination(existing.examinationId);
        return NextResponse.json({ success: true });
      }
      if (action === 'publish_exam') {
        if (data.published) {
          // Snapshot each result's OWN school approved logo at publication time (historical preservation!)
          const examResults = await prisma.result.findMany({
            where: { examinationId: data.examinationId },
            include: { student: { select: { schoolId: true } } },
          });
          let publishedCount = 0;
          const blockedSchools: string[] = [];
          for (const er of examResults) {
            const effSchoolId = er.student.schoolId || er.schoolId;
            if (effSchoolId && !er.schoolLogoData) {
              const check = await assertDualBrandingReadyForIssuance(effSchoolId);
              if (!check.ok) {
                blockedSchools.push(check.branding.schoolName || effSchoolId);
                continue;
              }
              await prisma.result.update({
                where: { id: er.id },
                data: {
                  published: true,
                  publishedAt: new Date(),
                  schoolLogoData: check.branding.logoData,
                  schoolLogoVersion: check.branding.logoVersion,
                  schoolLogoSha256: check.branding.logoSha256,
                },
              });
            } else {
              await prisma.result.update({
                where: { id: er.id },
                data: { published: true, publishedAt: er.publishedAt || new Date() },
              });
            }
            publishedCount += 1;
          }
          await prisma.examination.update({
            where: { id: data.examinationId },
            data: { resultsPublished: publishedCount > 0 },
          });
          return NextResponse.json({
            success: true,
            publishedCount,
            blockedCount: blockedSchools.length,
            ...(blockedSchools.length > 0
              ? { warning: `${SCHOOL_LOGO_PENDING_MESSAGE} for: ${Array.from(new Set(blockedSchools)).join(', ')}` }
              : {}),
          });
        }
        await prisma.result.updateMany({
          where: { examinationId: data.examinationId },
          data: { published: false, publishedAt: null },
        });
        await prisma.examination.update({
          where: { id: data.examinationId },
          data: { resultsPublished: false },
        });
        return NextResponse.json({ success: true });
      }
      if (action === 'create_manual') {
        const reg = await prisma.registration.findFirst({
          where: { regNumber: data.regNumber },
          include: { examination: true, admitCard: true, student: { select: { schoolId: true } } },
        });
        if (!reg) return NextResponse.json({ error: 'Registration number not found.' }, { status: 404 });
        const effSchoolId = reg.student.schoolId || reg.schoolId;
        let logoSnap: { schoolLogoData?: string | null; schoolLogoVersion?: number | null; schoolLogoSha256?: string | null } = {};
        if (Boolean(data.published) && effSchoolId) {
          const check = await resolveSchoolBrandingForSchoolId(effSchoolId);
          if (check.isApproved && check.logoData) {
            logoSnap = {
              schoolLogoData: check.logoData,
              schoolLogoVersion: check.logoVersion,
              schoolLogoSha256: check.logoSha256,
            };
          }
        }
        const marks = Number(data.marksObtained);
        const total = Number(data.totalMarks || reg.examination.totalMarks);
        const pct = Math.round((marks / total) * 10000) / 100;
        const item = await prisma.result.upsert({
          where: { registrationId: reg.id },
          update: {
            marksObtained: marks,
            totalMarks: total,
            percentage: pct,
            published: Boolean(data.published),
            ...(logoSnap.schoolLogoData ? logoSnap : {}),
          },
          create: {
            registrationId: reg.id,
            studentId: reg.studentId,
            examinationId: reg.examinationId,
            schoolId: effSchoolId,
            rollNumber: reg.admitCard?.rollNumber || reg.regNumber,
            classLevel: reg.classLevel,
            marksObtained: marks,
            totalMarks: total,
            percentage: pct,
            status: pct >= 40 ? 'PASS' : 'FAIL',
            published: Boolean(data.published),
            publishedAt: data.published ? new Date() : null,
            ...logoSnap,
          },
        });
        await recalculateRanksForExamination(reg.examinationId);
        return NextResponse.json({ success: true, item });
      }
    }

    // CERTIFICATES — STRICTLY SUPER_ADMIN ONLY (student, bulk & teacher appreciation)
    if (entity === 'certificates') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin is authorised to issue or revoke certificates.' },
          { status: 403 }
        );
      }
      if (action === 'issue_for_teacher') {
        const teacher = await prisma.schoolTeacher.findUnique({
          where: { id: String(data.schoolTeacherId || '') },
          include: { school: true },
        });
        if (!teacher) return NextResponse.json({ error: 'Teacher not found.' }, { status: 404 });

        // Enforce dual branding: approved school logo required & frozen on issued certificate!
        const brandingCheck = await assertDualBrandingReadyForIssuance(teacher.schoolId);
        if (!brandingCheck.ok) {
          return NextResponse.json(
            { error: brandingCheck.error, code: 'SCHOOL_LOGO_PENDING_VERIFICATION' },
            { status: brandingCheck.status }
          );
        }

        const certNo = generateCertificateNumber('TEACHER_APPRECIATION');
        const verifyCode = generateVerificationCode();
        const achievementText =
          String(data.achievementText || '').trim() ||
          `In grateful recognition of exemplary dedication, academic mentoring, and valuable cooperation with The Imperial Express in conducting Olympiad assessments at ${teacher.school.schoolName} during Session 2026–27.`;

        const item = await prisma.certificate.create({
          data: {
            certificateNumber: certNo,
            verificationCode: verifyCode,
            schoolId: teacher.schoolId,
            schoolTeacherId: teacher.id,
            category: 'TEACHER_APPRECIATION',
            recipientName: teacher.fullName,
            schoolName: teacher.school.schoolName,
            examinationTitle: 'Annual Institutional Cooperation Honour',
            achievementText,
            rankText: `${teacher.designation} • ${teacher.subject}`,
            academicSession: '2026-27',
            schoolLogoData: brandingCheck.branding.logoData,
            schoolLogoVersion: brandingCheck.branding.logoVersion,
            schoolLogoSha256: brandingCheck.branding.logoSha256,
            brandingStatus: 'DUAL_BRANDED',
          },
        });

        await sendEmailNotification({
          to: teacher.email,
          subject: `Teacher Appreciation Certificate Issued – ${certNo} | THE IMPERIAL EXPRESS`,
          message: `Dear ${teacher.fullName},\n\nThank you for your exemplary cooperation and mentorship with THE IMPERIAL EXPRESS.\n\nYour official Teacher Appreciation Certificate has been issued by the Super Admin:\nCertificate Number: ${certNo}\nVerification ID   : ${verifyCode}\n\nVerify online at: ${buildVerifyUrl(verifyCode, 'certificate', req)}\n\nWarm regards,\nSuper Admin – THE IMPERIAL EXPRESS`,
        });

        await writeAuditLog({
          userId: session.userId,
          action: 'TEACHER_CERTIFICATE_ISSUED',
          entity: 'Certificate',
          entityId: item.id,
          details: { teacherCode: teacher.teacherCode, schoolCode: teacher.school.schoolCode, verifyCode, logoVersion: brandingCheck.branding.logoVersion },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'issue_for_registration') {
        const reg = await prisma.registration.findUnique({
          where: { id: String(data.registrationId || '') },
          include: {
            student: { include: { user: true, school: { select: { id: true, schoolName: true, schoolCode: true } } } },
            examination: true,
            result: true,
          },
        });
        if (!reg) return NextResponse.json({ error: 'Registration not found.' }, { status: 404 });

        // Strict Student ID -> School ID mapping check!
        const effectiveSchoolId = reg.student.schoolId || reg.schoolId;
        if (reg.student.schoolId && reg.schoolId && reg.student.schoolId !== reg.schoolId) {
          return NextResponse.json({ error: 'Cross-school student mismatch detected. Resolve before issuing.' }, { status: 409 });
        }

        const brandingCheck = await assertDualBrandingReadyForIssuance(effectiveSchoolId, {
          allowIndependentWithoutSchool: true,
        });
        if (!brandingCheck.ok) {
          return NextResponse.json(
            { error: brandingCheck.error, code: 'SCHOOL_LOGO_PENDING_VERIFICATION' },
            { status: brandingCheck.status }
          );
        }

        const cat = String(data.category || 'MERIT').toUpperCase();
        const certNo = generateCertificateNumber(cat);
        const verifyCode = generateVerificationCode();
        const pctText = reg.result
          ? `${reg.result.percentage}% (${reg.result.marksObtained}/${reg.result.totalMarks})`
          : 'verified participation';

        const item = await prisma.certificate.create({
          data: {
            certificateNumber: certNo,
            verificationCode: verifyCode,
            studentId: reg.studentId,
            schoolId: effectiveSchoolId,
            examinationId: reg.examinationId,
            resultId: reg.result?.id || null,
            category: cat,
            recipientName: reg.student.fullName,
            schoolName: reg.student.school?.schoolName || reg.student.schoolName,
            classLevel: reg.classLevel,
            examinationTitle: reg.examination.title,
            achievementText: `For demonstrating commendable scholastic performance (${pctText}) in ${reg.examination.title} (Session ${reg.academicSession}).`,
            rankText: reg.result?.nationalRank ? `National Rank #${reg.result.nationalRank}` : null,
            academicSession: reg.academicSession,
            schoolLogoData: brandingCheck.branding.logoData,
            schoolLogoVersion: brandingCheck.branding.logoVersion || null,
            schoolLogoSha256: brandingCheck.branding.logoSha256,
            brandingStatus: brandingCheck.branding.isApproved ? 'DUAL_BRANDED' : 'IMPERIAL_ONLY',
          },
        });

        await sendEmailNotification({
          to: reg.student.user.email,
          templateCode: 'CERT_ISSUED',
          vars: {
            name: reg.student.fullName,
            category: cat,
            certNumber: certNo,
            verifyCode,
          },
        });

        await writeAuditLog({
          userId: session.userId,
          action: 'CERTIFICATE_ISSUED',
          entity: 'Certificate',
          entityId: item.id,
          details: { studentUid: reg.student.studentUid, regNumber: reg.regNumber, category: cat, verifyCode, schoolLogoVersion: brandingCheck.branding.logoVersion },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'reissue') {
        const oldCert = await prisma.certificate.findUnique({
          where: { id: String(id || '') },
          include: { student: { select: { schoolId: true } } },
        });
        if (!oldCert) return NextResponse.json({ error: 'Original certificate not found.' }, { status: 404 });
        const effSchoolId = oldCert.student?.schoolId || oldCert.schoolId;
        const brandingCheck = await assertDualBrandingReadyForIssuance(effSchoolId, {
          allowIndependentWithoutSchool: true,
        });
        if (!brandingCheck.ok) {
          return NextResponse.json(
            { error: brandingCheck.error, code: 'SCHOOL_LOGO_PENDING_VERIFICATION' },
            { status: brandingCheck.status }
          );
        }
        const reason = String(data.reason || 'Authorized reissue with updated school branding').trim().slice(0, 240);
        const newCertNo = generateCertificateNumber(oldCert.category);
        const newVerifyCode = generateVerificationCode();

        const [, reissued] = await prisma.$transaction([
          prisma.certificate.update({
            where: { id: oldCert.id },
            data: { revoked: true, revokedReason: `Superseded by authorized reissue ${newCertNo}: ${reason}` },
          }),
          prisma.certificate.create({
            data: {
              certificateNumber: newCertNo,
              verificationCode: newVerifyCode,
              studentId: oldCert.studentId,
              schoolId: effSchoolId,
              schoolTeacherId: oldCert.schoolTeacherId,
              examinationId: oldCert.examinationId,
              resultId: oldCert.resultId,
              templateId: oldCert.templateId,
              category: oldCert.category,
              recipientName: oldCert.recipientName,
              schoolName: oldCert.schoolName,
              classLevel: oldCert.classLevel,
              examinationTitle: oldCert.examinationTitle,
              achievementText: oldCert.achievementText,
              rankText: oldCert.rankText,
              academicSession: oldCert.academicSession,
              schoolLogoData: brandingCheck.branding.logoData,
              schoolLogoVersion: brandingCheck.branding.logoVersion || null,
              schoolLogoSha256: brandingCheck.branding.logoSha256,
              brandingStatus: brandingCheck.branding.isApproved ? 'DUAL_BRANDED' : 'IMPERIAL_ONLY',
              reissuedFromId: oldCert.id,
              reissuedReason: reason,
            },
          }),
        ]);
        await writeAuditLog({
          userId: session.userId,
          action: 'CERTIFICATE_REISSUED',
          entity: 'Certificate',
          entityId: reissued.id,
          previousValues: { oldCertId: oldCert.id, oldCertNo: oldCert.certificateNumber, oldLogoVersion: oldCert.schoolLogoVersion },
          newValues: { newCertNo, newVerifyCode, newLogoVersion: brandingCheck.branding.logoVersion, reason },
        });
        return NextResponse.json({ success: true, item: reissued });
      }
      if (action === 'revoke') {
        const item = await prisma.certificate.update({
          where: { id },
          data: { revoked: true, revokedReason: data.reason || 'Revoked by administrator' },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'bulk_issue') {
        const results = await prisma.result.findMany({
          where: { examinationId: data.examinationId, published: true },
          include: { student: { include: { user: true, school: { select: { schoolName: true } } } }, examination: true },
        });
        let issued = 0;
        const blockedSchools = new Set<string>();
        for (const r of results) {
          const exists = await prisma.certificate.findFirst({ where: { resultId: r.id, revoked: false } });
          if (exists) continue;
          const effSchoolId = r.student.schoolId || r.schoolId;
          const brandingCheck = await assertDualBrandingReadyForIssuance(effSchoolId, {
            allowIndependentWithoutSchool: true,
          });
          if (!brandingCheck.ok) {
            blockedSchools.add(brandingCheck.branding.schoolName || effSchoolId || 'Unknown');
            continue;
          }
          const cat = r.percentage >= 90 ? 'EXCELLENCE' : r.percentage >= 75 ? 'MERIT' : r.percentage >= 60 ? 'ACHIEVEMENT' : 'PARTICIPATION';
          const certNo = generateCertificateNumber(cat);
          const verifyCode = generateVerificationCode();
          await prisma.certificate.create({
            data: {
              certificateNumber: certNo,
              verificationCode: verifyCode,
              studentId: r.studentId,
              schoolId: effSchoolId,
              examinationId: r.examinationId,
              resultId: r.id,
              category: cat,
              recipientName: r.student.fullName,
              schoolName: r.student.school?.schoolName || r.student.schoolName,
              classLevel: r.classLevel,
              examinationTitle: r.examination.title,
              achievementText: `For achieving ${r.percentage}% (${r.marksObtained}/${r.totalMarks}) in ${r.examination.title}.`,
              rankText: r.nationalRank ? `National Rank #${r.nationalRank}` : null,
              academicSession: r.examination.academicSession,
              schoolLogoData: brandingCheck.branding.logoData,
              schoolLogoVersion: brandingCheck.branding.logoVersion || null,
              schoolLogoSha256: brandingCheck.branding.logoSha256,
              brandingStatus: brandingCheck.branding.isApproved ? 'DUAL_BRANDED' : 'IMPERIAL_ONLY',
            },
          });
          issued += 1;
        }
        return NextResponse.json({
          success: true,
          issued,
          blockedCount: blockedSchools.size,
          ...(blockedSchools.size > 0
            ? { warning: `${SCHOOL_LOGO_PENDING_MESSAGE} for: ${Array.from(blockedSchools).join(', ')}` }
            : {}),
        });
      }
      const item = await prisma.certificate.create({
        data: {
          certificateNumber: generateCertificateNumber(data.category || 'MERIT'),
          verificationCode: generateVerificationCode(),
          category: data.category || 'MERIT',
          recipientName: data.recipientName,
          schoolName: data.schoolName || null,
          classLevel: data.classLevel || null,
          examinationTitle: data.examinationTitle || null,
          achievementText: data.achievementText,
          rankText: data.rankText || null,
          academicSession: data.academicSession || '2026-27',
        },
      });
      return NextResponse.json({ success: true, item });
    }

    // AWARDS CRUD
    if (entity === 'awards') {
      if (action === 'delete') { await prisma.award.delete({ where: { id } }); return NextResponse.json({ success: true }); }
      if (action === 'toggle_approve') {
        return NextResponse.json({ success: true, item: await prisma.award.update({ where: { id }, data: { approved: Boolean(data.approved), featured: Boolean(data.featured) } }) });
      }
      const item = await prisma.award.create({
        data: {
          title: data.title,
          studentName: data.studentName,
          schoolName: data.schoolName,
          classLevel: data.classLevel || '8',
          examinationName: data.examinationName || 'IEMO 2026-27',
          category: data.category || 'NATIONAL_TOPPER',
          rank: data.rank || 'Rank 1',
          medal: data.medal || 'GOLD',
          achievementText: data.achievementText || null,
          approved: Boolean(data.approved),
          featured: Boolean(data.featured),
        },
      });
      return NextResponse.json({ success: true, item });
    }

    // RESOURCES CRUD
    if (entity === 'resources') {
      if (action === 'delete') { await prisma.resource.delete({ where: { id } }); return NextResponse.json({ success: true }); }
      const item = await prisma.resource.create({
        data: {
          title: data.title,
          category: data.category || 'SAMPLE_PAPER',
          classLevel: data.classLevel || null,
          subject: data.subject || 'General',
          fileUrl: data.fileUrl || `/api/resources/generated/${slugify(data.title)}`,
          fileName: data.fileName || `${slugify(data.title)}.pdf`,
          fileSize: data.fileSize || '220 KB',
          description: data.description || null,
          accessLevel: data.accessLevel || 'PUBLIC',
          published: true,
        },
      });
      return NextResponse.json({ success: true, item });
    }

    // ANNOUNCEMENTS CRUD (respects Draft vs Publish!)
    if (entity === 'announcements') {
      if (action === 'delete') { await prisma.announcement.delete({ where: { id } }); return NextResponse.json({ success: true }); }
      const item = await prisma.announcement.create({
        data: {
          title: data.title,
          slug: `${slugify(data.title)}-${Date.now().toString(36)}`,
          category: data.category || 'EXAM',
          summary: data.summary,
          content: data.content || data.summary,
          important: Boolean(data.important),
          pinned: Boolean(data.pinned),
          published: data.published === false ? false : true,
        },
      });
      await writeAuditLog({ userId: session.userId, action: 'ANNOUNCEMENT_CREATED', entity: 'Announcement', entityId: item.id, newValues: { title: item.title, published: item.published } });
      return NextResponse.json({ success: true, item });
    }

    // GALLERY CRUD (respects Draft vs Publish!)
    if (entity === 'gallery') {
      if (action === 'delete') { await prisma.galleryItem.delete({ where: { id } }); return NextResponse.json({ success: true }); }
      const item = await prisma.galleryItem.create({
        data: {
          title: data.title,
          category: data.category || 'CEREMONY',
          imageUrl: data.imageUrl || '/images/gallery-ceremony.svg',
          caption: data.caption || null,
          eventDate: data.eventDate || '2026',
          published: data.published === false ? false : true,
        },
      });
      await writeAuditLog({ userId: session.userId, action: 'GALLERY_CREATED', entity: 'GalleryItem', entityId: item.id, newValues: { title: item.title, published: item.published } });
      return NextResponse.json({ success: true, item });
    }

    // CMS PAGES & FULL WEBSITE SECTION CONTENT — STRICTLY SUPER_ADMIN ONLY
    if (entity === 'cms') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin has permission to edit website content and sections.' },
          { status: 403 }
        );
      }
      if (action === 'save_site_content') {
        const values = (data.values || {}) as Record<string, string>;
        const allowedKeys = Object.keys(SITE_CONTENT_DEFAULTS);
        const ops = allowedKeys
          .filter((k) => typeof values[k] === 'string')
          .map((key) =>
            prisma.systemSetting.upsert({
              where: { key },
              update: { value: values[key].trim(), group: 'CONTENT' },
              create: {
                key,
                value: values[key].trim(),
                group: 'CONTENT',
                description: SITE_CONTENT_DEFAULTS[key].description,
              },
            })
          );
        await prisma.$transaction(ops);
        await writeAuditLog({
          userId: session.userId,
          action: 'SITE_CONTENT_UPDATED',
          entity: 'SystemSetting',
          details: { fieldsUpdated: ops.length },
        });
        return NextResponse.json({ success: true, updated: ops.length });
      }
      const slug = String(data.slug || '').toLowerCase().trim().replace(/[^a-z0-9-]/g, '-');
      if (!slug) return NextResponse.json({ error: 'A valid page slug is required.' }, { status: 400 });
      const item = await prisma.cmsPage.upsert({
        where: { slug },
        update: {
          title: data.title,
          subtitle: data.subtitle || null,
          content: data.content,
          heroBadge: data.heroBadge || null,
          metaTitle: data.metaTitle || null,
          metaDescription: data.metaDescription || null,
        },
        create: {
          slug,
          title: data.title,
          subtitle: data.subtitle || null,
          content: data.content,
          heroBadge: data.heroBadge || null,
          metaTitle: data.metaTitle || null,
          metaDescription: data.metaDescription || null,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'CMS_PAGE_UPDATED',
        entity: 'CmsPage',
        entityId: item.id,
        details: { slug },
      });
      return NextResponse.json({ success: true, item });
    }

    // FAQS CRUD (respects Draft vs Publish!)
    if (entity === 'faqs') {
      if (action === 'delete') { await prisma.faq.delete({ where: { id } }); return NextResponse.json({ success: true }); }
      const item = action === 'update'
        ? await prisma.faq.update({ where: { id }, data: { category: data.category, question: data.question, answer: data.answer, ...(typeof data.published === 'boolean' ? { published: data.published } : {}) } })
        : await prisma.faq.create({ data: { category: data.category || 'General', question: data.question, answer: data.answer, published: data.published === false ? false : true } });
      await writeAuditLog({ userId: session.userId, action: `FAQ_${action.toUpperCase()}`, entity: 'Faq', entityId: item.id, newValues: { question: item.question, published: item.published } });
      return NextResponse.json({ success: true, item });
    }

    // CONTACT ENQUIRIES REPLY
    if (entity === 'enquiries') {
      const item = await prisma.contactEnquiry.update({
        where: { id },
        data: { status: data.status || 'RESOLVED', reply: data.reply || null, repliedAt: new Date() },
      });
      return NextResponse.json({ success: true, item });
    }

    // SUPPORT TICKETS REPLY / STATUS
    if (entity === 'tickets') {
      if (action === 'reply') {
        await prisma.supportTicketReply.create({
          data: {
            ticketId: id,
            userId: session.userId,
            senderName: session.name,
            senderRole: session.role,
            message: data.message,
          },
        });
        await prisma.supportTicket.update({ where: { id }, data: { status: data.status || 'IN_PROGRESS' } });
        return NextResponse.json({ success: true });
      }
      await prisma.supportTicket.update({ where: { id }, data: { status: data.status } });
      return NextResponse.json({ success: true });
    }

    // NOTIFICATION TEMPLATES & TEST EMAIL
    if (entity === 'notifications' && action === 'update_template') {
      const item = await prisma.notificationTemplate.update({
        where: { id },
        data: { subject: data.subject, body: data.body, isActive: Boolean(data.isActive) },
      });
      return NextResponse.json({ success: true, item });
    }
    if (entity === 'notifications' && action === 'test_email') {
      const to = String(data.to || 'info@theimperialexpress.com').trim();
      const res = await sendEmailNotification({
        to,
        subject: 'SMTP Test Notification | THE IMPERIAL EXPRESS',
        message: `This is a test verification email triggered by ${session.name} (${session.role}) from the Administration Panel at ${new Date().toLocaleString('en-IN')}.`,
      });
      return NextResponse.json({ success: true, ...res });
    }

    // ALL USERS MANAGEMENT (Super Admin only for reset/block/unlock/create)
    if (entity === 'users') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'Only the Super Admin can manage user credentials, lockouts, and access.' }, { status: 403 });
      }
      if (action === 'toggle_active') {
        const nextActive = Boolean(data.isActive);
        if (id === session.userId && !nextActive) {
          return NextResponse.json({ error: 'You cannot block or deactivate your own active Super Admin account.' }, { status: 400 });
        }
        if (!nextActive) {
          const target = await prisma.user.findUnique({ where: { id }, select: { role: true } });
          if (target?.role === 'SUPER_ADMIN') {
            const count = await prisma.user.count({ where: { role: 'SUPER_ADMIN', isActive: true } });
            if (count <= 1) {
              return NextResponse.json({ error: 'Cannot block the last active Super Admin account.' }, { status: 400 });
            }
          }
        }
        const updated = await prisma.user.update({
          where: { id },
          data: { isActive: nextActive },
          select: { id: true, email: true, isActive: true },
        });
        await writeAuditLog({
          userId: session.userId,
          targetUserId: id,
          targetEmail: updated.email,
          action: nextActive ? 'USER_UNBLOCKED' : 'USER_BLOCKED',
          entity: 'User',
          entityId: id,
          details: { email: updated.email },
        });
        return NextResponse.json({ success: true, item: updated });
      }
      if (action === 'unlock') {
        const updated = await prisma.user.update({
          where: { id },
          data: { failedLoginCount: 0, lockedUntil: null },
          select: { id: true, email: true },
        });
        await writeAuditLog({ userId: session.userId, action: 'USER_UNLOCKED', entity: 'User', entityId: id, details: { email: updated.email } });
        return NextResponse.json({ success: true, item: updated });
      }
      if (action === 'generate_temp_password') {
        const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        const lower = 'abcdefghijkmnopqrstuvwxyz';
        const digits = '23456789';
        const syms = '@#$!&*';
        const all = upper + lower + digits + syms;
        const pick = (set: string) => set[crypto.randomInt(set.length)];
        const chars = [pick(upper), pick(lower), pick(digits), pick(syms)];
        for (let i = 0; i < 8; i++) chars.push(pick(all));
        for (let i = chars.length - 1; i > 0; i--) {
          const j = crypto.randomInt(i + 1);
          [chars[i], chars[j]] = [chars[j], chars[i]];
        }
        const tempPassword = chars.join('');
        const updated = await prisma.user.update({
          where: { id },
          data: { passwordHash: await hashPassword(tempPassword), failedLoginCount: 0, lockedUntil: null },
          select: { id: true, email: true, name: true },
        });
        await writeAuditLog({
          userId: session.userId,
          action: 'ADMIN_TEMP_PASSWORD_GENERATED',
          entity: 'User',
          entityId: id,
          details: { email: updated.email },
        });
        await sendEmailNotification({
          to: updated.email,
          subject: 'Temporary Password Issued | THE IMPERIAL EXPRESS',
          message: `Dear ${updated.name},\n\nA temporary password has been generated by the Super Admin for your account. Please sign in and change it immediately from your Profile section.\n\nIf you did not request this reset, contact info@theimperialexpress.com.`,
        });
        return NextResponse.json({ success: true, email: updated.email, name: updated.name, tempPassword });
      }
      if (action === 'reset_password') {
        const newPw = String(data.newPassword || '').trim();
        if (newPw.length < 8) {
          return NextResponse.json({ error: 'New password must be at least 8 characters.' }, { status: 400 });
        }
        const updated = await prisma.user.update({
          where: { id },
          data: { passwordHash: await hashPassword(newPw), failedLoginCount: 0, lockedUntil: null },
          select: { id: true, email: true, name: true },
        });
        await writeAuditLog({
          userId: session.userId,
          action: 'ADMIN_PASSWORD_RESET',
          entity: 'User',
          entityId: id,
          details: { email: updated.email },
        });
        await sendEmailNotification({
          to: updated.email,
          subject: 'Your Account Password Has Been Reset | THE IMPERIAL EXPRESS',
          message: `Dear ${updated.name},\n\nYour password for THE IMPERIAL EXPRESS portal was reset by the Super Admin.\nIf you did not request this change, please contact info@theimperialexpress.com immediately.`,
        });
        return NextResponse.json({ success: true, item: updated });
      }
      const cleanEmail = String(data.email || '').toLowerCase().trim();
      const cleanName = String(data.name || '').trim();
      const cleanPw = String(data.password || '').trim();
      if (!cleanName || !cleanEmail) {
        return NextResponse.json({ error: 'Full name and email address are required.' }, { status: 400 });
      }
      if (cleanPw && cleanPw.length < 8) {
        return NextResponse.json({ error: 'Initial password must be at least 8 characters long.' }, { status: 400 });
      }
      const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail }, select: { id: true } });
      if (existingUser) {
        return NextResponse.json({ error: `An account with email ${cleanEmail} already exists.` }, { status: 409 });
      }
      const initialPw = cleanPw || crypto.randomBytes(8).toString('base64url');
      const user = await prisma.user.create({
        data: {
          name: cleanName,
          email: cleanEmail,
          mobile: data.mobile ? String(data.mobile).trim() : null,
          role: data.role || 'EXAM_MANAGER',
          passwordHash: await hashPassword(initialPw),
          emailVerified: true,
          mustChangePassword: !cleanPw,
        },
        select: { id: true, name: true, email: true, role: true },
      });
      await writeAuditLog({ userId: session.userId, targetUserId: user.id, targetEmail: user.email, action: 'STAFF_USER_CREATED', entity: 'User', entityId: user.id, details: { email: user.email, role: user.role } });
      return NextResponse.json({ success: true, item: user, generatedPassword: cleanPw ? undefined : initialPw });
    }

    // SYSTEM SETTINGS, COUPONS, CLASSES, SUBJECTS, CENTRES — STRICTLY SUPER_ADMIN ONLY
    if (entity === 'settings') {
      if (session.role !== 'SUPER_ADMIN') {
        return NextResponse.json(
          { error: 'Only the Super Admin can modify global system settings.' },
          { status: 403 }
        );
      }
      if (action === 'update_setting') {
        await prisma.systemSetting.upsert({
          where: { key: data.key },
          update: { value: String(data.value) },
          create: { key: data.key, value: String(data.value), group: data.group || 'GENERAL' },
        });
        await writeAuditLog({
          userId: session.userId,
          action: 'SETTING_UPDATED',
          entity: 'SystemSetting',
          details: { key: data.key },
        });
        return NextResponse.json({ success: true });
      }
      if (action === 'create_coupon') {
        const item = await prisma.coupon.create({
          data: {
            code: String(data.code).toUpperCase().trim(),
            description: data.description || null,
            discountType: data.discountType || 'FIXED',
            discountValue: Number(data.discountValue),
            minAmount: Number(data.minAmount || 0),
            maxUses: Number(data.maxUses || 500),
            isActive: true,
          },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'delete_coupon') {
        await prisma.coupon.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      if (action === 'create_class') {
        const item = await prisma.classLevel.create({
          data: { code: String(data.code), label: `Class ${data.code}`, sortOrder: Number(data.code) || 10, isActive: true },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'delete_class') {
        await prisma.classLevel.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      if (action === 'create_subject') {
        const item = await prisma.subject.create({
          data: {
            code: String(data.code).toUpperCase().trim(),
            name: String(data.name).trim(),
            description: data.description || null,
            isActive: true,
          },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'toggle_subject') {
        const item = await prisma.subject.update({
          where: { id },
          data: { isActive: Boolean(data.isActive) },
        });
        return NextResponse.json({ success: true, item });
      }
      if (action === 'delete_subject') {
        await prisma.subject.delete({ where: { id } });
        return NextResponse.json({ success: true });
      }
      if (action === 'create_centre') {
        const item = await prisma.examCentre.create({
          data: {
            code: String(data.code).toUpperCase(),
            name: data.name,
            address: data.address,
            city: data.city,
            district: data.district || data.city,
            state: data.state,
            pinCode: data.pinCode,
            capacity: Number(data.capacity || 300),
          },
        });
        return NextResponse.json({ success: true, item });
      }
    }

    return NextResponse.json({ error: 'Unsupported action or entity.' }, { status: 400 });
  } catch (err) {
    console.error('Admin manage POST error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Operation failed.' }, { status: 500 });
  }
}
