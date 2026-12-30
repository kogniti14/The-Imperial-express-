import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/partners/[id]/logo
 * Serves the validated binary partner logo.
 * Unpublished, disabled, or archived logos are strictly hidden from public visitors
 * (accessible only to authenticated SUPER_ADMIN for preview).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const variant = req.nextUrl.searchParams.get('variant') === 'dark' ? 'dark' : 'light';

  const partner = await prisma.industryPartner.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      enabled: true,
      logoData: true,
      logoDarkData: true,
      logoMimeType: true,
    },
  });

  if (!partner) {
    return new NextResponse('Not found', { status: 404 });
  }

  const isPubliclyVisible = partner.status === 'PUBLISHED' && partner.enabled;
  if (!isPubliclyVisible) {
    const session = await getSession();
    if (!session || session.role !== 'SUPER_ADMIN') {
      return new NextResponse('Not found', { status: 404 });
    }
  }

  const dataUri = (variant === 'dark' && partner.logoDarkData) ? partner.logoDarkData : partner.logoData;
  const match = dataUri.match(/^data:(image\/[a-z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    return new NextResponse('Invalid logo data', { status: 404 });
  }

  const mimeType = match[1].toLowerCase();
  const buf = Buffer.from(match[2], 'base64');

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(buf.length),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      'Cache-Control': isPubliclyVisible ? 'public, max-age=3600, stale-while-revalidate=86400' : 'private, no-store',
    },
  });
}
