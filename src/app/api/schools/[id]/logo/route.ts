import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession, requireAuth, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import { decodeBinaryDataUri } from '@/lib/school-validation';
import { computeLogoSha256, validateSchoolLogoDataUri } from '@/lib/school-branding';
import { sendEmailNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

/**
 * GET /api/schools/[id]/logo
 * - Default (no mode or mode=approved): PUBLIC, returns ONLY APPROVED school logo bytes strictly by School ID.
 * - mode=preview or ?historyId=... or ?version=...: requires SUPER_ADMIN/ADMIN/EXAM_MANAGER or owning SCHOOL_COORDINATOR.
 * - STRICT CROSS-SCHOOL ISOLATION: School A's admin can NEVER preview School B's pending logo or history.
 */
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: schoolId } = await context.params;
    const { searchParams } = new URL(req.url);
    const mode = (searchParams.get('mode') || 'approved').toLowerCase();
    const historyId = searchParams.get('historyId') || '';
    const versionParam = searchParams.get('version') || '';

    const needsAuth = mode === 'preview' || Boolean(historyId) || Boolean(versionParam);
    if (needsAuth) {
      const session = await getSession();
      if (!session) {
        return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
      }
      const isCouncil = ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER'].includes(session.role);
      const isOwnerSchool = session.role === 'SCHOOL_COORDINATOR' && session.schoolId === schoolId;
      if (!isCouncil && !isOwnerSchool) {
        return NextResponse.json({ error: 'Forbidden: cross-school logo access denied.' }, { status: 403 });
      }
    }

    // Historical logo version stream (for admin audit & verification)
    if (historyId || versionParam) {
      const hist = historyId
        ? await prisma.schoolLogoHistory.findFirst({ where: { id: historyId, schoolId } })
        : await prisma.schoolLogoHistory.findFirst({
            where: { schoolId, version: Number(versionParam) },
            orderBy: { createdAt: 'desc' },
          });
      if (!hist?.logoData) {
        return NextResponse.json({ error: 'Historical logo version not found.' }, { status: 404 });
      }
      const dec = decodeBinaryDataUri(hist.logoData, false);
      if (!dec) {
        return NextResponse.json({ error: 'Corrupted historical logo.' }, { status: 500 });
      }
      return new NextResponse(new Uint8Array(dec.buffer), {
        headers: {
          'Content-Type': dec.mime,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
          'X-School-Logo-Version': String(hist.version),
          'X-School-Logo-Status': hist.status,
        },
      });
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        schoolCode: true,
        logoData: true,
        logoMimeType: true,
        logoStatus: true,
        logoVersion: true,
      },
    });

    if (!school || !school.logoData) {
      return NextResponse.json({ error: 'School Logo Pending Verification' }, { status: 404 });
    }

    // Public approved mode strictly blocks PENDING / REJECTED logos!
    if (mode !== 'preview' && school.logoStatus !== 'APPROVED') {
      return NextResponse.json({ error: 'School Logo Pending Verification' }, { status: 404 });
    }

    const dec = decodeBinaryDataUri(school.logoData, false);
    if (!dec) {
      return NextResponse.json({ error: 'Invalid stored school logo.' }, { status: 500 });
    }

    return new NextResponse(new Uint8Array(dec.buffer), {
      headers: {
        'Content-Type': dec.mime,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': mode === 'preview' ? 'private, no-store' : 'public, max-age=300, must-revalidate',
        'X-School-Id': school.id,
        'X-School-Code': school.schoolCode,
        'X-School-Logo-Status': school.logoStatus,
        'X-School-Logo-Version': String(school.logoVersion || 0),
      },
    });
  } catch (err) {
    console.error('School logo GET error:', err);
    return NextResponse.json({ error: 'Unable to load school logo.' }, { status: 500 });
  }
}

/**
 * POST /api/schools/[id]/logo
 * Actions:
 *  - upload: SCHOOL_COORDINATOR (OWN school only!) or SUPER_ADMIN/ADMIN.
 *            Preserves previous logo version in SchoolLogoHistory!
 *            Uploads by SCHOOL_COORDINATOR ALWAYS enter PENDING (cannot self-approve!).
 *            Optional autoApprove=true allowed ONLY for SUPER_ADMIN / ADMIN.
 *  - approve: SUPER_ADMIN / ADMIN only. Marks current logo APPROVED & logs history.
 *  - reject: SUPER_ADMIN / ADMIN only. Marks current logo REJECTED with remarks & logs history.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireAuth([
    'SUPER_ADMIN',
    'ADMIN',
    'EXAM_MANAGER',
    'SCHOOL_COORDINATOR',
  ]);
  if (errorResponse) return errorResponse;

  const { id: schoolId } = await context.params;
  const isSuperOrAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(session.role);
  const isOwnerSchool = session.role === 'SCHOOL_COORDINATOR' && session.schoolId === schoolId;

  // Non-negotiable cross-school protection
  if (session.role === 'SCHOOL_COORDINATOR' && !isOwnerSchool) {
    return NextResponse.json(
      { error: 'Forbidden: You are strictly prohibited from modifying another school’s logo.' },
      { status: 403 }
    );
  }

  const school = await prisma.school.findUnique({ where: { id: schoolId } });
  if (!school) {
    return NextResponse.json({ error: 'School not found.' }, { status: 404 });
  }

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || 'upload').toLowerCase();

    if (action === 'upload') {
      const checked = validateSchoolLogoDataUri(body.logoDataUri);
      if (!checked.ok) {
        return NextResponse.json({ error: checked.error }, { status: 400 });
      }
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : null;
      const canAutoApprove = isSuperOrAdmin && Boolean(body.autoApprove);
      const nextVersion = (school.logoVersion || 0) + 1;
      const now = new Date();
      const nextStatus = canAutoApprove ? 'APPROVED' : 'PENDING';

      // Preserve existing logo in history as REPLACED if it wasn't archived yet
      if (school.logoData && school.logoVersion === 0) {
        const oldDec = decodeBinaryDataUri(school.logoData, false);
        if (oldDec) {
          await prisma.schoolLogoHistory.create({
            data: {
              schoolId,
              version: 0,
              logoData: school.logoData,
              mimeType: oldDec.mime,
              sizeBytes: oldDec.buffer.length,
              sha256: computeLogoSha256(oldDec.buffer),
              status: 'REPLACED',
              reason: 'Archived prior to replacement',
              actorId: session.userId,
              actorName: session.name || session.email,
            },
          });
        }
      }

      const [updated] = await prisma.$transaction([
        prisma.school.update({
          where: { id: schoolId },
          data: {
            logoData: checked.normalizedDataUri,
            logoMimeType: checked.mime,
            logoSizeBytes: checked.buffer.length,
            logoStatus: nextStatus,
            logoRemarks: reason,
            logoUploadedAt: now,
            logoVersion: nextVersion,
            ...(canAutoApprove
              ? {
                  logoApprovedAt: now,
                  logoApprovedById: session.userId,
                  logoApprovedByName: session.name || session.email,
                }
              : {
                  logoApprovedAt: null,
                  logoApprovedById: null,
                  logoApprovedByName: null,
                }),
          },
          select: {
            id: true,
            schoolCode: true,
            schoolName: true,
            logoStatus: true,
            logoVersion: true,
            logoUploadedAt: true,
            logoApprovedAt: true,
            logoApprovedByName: true,
            logoRemarks: true,
          },
        }),
        prisma.schoolLogoHistory.create({
          data: {
            schoolId,
            version: nextVersion,
            logoData: checked.normalizedDataUri,
            mimeType: checked.mime,
            sizeBytes: checked.buffer.length,
            sha256: checked.sha256,
            status: canAutoApprove ? 'APPROVED' : 'UPLOADED',
            reason: reason || (canAutoApprove ? 'Uploaded & approved by administrator' : 'Uploaded for verification'),
            actorId: session.userId,
            actorName: session.name || session.email,
          },
        }),
      ]);

      await writeAuditLog({
        userId: session.userId,
        action: canAutoApprove ? 'SCHOOL_LOGO_UPLOADED_AND_APPROVED' : 'SCHOOL_LOGO_UPLOADED',
        entity: 'School',
        entityId: schoolId,
        previousValues: { logoVersion: school.logoVersion, logoStatus: school.logoStatus },
        newValues: { logoVersion: nextVersion, logoStatus: nextStatus, sha256: checked.sha256, reason },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        school: updated,
        message: canAutoApprove
          ? `Official school logo v${nextVersion} uploaded & approved. New documents will use this logo; previously issued documents preserve their original branding.`
          : `School logo v${nextVersion} uploaded and is now Pending Verification by the Super Admin.`,
      });
    }

    if (action === 'approve' || action === 'reject' || action === 'request_correction') {
      if (!isSuperOrAdmin) {
        return NextResponse.json(
          { error: 'Only Super Admin or Admin is authorized to approve, reject, or request a corrected school logo.' },
          { status: 403 }
        );
      }
      if (!school.logoData && action !== 'request_correction') {
        return NextResponse.json({ error: 'No school logo has been uploaded yet.' }, { status: 400 });
      }
      const nextStatus = action === 'approve' ? 'APPROVED' : 'REJECTED';
      const remarks =
        typeof body.remarks === 'string' && body.remarks.trim()
          ? body.remarks.trim().slice(0, 240)
          : action === 'request_correction'
            ? 'Please upload a clearer, high-resolution transparent PNG official school logo.'
            : null;
      const now = new Date();
      const dec = school.logoData ? decodeBinaryDataUri(school.logoData, false) : null;
      const sha256 = dec ? computeLogoSha256(dec.buffer) : 'missing';

      const txOps: any[] = [
        prisma.school.update({
          where: { id: schoolId },
          data: {
            logoStatus: nextStatus,
            logoRemarks: remarks,
            ...(action === 'approve'
              ? {
                  logoApprovedAt: now,
                  logoApprovedById: session.userId,
                  logoApprovedByName: session.name || session.email,
                }
              : {
                  logoApprovedAt: null,
                  logoApprovedById: null,
                  logoApprovedByName: null,
                }),
          },
          select: {
            id: true,
            schoolCode: true,
            schoolName: true,
            logoStatus: true,
            logoVersion: true,
            logoUploadedAt: true,
            logoApprovedAt: true,
            logoApprovedByName: true,
            logoRemarks: true,
          },
        }),
      ];

      if (school.logoData) {
        txOps.push(
          prisma.schoolLogoHistory.create({
            data: {
              schoolId,
              version: school.logoVersion || 1,
              logoData: school.logoData,
              mimeType: school.logoMimeType || 'image/png',
              sizeBytes: school.logoSizeBytes || (dec ? dec.buffer.length : 0),
              sha256,
              status: action === 'request_correction' ? 'CORRECTION_REQUESTED' : nextStatus,
              reason:
                remarks ||
                (action === 'approve'
                  ? 'Logo verified & approved for dual branding'
                  : 'Logo rejected'),
              actorId: session.userId,
              actorName: session.name || session.email,
            },
          })
        );
      }

      const [updated] = await prisma.$transaction(txOps);

      if (action === 'request_correction' || action === 'reject') {
        await sendEmailNotification({
          to: school.schoolEmail,
          subject: `Action Required: Corrected School Logo Needed – ${school.schoolCode} | THE IMPERIAL EXPRESS`,
          message: [
            `Dear ${school.coordinatorName || school.principalName},`,
            '',
            `The council team reviewed the official school logo for ${school.schoolName} (${school.schoolCode}) and requested a corrected logo.`,
            remarks ? `Remarks: ${remarks}` : '',
            '',
            `Please upload a clear official school logo (transparent PNG preferred, max 3 MB) from your School Portal → School Profile.`,
            `Note: Official student documents requiring dual branding remain paused until your logo is verified and approved.`,
          ]
            .filter(Boolean)
            .join('\n'),
        }).catch(() => {});
      }

      await writeAuditLog({
        userId: session.userId,
        action: action === 'request_correction' ? 'SCHOOL_LOGO_CORRECTION_REQUESTED' : `SCHOOL_LOGO_${nextStatus}`,
        entity: 'School',
        entityId: schoolId,
        previousValues: { logoStatus: school.logoStatus },
        newValues: { logoStatus: nextStatus, logoVersion: school.logoVersion, remarks },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        school: updated,
        message:
          action === 'approve'
            ? `School logo for ${school.schoolName} (${school.schoolCode}) APPROVED for automatic dual branding.`
            : action === 'request_correction'
              ? `Correction requested and emailed to ${school.schoolEmail}.`
              : `School logo for ${school.schoolName} (${school.schoolCode}) rejected.`,
      });
    }

    return NextResponse.json({ error: 'Invalid logo action.' }, { status: 400 });
  } catch (err) {
    console.error('School logo POST error:', err);
    return NextResponse.json({ error: 'Unable to update school logo.' }, { status: 500 });
  }
}
