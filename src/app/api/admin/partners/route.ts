import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getClientIp, getUserAgent, requireSuperAdmin, writeAuditLog } from '@/lib/auth';
import {
  PARTNER_CATEGORY_MAP,
  validatePartnerLogoDataUri,
  validatePartnerWebsiteUrl,
} from '@/lib/partner-constants';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  const sp = req.nextUrl.searchParams;
  const view = sp.get('view');
  const id = sp.get('id');

  if (view === 'history' && id) {
    const logs = await prisma.auditLog.findMany({
      where: { entity: 'IndustryPartner', entityId: id },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return NextResponse.json({ history: logs });
  }

  const q = (sp.get('q') || '').trim().toLowerCase();
  const category = (sp.get('category') || '').trim();
  const status = (sp.get('status') || '').trim().toUpperCase();

  const rows = await prisma.industryPartner.findMany({
    select: {
      id: true,
      partnerCode: true,
      name: true,
      category: true,
      logoMimeType: true,
      logoVersion: true,
      logoDarkData: true,
      websiteUrl: true,
      description: true,
      displayOrder: true,
      status: true,
      enabled: true,
      showOnHomepage: true,
      createdByName: true,
      updatedByName: true,
      publishedAt: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: [{ displayOrder: 'asc' }, { updatedAt: 'desc' }],
    take: 300,
  });

  const mapped = rows.map(({ logoDarkData, ...rest }) => ({
    ...rest,
    hasDarkLogo: Boolean(logoDarkData),
    logoUrl: `/api/partners/${rest.id}/logo?v=${rest.logoVersion}`,
  }));

  const summary = {
    total: mapped.length,
    published: mapped.filter((r) => r.status === 'PUBLISHED' && r.enabled).length,
    draft: mapped.filter((r) => r.status === 'DRAFT').length,
    unpublished: mapped.filter((r) => r.status === 'UNPUBLISHED').length,
    disabled: mapped.filter((r) => !r.enabled).length,
    archived: mapped.filter((r) => r.status === 'ARCHIVED').length,
  };

  let filtered = mapped;
  if (q) filtered = filtered.filter((r) => `${r.name} ${r.partnerCode} ${r.category} ${r.description || ''}`.toLowerCase().includes(q));
  if (category) filtered = filtered.filter((r) => r.category === category);
  if (status) {
    if (status === 'DISABLED') filtered = filtered.filter((r) => !r.enabled);
    else filtered = filtered.filter((r) => r.status === status);
  }

  return NextResponse.json({ summary, partners: filtered });
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();
  if (auth.errorResponse) return auth.errorResponse;
  const session = auth.session;
  const ip = getClientIp(req);
  const ua = getUserAgent(req);
  const actor = session.name || session.email;

  try {
    const body = await req.json();
    const action = String(body.action || '').toLowerCase();

    if (action === 'create') {
      const name = String(body.name || '').trim().slice(0, 140);
      if (name.length < 2) return NextResponse.json({ error: 'Organisation / Partner Name is required.' }, { status: 400 });

      const category = String(body.category || 'INDUSTRY_PARTNER');
      if (!PARTNER_CATEGORY_MAP.has(category)) return NextResponse.json({ error: 'Select a valid partner category.' }, { status: 400 });

      const logoCheck = validatePartnerLogoDataUri(String(body.logoData || ''));
      if (!logoCheck.ok) return NextResponse.json({ error: logoCheck.error }, { status: 400 });

      let logoDarkData: string | null = null;
      if (body.logoDarkData) {
        const darkCheck = validatePartnerLogoDataUri(String(body.logoDarkData));
        if (!darkCheck.ok) return NextResponse.json({ error: `Dark logo: ${darkCheck.error}` }, { status: 400 });
        logoDarkData = darkCheck.dataUri;
      }

      const urlCheck = validatePartnerWebsiteUrl(body.websiteUrl);
      if (!urlCheck.ok) return NextResponse.json({ error: urlCheck.error }, { status: 400 });

      const isPublish = body.status === 'PUBLISHED';
      const partnerCode = `IE-PRT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const created = await prisma.industryPartner.create({
        data: {
          partnerCode,
          name,
          category,
          logoData: logoCheck.dataUri,
          logoDarkData,
          logoMimeType: logoCheck.mimeType,
          logoVersion: 1,
          websiteUrl: urlCheck.url,
          description: String(body.description || '').trim().slice(0, 300) || null,
          displayOrder: Math.max(0, Number(body.displayOrder ?? 0) || 0),
          status: isPublish ? 'PUBLISHED' : 'DRAFT',
          enabled: body.enabled !== false,
          showOnHomepage: body.showOnHomepage !== false,
          createdById: session.userId,
          createdByName: actor,
          updatedById: session.userId,
          updatedByName: actor,
          publishedAt: isPublish ? new Date() : null,
        },
        select: { id: true, partnerCode: true, name: true, status: true, enabled: true, category: true, displayOrder: true, logoVersion: true },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'PARTNER_CREATED',
        entity: 'IndustryPartner',
        entityId: created.id,
        newValues: { partnerCode, name, category, status: created.status },
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: true, partner: created });
    }

    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Partner ID is required.' }, { status: 400 });

    const existing = await prisma.industryPartner.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: 'Partner not found.' }, { status: 404 });

    if (action === 'edit') {
      const name = String(body.name ?? existing.name).trim().slice(0, 140);
      if (name.length < 2) return NextResponse.json({ error: 'Organisation Name is required.' }, { status: 400 });
      const category = String(body.category ?? existing.category);
      if (!PARTNER_CATEGORY_MAP.has(category)) return NextResponse.json({ error: 'Invalid partner category.' }, { status: 400 });

      const urlCheck = validatePartnerWebsiteUrl(body.websiteUrl !== undefined ? body.websiteUrl : existing.websiteUrl);
      if (!urlCheck.ok) return NextResponse.json({ error: urlCheck.error }, { status: 400 });

      const updated = await prisma.industryPartner.update({
        where: { id },
        data: {
          name,
          category,
          websiteUrl: urlCheck.url,
          description: body.description !== undefined ? (String(body.description).trim().slice(0, 300) || null) : existing.description,
          displayOrder: body.displayOrder !== undefined ? Math.max(0, Number(body.displayOrder) || 0) : existing.displayOrder,
          showOnHomepage: body.showOnHomepage !== undefined ? Boolean(body.showOnHomepage) : existing.showOnHomepage,
          updatedById: session.userId,
          updatedByName: actor,
        },
        select: { id: true, name: true, category: true, displayOrder: true, showOnHomepage: true },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'PARTNER_UPDATED',
        entity: 'IndustryPartner',
        entityId: id,
        previousValues: { name: existing.name, category: existing.category, displayOrder: existing.displayOrder },
        newValues: { name: updated.name, category: updated.category, displayOrder: updated.displayOrder },
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, partner: updated });
    }

    if (action === 'replace_logo') {
      const isDark = body.variant === 'dark';
      const logoCheck = validatePartnerLogoDataUri(String(body.logoData || ''));
      if (!logoCheck.ok) return NextResponse.json({ error: logoCheck.error }, { status: 400 });
      const updated = await prisma.industryPartner.update({
        where: { id },
        data: {
          ...(isDark
            ? { logoDarkData: logoCheck.dataUri }
            : { logoData: logoCheck.dataUri, logoMimeType: logoCheck.mimeType }),
          logoVersion: { increment: 1 },
          updatedById: session.userId,
          updatedByName: actor,
        },
        select: { id: true, logoVersion: true },
      });
      await writeAuditLog({ userId: session.userId, action: 'PARTNER_LOGO_REPLACED', entity: 'IndustryPartner', entityId: id, details: { variant: isDark ? 'dark' : 'light', newVersion: updated.logoVersion }, ipAddress: ip, userAgent: ua });
      return NextResponse.json({ success: true, logoVersion: updated.logoVersion });
    }

    if (action === 'publish') {
      await prisma.industryPartner.update({ where: { id }, data: { status: 'PUBLISHED', enabled: true, publishedAt: new Date(), updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'unpublish') {
      await prisma.industryPartner.update({ where: { id }, data: { status: 'UNPUBLISHED', updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'enable') {
      await prisma.industryPartner.update({ where: { id }, data: { enabled: true, updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'disable') {
      await prisma.industryPartner.update({ where: { id }, data: { enabled: false, updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'archive') {
      await prisma.industryPartner.update({ where: { id }, data: { status: 'ARCHIVED', archivedAt: new Date(), updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'restore') {
      await prisma.industryPartner.update({ where: { id }, data: { status: 'DRAFT', archivedAt: null, updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'toggle_homepage') {
      await prisma.industryPartner.update({ where: { id }, data: { showOnHomepage: Boolean(body.showOnHomepage), updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'reorder') {
      await prisma.industryPartner.update({ where: { id }, data: { displayOrder: Math.max(0, Number(body.displayOrder || 0)), updatedById: session.userId, updatedByName: actor } });
    } else if (action === 'delete') {
      await prisma.recycleBinItem.create({
        data: {
          moduleName: 'Industry Partners',
          entityType: 'IndustryPartner',
          entityId: id,
          recordTitle: `${existing.name} (${existing.partnerCode})`,
          snapshotJson: JSON.stringify(existing),
          deletionReason: String(body.reason || '').trim() || 'Removed via Partners & Collaborators Management',
          deletedById: session.userId,
          deletedByName: actor,
          isCritical: false,
        },
      });
      await prisma.industryPartner.delete({ where: { id } });
    } else {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }

    await writeAuditLog({
      userId: session.userId,
      action: `PARTNER_${action.toUpperCase()}`,
      entity: 'IndustryPartner',
      entityId: id,
      details: { name: existing.name, reason: body.reason || undefined },
      ipAddress: ip,
      userAgent: ua,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[admin/partners] Error:', err);
    return NextResponse.json({ error: 'Could not perform partner operation.' }, { status: 500 });
  }
}
