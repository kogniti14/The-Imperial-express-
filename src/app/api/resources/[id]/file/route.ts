import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/resources/[id]/file?inline=1
 * Secure PDF preview & download endpoint with strict role, audience,
 * class-level, and publication enforcement.
 */
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const url = new URL(req.url);
  const inline = url.searchParams.get('inline') === '1';

  const resource = await prisma.resource.findUnique({ where: { id } });
  if (!resource) {
    return NextResponse.json({ error: 'Resource not found.' }, { status: 404 });
  }

  const session = await getSession();
  const isAdmin = session && ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);

  // Draft / Unpublished / Archived / Admin-Only documents strictly restricted to Admins!
  if ((!resource.published || resource.status === 'ARCHIVED' || resource.accessLevel === 'ADMIN_ONLY') && !isAdmin) {
    return NextResponse.json({ error: 'This resource is not publicly available.' }, { status: 403 });
  }

  if (!isAdmin && resource.accessLevel !== 'PUBLIC') {
    if (!session) {
      return NextResponse.json({ error: 'Please sign in to access this resource.' }, { status: 401 });
    }
    if (resource.accessLevel === 'SCHOOLS' && session.role !== 'SCHOOL_COORDINATOR') {
      return NextResponse.json({ error: 'This resource is restricted to registered schools.' }, { status: 403 });
    }
    if (resource.accessLevel === 'STUDENTS' && !['STUDENT', 'PARENT'].includes(session.role)) {
      return NextResponse.json({ error: 'This resource is restricted to registered students.' }, { status: 403 });
    }
    // Strict class-level restriction for Students
    if (['STUDENT', 'PARENT'].includes(session.role) && resource.classLevel && resource.classLevel !== 'ALL') {
      const stu = await prisma.studentProfile.findFirst({
        where: { userId: session.userId },
        select: { currentClass: true },
      });
      if (!stu || stu.currentClass !== resource.classLevel) {
        return NextResponse.json(
          { error: `This resource is restricted to Class ${resource.classLevel} students.` },
          { status: 403 }
        );
      }
    }
  }

  if (!inline) {
    await prisma.resource.update({
      where: { id: resource.id },
      data: { downloads: { increment: 1 } },
    }).catch(() => null);
  }

  // Serve persistent base64 PDF directly
  if (resource.fileData && resource.fileData.startsWith('data:application/pdf;base64,')) {
    const b64 = resource.fileData.slice('data:application/pdf;base64,'.length);
    const pdfBuf = Buffer.from(b64, 'base64');
    return new NextResponse(new Uint8Array(pdfBuf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${resource.fileName.replace(/"/g, '')}"`,
        'X-Robots-Tag': resource.accessLevel === 'PUBLIC' ? 'index, follow' : 'noindex, nofollow',
        'Cache-Control': 'private, max-age=300',
      },
    });
  }

  // Fallback for legacy seeded resources pointing to external/static fileUrl
  if (resource.fileUrl && resource.fileUrl !== `/api/resources/${resource.id}/file`) {
    return NextResponse.redirect(new URL(resource.fileUrl, req.url));
  }

  return NextResponse.json({ error: 'PDF content unavailable.' }, { status: 404 });
}
