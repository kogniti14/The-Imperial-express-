import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { decodeBinaryDataUri } from '@/lib/school-validation';

export const dynamic = 'force-dynamic';

/**
 * Private authenticated stream for School Infrastructure Photographs & Verification Documents.
 * Strictly restricted to authorised Admin/Staff OR the owning School Coordinator.
 * Private verification documents are NEVER exposed publicly.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { id: schoolId } = await context.params;
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') === 'doc' ? 'doc' : 'photo';
  const mediaId = searchParams.get('mediaId') || '';
  const download = searchParams.get('download') === '1';

  const isAdmin = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
  const isOwnerSchool = session.role === 'SCHOOL_COORDINATOR' && session.schoolId === schoolId;
  if (!isAdmin && !isOwnerSchool) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  if (type === 'doc') {
    const doc = await prisma.schoolDocument.findFirst({ where: { id: mediaId, schoolId } });
    if (!doc) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
    const decoded = decodeBinaryDataUri(doc.fileData, true);
    if (!decoded) return NextResponse.json({ error: 'Invalid stored document.' }, { status: 404 });
    const safeName = doc.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return new NextResponse(new Uint8Array(decoded.buffer), {
      headers: {
        'Content-Type': decoded.mime,
        'Content-Length': String(decoded.buffer.length),
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${safeName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const photo = await prisma.schoolPhoto.findFirst({ where: { id: mediaId, schoolId } });
  if (!photo) return NextResponse.json({ error: 'Photograph not found.' }, { status: 404 });
  const decoded = decodeBinaryDataUri(photo.fileData, false);
  if (!decoded) return NextResponse.json({ error: 'Invalid stored photograph.' }, { status: 404 });

  return new NextResponse(new Uint8Array(decoded.buffer), {
    headers: {
      'Content-Type': decoded.mime,
      'Content-Length': String(decoded.buffer.length),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  });
}
