import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, writeAuditLog } from '@/lib/auth';
import { sendEmailNotification } from '@/lib/notifications';
import {
  MAX_STUDY_PDF_BYTES,
  RESOURCE_CATEGORY_LABELS,
  formatFileSize,
  generateDocCode,
  isValidPdfBuffer,
} from '@/lib/study-material-constants';

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'] as const;

async function notifyAudience(resourceId: string, notifyMode: string) {
  if (!notifyMode || notifyMode === 'NONE') return { studentsSent: 0, schoolsSent: 0 };
  const r = await prisma.resource.findUnique({ where: { id: resourceId } });
  if (!r || !r.published) return { studentsSent: 0, schoolsSent: 0 };

  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://theimperialexpress.com').replace(/\/+$/, '');
  const catLabel = RESOURCE_CATEGORY_LABELS[r.category] || r.category;
  const classFilter = r.classLevel && r.classLevel !== 'ALL' ? { currentClass: r.classLevel } : {};
  let studentsSent = 0;
  let schoolsSent = 0;

  if (notifyMode === 'STUDENTS' || notifyMode === 'BOTH') {
    const students = await prisma.studentProfile.findMany({
      where: classFilter,
      include: { user: { select: { email: true } } },
    });
    for (const s of students) {
      if (!s.user?.email) continue;
      const res = await sendEmailNotification({
        to: s.user.email,
        subject: `New Study Material Published: ${r.title} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${s.fullName},`,
          '',
          `A new educational resource has been published for Class ${r.classLevel || 'All'}.`,
          `Title: ${r.title}`,
          `Category: ${catLabel}`,
          `Subject: ${r.subject || 'All Subjects'}`,
          '',
          `Log in to your Student Dashboard → Study Materials & Downloads to view and download:`,
          `${base}/login/student`,
          '',
          `Regards,`,
          `THE IMPERIAL EXPRESS`,
        ].join('\n'),
      }).catch(() => ({ status: 'FAILED' as const }));
      if (res.status === 'SENT') studentsSent += 1;
    }
  }

  if (notifyMode === 'SCHOOLS' || notifyMode === 'BOTH') {
    const schools = await prisma.school.findMany({ select: { schoolName: true, schoolEmail: true } });
    for (const sch of schools) {
      if (!sch.schoolEmail) continue;
      const res = await sendEmailNotification({
        to: sch.schoolEmail,
        subject: `New Academic Resource Published: ${r.title} | THE IMPERIAL EXPRESS`,
        message: [
          `Dear ${sch.schoolName} Team,`,
          '',
          `A new PDF resource has been published in Academic Resources.`,
          `Title: ${r.title}`,
          `Category: ${catLabel} | Class: ${r.classLevel || 'All'} | Subject: ${r.subject || 'All Subjects'}`,
          '',
          `Access via your School Portal: ${base}/login/school`,
          '',
          `Regards,`,
          `THE IMPERIAL EXPRESS`,
        ].join('\n'),
      }).catch(() => ({ status: 'FAILED' as const }));
      if (res.status === 'SENT') schoolsSent += 1;
    }
  }

  return { studentsSent, schoolsSent };
}

function parseValidatedPdfDataUri(raw: string): { ok: true; sizeBytes: number; dataUri: string } | { ok: false; error: string } {
  const prefix = 'data:application/pdf;base64,';
  if (!raw || !raw.startsWith(prefix)) {
    return { ok: false, error: 'Only valid PDF files (application/pdf) are accepted.' };
  }
  const b64 = raw.slice(prefix.length);
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0) return { ok: false, error: 'Uploaded PDF file is empty.' };
  if (buf.length > MAX_STUDY_PDF_BYTES) {
    return { ok: false, error: `PDF exceeds maximum allowed size (${formatFileSize(MAX_STUDY_PDF_BYTES)}).` };
  }
  if (!isValidPdfBuffer(buf)) {
    return { ok: false, error: 'Security check failed: file content is not a genuine PDF (%PDF- header missing).' };
  }
  return { ok: true, sizeBytes: buf.length, dataUri: raw };
}

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const category = url.searchParams.get('category') || '';
  const classLevel = url.searchParams.get('classLevel') || '';
  const subject = url.searchParams.get('subject') || '';
  const status = url.searchParams.get('status') || '';

  const resources = await prisma.resource.findMany({
    where: {
      ...(category && category !== 'ALL' ? { category } : {}),
      ...(classLevel && classLevel !== 'ALL_FILTER' ? { classLevel } : {}),
      ...(subject && subject !== 'ALL' ? { subject } : {}),
      ...(status && status !== 'ALL' ? { status } : {}),
    },
    select: {
      id: true,
      docCode: true,
      title: true,
      category: true,
      classLevel: true,
      subject: true,
      academicSession: true,
      language: true,
      fileUrl: true,
      fileName: true,
      fileSize: true,
      version: true,
      description: true,
      accessLevel: true,
      status: true,
      downloads: true,
      published: true,
      publishedAt: true,
      uploadedByName: true,
      createdAt: true,
      updatedAt: true,
      versions: {
        select: { id: true, version: true, fileName: true, fileSize: true, updatedByName: true, notes: true, createdAt: true },
        orderBy: { version: 'desc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 500,
  });

  const filtered = q
    ? resources.filter((r) => `${r.docCode || ''} ${r.title} ${r.subject || ''} ${r.fileName} ${r.category}`.toLowerCase().includes(q))
    : resources;

  return NextResponse.json({
    resources: filtered,
    counts: {
      total: resources.length,
      published: resources.filter((r) => r.published && r.status === 'PUBLISHED').length,
      draft: resources.filter((r) => r.status === 'DRAFT' || r.status === 'UPLOADED' || r.status === 'UNDER_REVIEW').length,
      archived: resources.filter((r) => r.status === 'ARCHIVED').length,
    },
  });
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireAuth([...ADMIN_ROLES]);
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const { action } = body || {};

    if (action === 'upload') {
      const { title, description, category, classLevel, subject, academicSession, language, accessLevel, status, fileName, fileDataUri } = body;
      if (!title?.trim()) return NextResponse.json({ error: 'Document Title is required.' }, { status: 400 });
      if (!category?.trim()) return NextResponse.json({ error: 'Document Category is required.' }, { status: 400 });
      if (!classLevel?.trim()) return NextResponse.json({ error: 'Class / Grade is mandatory.' }, { status: 400 });
      if (!subject?.trim()) return NextResponse.json({ error: 'Subject is mandatory.' }, { status: 400 });
      if (!accessLevel?.trim()) return NextResponse.json({ error: 'Target Audience is mandatory.' }, { status: 400 });

      const pdfCheck = parseValidatedPdfDataUri(String(fileDataUri || ''));
      if (!pdfCheck.ok) return NextResponse.json({ error: pdfCheck.error }, { status: 400 });

      const docStatus = status === 'PUBLISHED' ? 'PUBLISHED' : (status || 'DRAFT');
      const isPub = docStatus === 'PUBLISHED';

      const created = await prisma.resource.create({
        data: {
          docCode: generateDocCode(),
          title: title.trim().slice(0, 200),
          description: description?.trim()?.slice(0, 1500) || null,
          category: category.trim(),
          classLevel: classLevel.trim(),
          subject: subject.trim(),
          academicSession: academicSession?.trim() || '2026-27',
          language: language?.trim() || 'English',
          accessLevel: accessLevel.trim(),
          status: docStatus,
          published: isPub,
          publishedAt: isPub ? new Date() : null,
          fileName: String(fileName || 'document.pdf').replace(/[/\\]/g, '_').slice(0, 160),
          fileSize: formatFileSize(pdfCheck.sizeBytes),
          mimeType: 'application/pdf',
          fileData: pdfCheck.dataUri,
          fileUrl: '/api/resources/pending/file',
          version: 1,
          uploadedById: session.userId,
          uploadedByName: session.name,
        },
      });

      const finalUrl = `/api/resources/${created.id}/file`;
      await prisma.resource.update({ where: { id: created.id }, data: { fileUrl: finalUrl } });

      await writeAuditLog({
        userId: session.userId,
        action: 'STUDY_MATERIAL_UPLOADED',
        entity: 'Resource',
        entityId: created.id,
        details: { docCode: created.docCode, title: created.title, classLevel, subject, accessLevel, status: docStatus },
      });

      return NextResponse.json({ success: true, resource: { ...created, fileUrl: finalUrl } });
    }

    if (action === 'replace_pdf' && body.id) {
      const existing = await prisma.resource.findUnique({ where: { id: body.id } });
      if (!existing) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });

      const pdfCheck = parseValidatedPdfDataUri(String(body.fileDataUri || ''));
      if (!pdfCheck.ok) return NextResponse.json({ error: pdfCheck.error }, { status: 400 });

      // Preserve previous version in ResourceVersion history!
      await prisma.resourceVersion.create({
        data: {
          resourceId: existing.id,
          version: existing.version,
          fileName: existing.fileName,
          fileSize: existing.fileSize,
          fileUrl: existing.fileUrl,
          fileData: existing.fileData,
          updatedById: session.userId,
          updatedByName: session.name,
          notes: body.notes || `Replaced by version ${existing.version + 1}`,
        },
      });

      const updated = await prisma.resource.update({
        where: { id: existing.id },
        data: {
          fileName: String(body.fileName || existing.fileName).replace(/[/\\]/g, '_').slice(0, 160),
          fileSize: formatFileSize(pdfCheck.sizeBytes),
          fileData: pdfCheck.dataUri,
          fileUrl: `/api/resources/${existing.id}/file`,
          version: existing.version + 1,
          uploadedById: session.userId,
          uploadedByName: session.name,
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'STUDY_MATERIAL_REPLACED',
        entity: 'Resource',
        entityId: existing.id,
        details: { prevVersion: existing.version, newVersion: updated.version },
      });

      return NextResponse.json({ success: true, version: updated.version });
    }

    if ((action === 'publish' || action === 'bulk_publish') && (body.id || Array.isArray(body.ids))) {
      const ids: string[] = Array.isArray(body.ids) ? body.ids : [body.id];
      const now = new Date();
      let notifSummary = { studentsSent: 0, schoolsSent: 0 };

      for (const id of ids) {
        await prisma.resource.update({
          where: { id },
          data: { status: 'PUBLISHED', published: true, publishedAt: now },
        });
        if (body.notifyMode && body.notifyMode !== 'NONE') {
          const s = await notifyAudience(id, body.notifyMode);
          notifSummary = {
            studentsSent: notifSummary.studentsSent + s.studentsSent,
            schoolsSent: notifSummary.schoolsSent + s.schoolsSent,
          };
        }
      }

      await writeAuditLog({
        userId: session.userId,
        action: 'STUDY_MATERIAL_PUBLISHED',
        entity: 'Resource',
        details: { count: ids.length, notifyMode: body.notifyMode || 'NONE', notifSummary },
      });
      return NextResponse.json({ success: true, publishedCount: ids.length, notifSummary });
    }

    if (action === 'unpublish' && body.id) {
      await prisma.resource.update({ where: { id: body.id }, data: { status: 'DRAFT', published: false } });
      await writeAuditLog({ userId: session.userId, action: 'STUDY_MATERIAL_UNPUBLISHED', entity: 'Resource', entityId: body.id });
      return NextResponse.json({ success: true });
    }

    if (action === 'archive' && body.id) {
      await prisma.resource.update({ where: { id: body.id }, data: { status: 'ARCHIVED', published: false } });
      await writeAuditLog({ userId: session.userId, action: 'STUDY_MATERIAL_ARCHIVED', entity: 'Resource', entityId: body.id });
      return NextResponse.json({ success: true });
    }

    if (action === 'edit' && body.id) {
      await prisma.resource.update({
        where: { id: body.id },
        data: {
          title: body.title ? String(body.title).trim().slice(0, 200) : undefined,
          description: typeof body.description === 'string' ? body.description.trim().slice(0, 1500) : undefined,
          category: body.category || undefined,
          classLevel: body.classLevel || undefined,
          subject: body.subject || undefined,
          accessLevel: body.accessLevel || undefined,
          language: body.language || undefined,
          academicSession: body.academicSession || undefined,
        },
      });
      await writeAuditLog({ userId: session.userId, action: 'STUDY_MATERIAL_EDITED', entity: 'Resource', entityId: body.id });
      return NextResponse.json({ success: true });
    }

    if (action === 'restore' && body.id) {
      await prisma.resource.update({ where: { id: body.id }, data: { status: 'DRAFT', published: false } });
      await writeAuditLog({ userId: session.userId, action: 'STUDY_MATERIAL_RESTORED', entity: 'Resource', entityId: body.id });
      return NextResponse.json({ success: true });
    }

    if (action === 'delete' && body.id) {
      const existing = await prisma.resource.findUnique({
        where: { id: body.id },
        select: { id: true, title: true, category: true, classLevel: true, subject: true, docCode: true, fileName: true, status: true, published: true },
      });
      if (!existing) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
      // Safe soft-delete into Recycle Bin (preserves PDF ResourceVersion history!)
      await prisma.recycleBinItem.create({
        data: {
          moduleName: 'Study Materials & PDFs',
          entityType: 'Resource',
          entityId: existing.id,
          recordTitle: existing.title,
          snapshotJson: JSON.stringify(existing),
          deletionReason: body.reason || 'Soft-deleted via Study Material Manager',
          deletedById: session.userId,
          deletedByName: session.name,
          isCritical: false,
        },
      });
      await prisma.resource.update({ where: { id: body.id }, data: { status: 'ARCHIVED', published: false } });
      await writeAuditLog({ userId: session.userId, action: 'STUDY_MATERIAL_SOFT_DELETED', entity: 'Resource', entityId: body.id });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[admin/resources] Error:', err);
    return NextResponse.json({ error: 'Study material operation failed.' }, { status: 500 });
  }
}
