import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import { buildXlsxBuffer } from '@/lib/excel';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const SEQ_SETTING_KEY = 'school_onboarding_last_seq';
const ID_YEAR = 2027;

function formatOnboardingSchoolId(seq: number): string {
  return `IE-SCH-${ID_YEAR}-${String(seq).padStart(6, '0')}`;
}

async function getLastSeq(): Promise<number> {
  const [setting, maxRow] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: SEQ_SETTING_KEY } }),
    prisma.schoolOnboardingRecord.findFirst({
      orderBy: { sequenceNumber: 'desc' },
      select: { sequenceNumber: true },
    }),
  ]);
  const stored = Number(setting?.value || 0) || 0;
  return Math.max(stored, maxRow?.sequenceNumber || 0);
}

async function setLastSeq(seq: number) {
  await prisma.systemSetting.upsert({
    where: { key: SEQ_SETTING_KEY },
    create: {
      key: SEQ_SETTING_KEY,
      value: String(seq),
      group: 'SYSTEM',
      description: 'Monotonic non-reusable sequence counter for IE-SCH-2027-XXXXXX School Onboarding IDs',
    },
    update: { value: String(seq) },
  });
}

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const mode = (sp.get('mode') || '').toLowerCase();
  const filter = (sp.get('filter') || 'ALL').toUpperCase();
  const idType = (sp.get('idType') || 'ALL').toUpperCase();
  const sort = (sp.get('sort') || 'NEWEST').toUpperCase();
  const q = (sp.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number(sp.get('page') || 1) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(sp.get('pageSize') || 50) || 50));

  if (mode === 'issued_ids') {
    const [schools, students, onboarding] = await Promise.all([
      prisma.school.findMany({
        select: {
          id: true,
          schoolCode: true,
          schoolName: true,
          status: true,
          createdAt: true,
          city: true,
          state: true,
        },
      }),
      prisma.studentProfile.findMany({
        select: {
          id: true,
          studentUid: true,
          fullName: true,
          currentClass: true,
          createdAt: true,
          user: { select: { isActive: true } },
        },
      }),
      prisma.schoolOnboardingRecord.findMany({
        select: {
          id: true,
          schoolId: true,
          schoolName: true,
          recordType: true,
          dashboardAccess: true,
          archived: true,
          createdAt: true,
        },
      }),
    ]);

    type IssuedRow = {
      key: string;
      uniqueId: string;
      idType: 'SCHOOL' | 'STUDENT' | 'ONBOARDING';
      entityName: string;
      detail: string;
      status: string;
      issuedAt: string;
      sourceId: string;
    };

    const allRows: IssuedRow[] = [
      ...schools.map((s) => ({
        key: `school-${s.id}`,
        uniqueId: s.schoolCode,
        idType: 'SCHOOL' as const,
        entityName: s.schoolName,
        detail: [s.city, s.state].filter(Boolean).join(', ') || 'Registered School',
        status: s.status,
        issuedAt: s.createdAt.toISOString(),
        sourceId: s.id,
      })),
      ...students.map((st) => ({
        key: `student-${st.id}`,
        uniqueId: st.studentUid,
        idType: 'STUDENT' as const,
        entityName: st.fullName,
        detail: st.currentClass ? `Class ${st.currentClass}` : 'Student Profile',
        status: st.user?.isActive === false ? 'DISABLED' : 'ACTIVE',
        issuedAt: st.createdAt.toISOString(),
        sourceId: st.id,
      })),
      ...onboarding.map((ob) => ({
        key: `onboarding-${ob.id}`,
        uniqueId: ob.schoolId,
        idType: 'ONBOARDING' as const,
        entityName: ob.schoolName,
        detail: `${ob.recordType} Onboarding`,
        status: ob.archived ? 'ARCHIVED' : ob.dashboardAccess,
        issuedAt: ob.createdAt.toISOString(),
        sourceId: ob.id,
      })),
    ];

    let filtered = allRows;
    if (idType !== 'ALL') filtered = filtered.filter((r) => r.idType === idType);
    if (q) {
      filtered = filtered.filter(
        (r) =>
          r.uniqueId.toLowerCase().includes(q) ||
          r.entityName.toLowerCase().includes(q) ||
          r.detail.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q)
      );
    }

    filtered.sort((a, b) => {
      if (sort === 'OLDEST') return a.issuedAt.localeCompare(b.issuedAt);
      if (sort === 'ID_ASC') return a.uniqueId.localeCompare(b.uniqueId);
      if (sort === 'ID_DESC') return b.uniqueId.localeCompare(a.uniqueId);
      return b.issuedAt.localeCompare(a.issuedAt);
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize);

    return NextResponse.json({
      issuedIds: slice,
      counts: {
        all: allRows.length,
        SCHOOL: schools.length,
        STUDENT: students.length,
        ONBOARDING: onboarding.length,
      },
      pagination: { page, pageSize, total, totalPages },
    });
  }

  // Separate ACTUAL partner schools directly from the real School table!
  const [realSchools, totalStudentsCount, totalOnboardingAll, allRecordsCount, demoCount, actualCount, pendingCount, verifiedCount, approvedCount, rejectedCount, archivedCount, lastSeq] = await Promise.all([
    prisma.school.findMany({
      select: {
        id: true,
        schoolCode: true,
        schoolName: true,
        udiseCode: true,
        registrationCode: true,
        schoolBoard: true,
        schoolCategory: true,
        schoolEmail: true,
        schoolContactNumber: true,
        principalName: true,
        principalContact: true,
        coordinatorName: true,
        coordinatorEmail: true,
        coordinatorContact: true,
        city: true,
        district: true,
        state: true,
        pinCode: true,
        status: true,
        remarks: true,
        verifiedAt: true,
        verifiedByName: true,
        logoStatus: true,
        createdAt: true,
        _count: {
          select: {
            documents: true,
            photos: true,
            students: true,
            verificationHistory: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.studentProfile.count(),
    prisma.schoolOnboardingRecord.count(),
    prisma.schoolOnboardingRecord.count({ where: { archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { recordType: 'DEMO', archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { recordType: 'ACTUAL', archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { verificationStatus: 'PENDING', archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { verificationStatus: 'VERIFIED', archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { partnerStatus: 'APPROVED_PARTNER', archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { registrationStatus: 'REJECTED', archived: false } }),
    prisma.schoolOnboardingRecord.count({ where: { archived: true } }),
    getLastSeq(),
  ]);

  const actualPartnerSchools = realSchools.filter((s) => s.status === 'APPROVED').length;
  const actualPendingSchools = realSchools.filter((s) => ['PENDING', 'UNDER_REVIEW', 'ADDITIONAL_DOCS_REQUIRED'].includes(s.status)).length;
  const actualRejectedSchools = realSchools.filter((s) => s.status === 'REJECTED').length;

  const where: Record<string, any> = {};
  if (filter === 'ARCHIVED') {
    where.archived = true;
  } else {
    where.archived = false;
    if (filter === 'DEMO') where.recordType = 'DEMO';
    else if (filter === 'ACTUAL') where.recordType = 'ACTUAL';
    else if (filter === 'PENDING') where.verificationStatus = 'PENDING';
    else if (filter === 'VERIFIED') where.verificationStatus = 'VERIFIED';
    else if (filter === 'APPROVED') where.partnerStatus = 'APPROVED_PARTNER';
    else if (filter === 'REJECTED') where.registrationStatus = 'REJECTED';
  }
  if (q) {
    where.OR = [
      { schoolId: { contains: q } },
      { schoolName: { contains: q } },
      { recordSource: { contains: q } },
    ];
  }

  const [totalFiltered, records] = await Promise.all([
    prisma.schoolOnboardingRecord.count({ where }),
    prisma.schoolOnboardingRecord.findMany({
      where,
      orderBy: { sequenceNumber: 'asc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return NextResponse.json({
    summary: {
      // Strictly separated: REAL Partner Schools vs DEMO Onboarding Records!
      actualPartnerSchools,
      actualPendingSchools,
      actualRejectedSchools,
      realSchoolsTotal: realSchools.length,
      onboardingTotal: allRecordsCount,
      demoRecords: demoCount,
      actualRecords: actualCount,
      pendingVerification: pendingCount,
      verifiedSchools: verifiedCount,
      approvedPartners: approvedCount,
      rejectedRecords: rejectedCount,
      archivedRecords: archivedCount,
      totalUniqueIdsIssued: realSchools.length + totalStudentsCount + totalOnboardingAll,
      onboardingSeqCounter: lastSeq,
      realStudentsTotal: totalStudentsCount,
    },
    realSchools,
    records,
    pagination: {
      page,
      pageSize,
      total: totalFiltered,
      totalPages: Math.max(1, Math.ceil(totalFiltered / pageSize)),
    },
  });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'generate_demo_batch') {
      const targetTotal = Math.min(1000, Math.max(1, Number(body.targetCount || 500) || 500));
      const existingDemoCount = await prisma.schoolOnboardingRecord.count({
        where: { recordType: 'DEMO', archived: false },
      });
      const needed = Math.max(0, targetTotal - existingDemoCount);

      if (needed === 0) {
        return NextResponse.json({
          success: true,
          createdCount: 0,
          message: `Already have ${existingDemoCount} active DEMO onboarding records (unique IDs preserved).`,
        });
      }

      const startSeq = (await getLastSeq()) + 1;
      const batchData = [];
      for (let i = 0; i < needed; i++) {
        const seq = startSeq + i;
        const schoolId = formatOnboardingSchoolId(seq);
        batchData.push({
          schoolId,
          sequenceNumber: seq,
          schoolName: `Sample School Record #${String(seq).padStart(4, '0')} (DEMO)`,
          recordType: 'DEMO',
          registrationStatus: 'NOT_REGISTERED',
          verificationStatus: 'NOT_VERIFIED',
          partnerStatus: 'NOT_A_PARTNER',
          dashboardAccess: 'NOT_ACTIVATED',
          recordSource: 'SYSTEM_DEMO_SEED',
          notes: 'Demonstration onboarding placeholder only. Contains NO real UDISE code, address, contact details, or logo.',
          archived: false,
        });
      }

      // Advance monotonic counter BEFORE/WITH insert so IDs are NEVER reused even if rows are deleted later
      const endSeq = startSeq + needed - 1;
      await setLastSeq(endSeq);

      // SQLite-safe chunked inserts (100 rows per chunk)
      let createdCount = 0;
      for (let i = 0; i < batchData.length; i += 100) {
        const chunk = batchData.slice(i, i + 100);
        const res = await prisma.schoolOnboardingRecord.createMany({
          data: chunk,
        });
        createdCount += res.count;
      }

      await writeAuditLog({
        userId: session.userId,
        action: 'SCHOOL_ONBOARDING_DEMO_BATCH_CREATED',
        entity: 'SchoolOnboardingRecord',
        details: { createdCount, startId: formatOnboardingSchoolId(startSeq), endId: formatOnboardingSchoolId(endSeq) },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        createdCount,
        startId: formatOnboardingSchoolId(startSeq),
        endId: formatOnboardingSchoolId(endSeq),
        message: `Generated ${createdCount} unique DEMO onboarding records (${formatOnboardingSchoolId(startSeq)} to ${formatOnboardingSchoolId(endSeq)}). Actual Partner Schools count is completely unaffected!`,
      });
    }

    if (action === 'create_one') {
      const schoolName = String(body.schoolName || '').trim().slice(0, 160);
      const notes = String(body.notes || '').trim().slice(0, 400) || 'Created manually by Super Admin as DEMO onboarding placeholder.';
      if (schoolName.length < 3) {
        return NextResponse.json({ error: 'Enter a label/name for the DEMO onboarding record.' }, { status: 400 });
      }
      const nextSeq = (await getLastSeq()) + 1;
      await setLastSeq(nextSeq);
      const schoolId = formatOnboardingSchoolId(nextSeq);
      const created = await prisma.schoolOnboardingRecord.create({
        data: {
          schoolId,
          sequenceNumber: nextSeq,
          schoolName: schoolName.includes('DEMO') ? schoolName : `${schoolName} (DEMO)`,
          recordType: 'DEMO',
          registrationStatus: 'NOT_REGISTERED',
          verificationStatus: 'NOT_VERIFIED',
          partnerStatus: 'NOT_A_PARTNER',
          dashboardAccess: 'NOT_ACTIVATED',
          recordSource: 'ADMIN_DEMO',
          notes,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'SCHOOL_ONBOARDING_DEMO_CREATED',
        entity: 'SchoolOnboardingRecord',
        entityId: created.id,
        details: { schoolId },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, record: created });
    }

    if (action === 'update') {
      const id = String(body.id || '');
      const existing = await prisma.schoolOnboardingRecord.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      if (existing.recordType === 'ACTUAL') {
        return NextResponse.json({ error: 'Actual registered school records must be managed through School Verification.' }, { status: 403 });
      }
      const allowedReg = new Set(['NOT_REGISTERED', 'REGISTERED', 'PENDING_VERIFICATION', 'APPROVED', 'REJECTED']);
      const allowedVer = new Set(['NOT_VERIFIED', 'PENDING', 'VERIFIED', 'REJECTED']);
      const allowedPartner = new Set(['NOT_A_PARTNER', 'APPROVED_PARTNER']);
      const allowedAccess = new Set(['NOT_ACTIVATED', 'ACTIVE', 'RESTRICTED']);
      const updated = await prisma.schoolOnboardingRecord.update({
        where: { id },
        data: {
          ...(typeof body.schoolName === 'string' && body.schoolName.trim().length >= 3
            ? { schoolName: body.schoolName.trim().slice(0, 160) }
            : {}),
          ...(typeof body.notes === 'string' ? { notes: body.notes.trim().slice(0, 400) } : {}),
          ...(typeof body.archived === 'boolean' ? { archived: body.archived } : {}),
          ...(typeof body.registrationStatus === 'string' && allowedReg.has(body.registrationStatus)
            ? { registrationStatus: body.registrationStatus }
            : {}),
          ...(typeof body.verificationStatus === 'string' && allowedVer.has(body.verificationStatus)
            ? { verificationStatus: body.verificationStatus }
            : {}),
          ...(typeof body.partnerStatus === 'string' && allowedPartner.has(body.partnerStatus)
            ? { partnerStatus: body.partnerStatus }
            : {}),
          ...(typeof body.dashboardAccess === 'string' && allowedAccess.has(body.dashboardAccess)
            ? { dashboardAccess: body.dashboardAccess }
            : {}),
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'SCHOOL_ONBOARDING_DEMO_UPDATED',
        entity: 'SchoolOnboardingRecord',
        entityId: id,
        details: {
          schoolId: existing.schoolId,
          registrationStatus: updated.registrationStatus,
          verificationStatus: updated.verificationStatus,
          partnerStatus: updated.partnerStatus,
          dashboardAccess: updated.dashboardAccess,
          archived: updated.archived,
        },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, record: updated });
    }

    if (action === 'delete') {
      const id = String(body.id || '');
      const existing = await prisma.schoolOnboardingRecord.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
      if (existing.recordType === 'ACTUAL') {
        return NextResponse.json({ error: 'Actual school records cannot be deleted here.' }, { status: 403 });
      }
      await prisma.schoolOnboardingRecord.delete({ where: { id } });
      // NEVER decrement school_onboarding_last_seq — deleted School IDs are never reused!
      await writeAuditLog({
        userId: session.userId,
        action: 'SCHOOL_ONBOARDING_DEMO_DELETED',
        entity: 'SchoolOnboardingRecord',
        entityId: id,
        details: { schoolId: existing.schoolId },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true });
    }

    if (action === 'bulk_action') {
      const bulkOp = String(body.bulkOp || '').toUpperCase();
      const selectAllMatching = Boolean(body.selectAllMatching);
      const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean) : [];
      const filter = String(body.filter || 'ALL').toUpperCase();
      const q = String(body.q || '').trim();

      const where: Record<string, any> = {};
      if (selectAllMatching) {
        if (filter === 'ARCHIVED') where.archived = true;
        else {
          where.archived = false;
          if (filter === 'DEMO') where.recordType = 'DEMO';
          else if (filter === 'ACTUAL') where.recordType = 'ACTUAL';
          else if (filter === 'PENDING') where.verificationStatus = 'PENDING';
          else if (filter === 'VERIFIED') where.verificationStatus = 'VERIFIED';
          else if (filter === 'APPROVED') where.partnerStatus = 'APPROVED_PARTNER';
          else if (filter === 'REJECTED') where.registrationStatus = 'REJECTED';
        }
        if (q) {
          where.OR = [{ schoolId: { contains: q } }, { schoolName: { contains: q } }, { recordSource: { contains: q } }];
        }
      } else {
        if (ids.length === 0) return NextResponse.json({ error: 'Select at least one record.' }, { status: 400 });
        where.id = { in: ids };
      }

      // Strictly protect ACTUAL registered schools from demo bulk mutations!
      const targets = await prisma.schoolOnboardingRecord.findMany({ where });
      const demoIds = targets.filter((t) => t.recordType === 'DEMO').map((t) => t.id);
      const skippedActual = targets.filter((t) => t.recordType === 'ACTUAL').map((t) => ({ id: t.schoolId, reason: 'Actual school record protected' }));

      if (bulkOp === 'ARCHIVE') {
        await prisma.schoolOnboardingRecord.updateMany({ where: { id: { in: demoIds } }, data: { archived: true } });
      } else if (bulkOp === 'RESTORE') {
        await prisma.schoolOnboardingRecord.updateMany({ where: { id: { in: demoIds } }, data: { archived: false } });
      } else if (bulkOp === 'ACTIVATE') {
        await prisma.schoolOnboardingRecord.updateMany({
          where: { id: { in: demoIds } },
          data: {
            registrationStatus: 'REGISTERED',
            verificationStatus: 'VERIFIED',
            partnerStatus: 'APPROVED_PARTNER',
            dashboardAccess: 'ACTIVE',
          },
        });
      } else if (bulkOp === 'DEACTIVATE') {
        await prisma.schoolOnboardingRecord.updateMany({
          where: { id: { in: demoIds } },
          data: {
            registrationStatus: 'NOT_REGISTERED',
            verificationStatus: 'NOT_VERIFIED',
            partnerStatus: 'NOT_A_PARTNER',
            dashboardAccess: 'NOT_ACTIVATED',
          },
        });
      } else if (bulkOp === 'DELETE') {
        // NEVER decrement school_onboarding_last_seq — deleted IDs are never reused!
        await prisma.schoolOnboardingRecord.deleteMany({ where: { id: { in: demoIds } } });
      } else {
        return NextResponse.json({ error: 'Unsupported bulk operation.' }, { status: 400 });
      }

      await writeAuditLog({
        userId: session.userId,
        action: `SCHOOL_ONBOARDING_BULK_${bulkOp}`,
        entity: 'SchoolOnboardingRecord',
        details: { count: demoIds.length, skippedActual: skippedActual.length, selectAllMatching },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        succeeded: demoIds.length,
        failed: skippedActual,
        message: `${bulkOp} applied to ${demoIds.length} DEMO record(s)${skippedActual.length ? ` (${skippedActual.length} actual protected record(s) skipped)` : ''}.`,
      });
    }

    if (action === 'export_xlsx') {
      const rows = await prisma.schoolOnboardingRecord.findMany({
        orderBy: { sequenceNumber: 'asc' },
      });
      const buf = await buildXlsxBuffer(
        'School Onboarding IDs',
        ['School ID', 'School Name', 'Record Type', 'Registration Status', 'Verification Status', 'Partner Status', 'Dashboard Access', 'Source', 'Archived', 'Created Date'],
        rows.map((r) => [
          r.schoolId,
          r.schoolName,
          r.recordType,
          r.registrationStatus,
          r.verificationStatus,
          r.partnerStatus,
          r.dashboardAccess,
          r.recordSource,
          r.archived ? 'YES' : 'NO',
          r.createdAt.toISOString().slice(0, 10),
        ])
      );
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="School-Onboarding-Records-2027.xlsx"',
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[admin/school-onboarding] Error:', err);
    return NextResponse.json({ error: 'School onboarding operation failed.' }, { status: 500 });
  }
}
