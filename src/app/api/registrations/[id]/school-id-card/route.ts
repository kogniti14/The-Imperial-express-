import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Secure School ID Card preview/download route.
 * STRICT RBAC:
 * - Owning student (reg.student.userId === session.userId)
 * - Assigned school ONLY (reg.schoolId === session.schoolId)
 * - SUPER_ADMIN / ADMIN
 * Any other school or user gets 403 Forbidden!
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(['STUDENT', 'PARENT', 'SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const { id } = await context.params;

  const reg = await prisma.registration.findUnique({
    where: { id },
    select: {
      id: true,
      schoolId: true,
      schoolIdCardData: true,
      schoolIdCardFileName: true,
      schoolIdCardMimeType: true,
      student: { select: { userId: true } },
    },
  });

  if (!reg) {
    return NextResponse.json({ error: 'Registration not found.' }, { status: 404 });
  }

  const isAdmin = session.role === 'SUPER_ADMIN' || session.role === 'ADMIN';
  const isOwnerStudent = reg.student.userId === session.userId;

  let isAssignedSchool = false;
  if (session.role === 'SCHOOL_COORDINATOR') {
    const ownSchool = session.schoolId
      ? await prisma.school.findUnique({ where: { id: session.schoolId }, select: { id: true } })
      : await prisma.school.findFirst({ where: { userId: session.userId }, select: { id: true } });
    isAssignedSchool = Boolean(ownSchool?.id && reg.schoolId && ownSchool.id === reg.schoolId);
  }

  if (!isAdmin && !isOwnerStudent && !isAssignedSchool) {
    return NextResponse.json({ error: 'Access denied to this School ID Card document.' }, { status: 403 });
  }

  if (!reg.schoolIdCardData) {
    return NextResponse.json({ error: 'No School ID Card document attached to this registration.' }, { status: 404 });
  }

  const match = /^data:([^;]+);base64,(.+)$/.exec(reg.schoolIdCardData);
  if (!match) {
    return NextResponse.json({ error: 'Stored document format invalid.' }, { status: 500 });
  }

  const mime = reg.schoolIdCardMimeType || match[1] || 'application/octet-stream';
  const buf = Buffer.from(match[2], 'base64');
  const dl = req.nextUrl.searchParams.get('download') === '1';
  const safeName = (reg.schoolIdCardFileName || 'school-id-card').replace(/[^a-zA-Z0-9._-]/g, '_');

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename="${safeName}"`,
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
