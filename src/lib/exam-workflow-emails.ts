import prisma from './prisma';
import { sendEmailNotification } from './notifications';

function appBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || 'https://theimperialexpress.com').replace(/\/+$/, '');
}

/**
 * Send official Result Publication emails to relevant registered Schools
 * (and to Students ONLY if Super Admin explicitly enabled notify_students_on_result_publish).
 */
export async function dispatchResultPublishedEmails(resultIds: string[]) {
  if (resultIds.length === 0) return { schoolsSent: 0, studentsSent: 0, studentEmailsEnabled: false };

  const base = appBaseUrl();
  const setting = await prisma.systemSetting.findUnique({ where: { key: 'notify_students_on_result_publish' } }).catch(() => null);
  const studentEmailsEnabled = setting?.value === 'true';

  const results = await prisma.result.findMany({
    where: { id: { in: resultIds }, published: true },
    include: {
      student: {
        include: {
          user: { select: { email: true } },
          school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true } },
        },
      },
      examination: { select: { title: true, shortTitle: true } },
    },
  });

  const schoolGroups = new Map<
    string,
    { schoolCode: string; schoolName: string; schoolEmail: string; count: number; exams: Set<string> }
  >();

  let studentsSent = 0;
  for (const r of results) {
    const sch = r.student.school;
    if (sch?.id && sch.schoolEmail) {
      const grp = schoolGroups.get(sch.id) || {
        schoolCode: sch.schoolCode,
        schoolName: sch.schoolName,
        schoolEmail: sch.schoolEmail,
        count: 0,
        exams: new Set<string>(),
      };
      grp.count += 1;
      grp.exams.add(r.examination.title);
      schoolGroups.set(sch.id, grp);
    }

    if (studentEmailsEnabled && r.student.user?.email) {
      const res = await sendEmailNotification({
        to: r.student.user.email,
        subject: `Result Published – ${r.examination.shortTitle} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${r.student.fullName},`,
          '',
          `Your result for ${r.examination.title} has been officially published.`,
          `Roll Number: ${r.rollNumber}`,
          `Percentage: ${r.percentage}% | Status: ${r.status}`,
          '',
          `Log in to your Student Dashboard to view and download your official Report Card:`,
          `${base}/login/student`,
          '',
          `Regards,`,
          `THE IMPERIAL EXPRESS`,
        ].join('\n'),
      }).catch(() => ({ status: 'FAILED' as const }));
      if (res.status === 'SENT') studentsSent += 1;
    }
  }

  let schoolsSent = 0;
  for (const grp of schoolGroups.values()) {
    const res = await sendEmailNotification({
      to: grp.schoolEmail,
      subject: `Results Published – Please Log In to Your School Portal | THE IMPERIAL EXPRESS`,
      message: [
        `Dear ${grp.schoolName} Team,`,
        '',
        `Official examination results have been published by the Super Admin.`,
        '',
        `School Name        : ${grp.schoolName}`,
        `School ID          : ${grp.schoolCode}`,
        `Examination(s)     : ${Array.from(grp.exams).join(', ')}`,
        `Results Published  : ${grp.count}`,
        '',
        `Please log in to your authenticated School Portal to view and download your students' Report Cards:`,
        `${base}/login/school`,
        '',
        `Regards,`,
        `THE IMPERIAL EXPRESS`,
      ].join('\n'),
    }).catch(() => ({ status: 'FAILED' as const }));
    if (res.status === 'SENT') schoolsSent += 1;
  }

  return { schoolsSent, studentsSent, studentEmailsEnabled };
}

/**
 * STRICT RULE 12:
 * Certificate Issued notifications go EXCLUSIVELY to registered Schools.
 * NEVER send certificate emails to students!
 */
export async function dispatchSchoolCertificateEmails(certificateIds: string[]) {
  if (certificateIds.length === 0) return { schoolsSent: 0, schoolsFailed: 0 };

  const base = appBaseUrl();
  const certs = await prisma.certificate.findMany({
    where: { id: { in: certificateIds }, revoked: false },
    include: {
      school: { select: { id: true, schoolCode: true, schoolName: true, schoolEmail: true } },
      examination: { select: { title: true } },
    },
  });

  const groups = new Map<
    string,
    { schoolCode: string; schoolName: string; schoolEmail: string; exams: Set<string>; certIds: string[] }
  >();

  for (const c of certs) {
    if (!c.school?.id || !c.school.schoolEmail) continue;
    if (c.schoolEmailStatus === 'SENT') continue; // duplicate-safe
    const grp = groups.get(c.school.id) || {
      schoolCode: c.school.schoolCode,
      schoolName: c.school.schoolName,
      schoolEmail: c.school.schoolEmail,
      exams: new Set<string>(),
      certIds: [],
    };
    grp.exams.add(c.examination?.title || c.examinationTitle || 'Merit-Based Scholastic Assessment');
    grp.certIds.push(c.id);
    groups.set(c.school.id, grp);
  }

  let schoolsSent = 0;
  let schoolsFailed = 0;

  for (const grp of groups.values()) {
    const res = await sendEmailNotification({
      to: grp.schoolEmail,
      subject: 'Certificates Issued – Please Log In to Your School Portal | THE IMPERIAL EXPRESS',
      message: [
        `Dear ${grp.schoolName} Team,`,
        '',
        `We are pleased to inform you that certificates for your eligible students have been automatically generated and officially issued.`,
        '',
        `School Name              : ${grp.schoolName}`,
        `School ID                : ${grp.schoolCode}`,
        `Examination Name         : ${Array.from(grp.exams).join(', ')}`,
        `Certificates Issued      : ${grp.certIds.length}`,
        `Availability Status      : Available in School Portal`,
        '',
        `Please log in to your authenticated School Portal to view and download your students' certificates:`,
        `${base}/login/school`,
        '',
        `For support, contact info@theimperialexpress.com or +91 9217106881.`,
        '',
        `Regards,`,
        `THE IMPERIAL EXPRESS – Assessment Council`,
      ].join('\n'),
    }).catch((err) => ({
      delivered: false,
      status: 'FAILED' as const,
      error: err instanceof Error ? err.message : 'Email error',
    }));

    await prisma.certificate.updateMany({
      where: { id: { in: grp.certIds } },
      data: {
        schoolEmailStatus: res.status,
        ...(res.status === 'SENT'
          ? { schoolEmailSentAt: new Date(), schoolEmailError: null }
          : { schoolEmailError: ('error' in res ? res.error : null) || null }),
      },
    });

    if (res.status === 'SENT') schoolsSent += 1;
    else schoolsFailed += 1;
  }

  return { schoolsSent, schoolsFailed };
}
