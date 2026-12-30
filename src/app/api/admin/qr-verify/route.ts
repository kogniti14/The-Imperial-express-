import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import prisma from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/auth';
import { buildVerifyUrl } from '@/lib/public-url';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const view = sp.get('view') || 'list';
  const q = (sp.get('q') || '').trim().toLowerCase();

  // Render QR preview image on demand for any canonical verify URL
  if (view === 'preview') {
    const code = sp.get('code') || '';
    const docType = (sp.get('docType') || '') as any;
    if (!code) return NextResponse.json({ error: 'Code required.' }, { status: 400 });
    const verifyUrl = buildVerifyUrl(code, docType || undefined, req);
    const dataUrl = await QRCode.toDataURL(verifyUrl, { width: 280, margin: 2 });
    return NextResponse.json({ verifyUrl, qrDataUrl: dataUrl });
  }

  const [students, certificates, admitCards, results, schools, scanLogs] = await Promise.all([
    prisma.studentProfile.findMany({
      select: {
        id: true, studentUid: true, fullName: true, schoolName: true, academicSession: true,
        user: { select: { isActive: true, profileStatus: true, dashboardAccessStatus: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.certificate.findMany({
      select: { id: true, certificateNumber: true, verificationCode: true, recipientName: true, category: true, revoked: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.admitCard.findMany({
      select: {
        id: true, rollNumber: true, qrCodeToken: true, published: true,
        student: { select: { fullName: true } },
        examination: { select: { shortTitle: true } },
      },
      orderBy: { generatedAt: 'desc' },
      take: 100,
    }),
    prisma.result.findMany({
      select: {
        id: true, rollNumber: true, published: true,
        student: { select: { fullName: true } },
        examination: { select: { shortTitle: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    }),
    prisma.school.findMany({
      select: { id: true, schoolCode: true, schoolName: true, status: true, udiseCode: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.auditLog.findMany({
      where: { action: 'QR_VERIFY' },
      orderBy: { createdAt: 'desc' },
      take: 60,
    }),
  ]);

  const records = [
    ...students.map((s) => ({
      id: s.id,
      type: 'student',
      label: 'Student ID Card',
      code: s.studentUid,
      title: s.fullName,
      subtitle: `${s.studentUid} • ${s.schoolName}`,
      status: !s.user.isActive || ['SUSPENDED', 'DISABLED'].includes(s.user.dashboardAccessStatus || '')
        ? 'REVOKED'
        : s.user.profileStatus === 'COMPLETED'
        ? 'VERIFIED'
        : 'PENDING',
      verifyUrl: buildVerifyUrl(s.studentUid, 'student', req),
      pdfUrl: `/api/students/${encodeURIComponent(s.studentUid)}/id-card/pdf`,
    })),
    ...certificates.map((c) => ({
      id: c.id,
      type: 'certificate',
      label: `Certificate (${c.category})`,
      code: c.verificationCode,
      title: c.recipientName,
      subtitle: `${c.certificateNumber} • ${c.verificationCode}`,
      status: c.revoked ? 'REVOKED' : 'VERIFIED',
      verifyUrl: buildVerifyUrl(c.verificationCode, 'certificate', req),
      pdfUrl: c.revoked ? null : `/api/certificates/${c.id}/pdf`,
    })),
    ...admitCards.map((a) => ({
      id: a.id,
      type: 'admit-card',
      label: 'Admit Card',
      code: a.qrCodeToken,
      title: a.student.fullName,
      subtitle: `${a.rollNumber} • ${a.examination.shortTitle}`,
      status: a.published ? 'VERIFIED' : 'UNPUBLISHED',
      verifyUrl: buildVerifyUrl(a.qrCodeToken, 'admit-card', req),
      pdfUrl: `/api/admit-cards/${a.id}/pdf`,
    })),
    ...results.map((r) => ({
      id: r.id,
      type: 'report-card',
      label: 'Report Card',
      code: r.rollNumber,
      title: r.student.fullName,
      subtitle: `${r.rollNumber} • ${r.examination.shortTitle}`,
      status: r.published ? 'VERIFIED' : 'UNPUBLISHED',
      verifyUrl: buildVerifyUrl(r.rollNumber, 'report-card', req),
      pdfUrl: r.published ? `/api/results/${r.id}/pdf` : null,
    })),
    ...schools.map((sc) => ({
      id: sc.id,
      type: 'school',
      label: 'School Verification',
      code: sc.schoolCode,
      title: sc.schoolName,
      subtitle: `${sc.schoolCode}${sc.udiseCode ? ` • UDISE ${sc.udiseCode}` : ''}`,
      status: sc.status === 'APPROVED' ? 'VERIFIED' : sc.status === 'PENDING' ? 'PENDING' : 'REVOKED',
      verifyUrl: buildVerifyUrl(sc.schoolCode, 'school', req),
      pdfUrl: null,
    })),
  ];

  const filtered = q
    ? records.filter((r) => `${r.code} ${r.title} ${r.subtitle} ${r.label}`.toLowerCase().includes(q))
    : records;

  return NextResponse.json({
    summary: {
      total: records.length,
      verified: records.filter((r) => r.status === 'VERIFIED').length,
      pendingOrUnpublished: records.filter((r) => r.status === 'PENDING' || r.status === 'UNPUBLISHED').length,
      revoked: records.filter((r) => r.status === 'REVOKED').length,
      recentScans: scanLogs.length,
      failedScans: scanLogs.filter((l) => l.status === 'FAILED').length,
    },
    records: filtered,
    scanLogs,
  });
}
