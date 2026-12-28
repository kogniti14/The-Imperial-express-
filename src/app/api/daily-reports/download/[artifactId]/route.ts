import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { readDecryptedArtifact, verifySignedDownloadToken } from '@/lib/daily-backup/storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ artifactId: string }> }
) {
  const { artifactId } = await context.params;
  if (!artifactId) {
    return NextResponse.json({ error: 'Artifact ID required.' }, { status: 400 });
  }

  const artifact = await prisma.dailyReportArtifact.findUnique({ where: { id: artifactId } });
  if (!artifact) {
    return NextResponse.json({ error: 'Report artifact not found.' }, { status: 404 });
  }

  // Authorize either via valid expiring HMAC signed link OR strict role/ownership session
  const token = req.nextUrl.searchParams.get('token');
  const tokenValid = verifySignedDownloadToken(artifact.id, token);
  let actorId: string | null = null;
  let actorLabel = tokenValid ? 'SIGNED_LINK' : 'UNKNOWN';

  if (!tokenValid) {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Authentication or valid download link required.' }, { status: 401 });
    }
    actorId = session.userId;
    actorLabel = session.email;

    if (session.role === 'SUPER_ADMIN') {
      // Full authorized access
    } else if (session.role === 'SCHOOL_COORDINATOR') {
      // STRICT isolation: Schools may ONLY download their OWN single-school artifacts!
      if (artifact.scope !== 'SCHOOL' || !artifact.schoolId) {
        return NextResponse.json({ error: 'Access denied to consolidated or other-school artifacts.' }, { status: 403 });
      }
      const school = await prisma.school.findUnique({
        where: { userId: session.userId },
        select: { id: true },
      });
      if (!school || school.id !== artifact.schoolId) {
        return NextResponse.json({ error: 'Cross-school access denied.' }, { status: 403 });
      }
    } else {
      return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
    }
  }

  try {
    const { plainBuffer, checksumValid } = await readDecryptedArtifact(artifact.id);
    if (!checksumValid) {
      return NextResponse.json({ error: 'Integrity verification failed (SHA-256 mismatch).' }, { status: 500 });
    }

    await prisma.auditLog.create({
      data: {
        userId: actorId,
        action: 'DAILY_REPORT_DOWNLOADED',
        entity: 'DailyReportArtifact',
        entityId: artifact.id,
        details: `Downloaded ${artifact.fileName} (${artifact.scope}) via ${actorLabel}`,
        status: 'SUCCESS',
      },
    }).catch(() => {});

    return new NextResponse(new Uint8Array(plainBuffer), {
      headers: {
        'Content-Type': artifact.mimeType,
        'Content-Disposition': `attachment; filename="${artifact.fileName}"`,
        'X-Checksum-SHA256': artifact.sha256,
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to retrieve report file.' },
      { status: 500 }
    );
  }
}
