import prisma from './prisma';
import { sendEmailNotification } from './notifications';
import { formatDate } from './utils';

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'https://theimperialexpress.com').replace(/\/+$/, '');
}

/**
 * Send official Admit Card release notifications ONLY for the specified released card IDs:
 *  A. Individual Student Email -> student's own registered email (only their own Admit Card link)
 *  B. School Notification Email -> ONE email per affected school's official email (NO bulk PDFs attached!)
 *
 * Strictly duplicate-safe: skips students whose studentEmailStatus is already 'SENT'.
 * Never notifies unrelated schools or students.
 */
export async function dispatchAdmitCardReleaseEmails(admitCardIds: string[]) {
  if (admitCardIds.length === 0) {
    return { studentsSent: 0, studentsFailed: 0, schoolsSent: 0, schoolsFailed: 0 };
  }

  const base = appBaseUrl();
  const cards = await prisma.admitCard.findMany({
    where: { id: { in: admitCardIds }, published: true },
    include: {
      student: {
        include: {
          user: { select: { email: true } },
          school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true } },
        },
      },
      examination: { select: { id: true, title: true, shortTitle: true, examDate: true, examTimeSlot: true } },
      registration: { select: { regNumber: true, classLevel: true, section: true } },
    },
  });

  let studentsSent = 0;
  let studentsFailed = 0;
  const schoolGroups = new Map<
    string,
    {
      schoolCode: string;
      schoolName: string;
      schoolEmail: string;
      examTitles: Set<string>;
      examDates: Set<string>;
      cardIds: string[];
    }
  >();

  // A. Individual student emails
  for (const ac of cards) {
    const school = ac.student.school;
    if (school?.id && school.schoolEmail) {
      const grp = schoolGroups.get(school.id) || {
        schoolCode: school.schoolCode,
        schoolName: school.schoolName,
        schoolEmail: school.schoolEmail,
        examTitles: new Set<string>(),
        examDates: new Set<string>(),
        cardIds: [],
      };
      grp.examTitles.add(`${ac.examination.title} (${ac.examination.shortTitle})`);
      grp.examDates.add(`${formatDate(ac.examination.examDate)} | ${ac.examination.examTimeSlot}`);
      if (ac.schoolEmailStatus !== 'SENT') {
        grp.cardIds.push(ac.id);
      }
      schoolGroups.set(school.id, grp);
    }

    // Never duplicate already-sent student email!
    if (ac.studentEmailStatus === 'SENT') continue;

    const studentEmail = ac.student.user?.email;
    if (!studentEmail) {
      await prisma.admitCard.update({
        where: { id: ac.id },
        data: { studentEmailStatus: 'FAILED', studentEmailError: 'No registered email address on file.' },
      });
      studentsFailed += 1;
      continue;
    }

    const res = await sendEmailNotification({
      to: studentEmail,
      subject: 'Your Admit Card Has Been Released – THE IMPERIAL EXPRESS',
      message: [
        `Dear ${ac.student.fullName},`,
        '',
        `Your official Admit Card for THE IMPERIAL EXPRESS – Merit-Based Scholastic Assessment has now been officially released by the Super Admin.`,
        '',
        `Student Name           : ${ac.student.fullName}`,
        `Student Registration ID: ${ac.registration.regNumber}`,
        `Unique Student ID      : ${ac.student.studentUid}`,
        `Roll Number            : ${ac.rollNumber}`,
        `School Name            : ${ac.issuedSchoolName || school?.schoolName || ac.student.schoolName}`,
        `Examination Name       : ${ac.examination.title} (${ac.examination.shortTitle})`,
        `Exam Date & Time       : ${formatDate(ac.examination.examDate)} | ${ac.examination.examTimeSlot}`,
        `Admit Card Status      : Available for Download`,
        '',
        `Secure Admit Card Download (sign in with your student account):`,
        `${base}/api/admit-cards/${ac.id}/pdf`,
        '',
        `Student Dashboard:`,
        `${base}/login/student`,
        '',
        `For security, please do not share this link. You can access only your own Admit Card.`,
        '',
        `Official Website: ${base}`,
        `Support Email: info@theimperialexpress.com`,
        `Phone: +91 9217106881`,
        '',
        `Warm regards,`,
        `THE IMPERIAL EXPRESS – Assessment Council`,
      ].join('\n'),
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'Student email error',
    }));

    await prisma.admitCard.update({
      where: { id: ac.id },
      data: {
        studentEmailStatus: res.status,
        ...(res.status === 'SENT' ? { studentEmailSentAt: new Date(), studentEmailError: null } : { studentEmailError: ('error' in res ? res.error : null) || null }),
      },
    });

    if (res.status === 'SENT') studentsSent += 1;
    else studentsFailed += 1;
  }

  // B. School notification emails (ONE email per affected school, NO bulk student PDFs attached!)
  let schoolsSent = 0;
  let schoolsFailed = 0;

  for (const grp of schoolGroups.values()) {
    if (grp.cardIds.length === 0) continue;

    const res = await sendEmailNotification({
      to: grp.schoolEmail,
      subject: 'Admit Cards Released – Please Log In to Your School Portal',
      message: [
        `Dear ${grp.schoolName} Team,`,
        '',
        `Admit Cards for your registered students have been officially released by the Super Admin of THE IMPERIAL EXPRESS.`,
        '',
        `School Name              : ${grp.schoolName}`,
        `School ID                : ${grp.schoolCode}`,
        `Students Released        : ${grp.cardIds.length}`,
        `Examination(s)           : ${Array.from(grp.examTitles).join(', ')}`,
        `Exam Schedule            : ${Array.from(grp.examDates).join(', ')}`,
        '',
        `Please log in to your authenticated School Portal to view and download your students' Admit Cards:`,
        `${base}/login/school`,
        '',
        `Note: For student privacy and security, individual Admit Card PDFs are not attached to this email. You can access only students registered under your School ID (${grp.schoolCode}).`,
        '',
        `Support Email: info@theimperialexpress.com`,
        `Phone: +91 9217106881`,
        '',
        `Warm regards,`,
        `THE IMPERIAL EXPRESS – Assessment Council`,
      ].join('\n'),
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'School email error',
    }));

    await prisma.admitCard.updateMany({
      where: { id: { in: grp.cardIds } },
      data: {
        schoolEmailStatus: res.status,
        ...(res.status === 'SENT' ? { schoolEmailSentAt: new Date(), schoolEmailError: null } : { schoolEmailError: ('error' in res ? res.error : null) || null }),
      },
    });

    if (res.status === 'SENT') schoolsSent += 1;
    else schoolsFailed += 1;
  }

  return { studentsSent, studentsFailed, schoolsSent, schoolsFailed };
}
