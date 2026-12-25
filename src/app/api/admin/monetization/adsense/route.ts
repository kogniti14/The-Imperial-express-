import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireSuperAdmin, writeAuditLog, getClientIp, getUserAgent } from '@/lib/auth';
import {
  getOrCreateAdSenseConfig,
  normalizePublisherId,
  normalizeAdClientId,
  isValidPublisherId,
  isValidAdClientId,
  formatAdsTxtLine,
  parsePageControls,
  getReportingApiEnvStatus,
  ELIGIBLE_AD_PAGES,
  AD_PLACEMENTS,
  PROHIBITED_AD_PATH_PREFIXES,
} from '@/lib/adsense';

const VALID_APPROVAL_STATUSES = ['NOT_CONNECTED', 'PENDING_APPROVAL', 'APPROVED', 'DISAPPROVED', 'SUSPENDED'];
const VALID_FREQUENCIES = ['LOW', 'BALANCED', 'STANDARD'];

export async function GET() {
  const { errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  try {
    const config = await getOrCreateAdSenseConfig();
    const units = await prisma.adSenseUnit.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });
    const reportingApi = getReportingApiEnvStatus();
    const privacyPage = await prisma.cmsPage.findUnique({ where: { slug: 'privacy' }, select: { slug: true, updatedAt: true } });

    return NextResponse.json({
      config: {
        ...config,
        pageControls: parsePageControls(config.pageControls),
      },
      units,
      eligiblePages: ELIGIBLE_AD_PAGES,
      placements: AD_PLACEMENTS,
      prohibitedPrefixes: PROHIBITED_AD_PATH_PREFIXES,
      reportingApi,
      compliance: {
        hasValidPublisherId: isValidPublisherId(config.publisherId),
        hasValidAdClientId: isValidAdClientId(config.adClientId),
        hasVerificationTag: Boolean(config.verificationMetaTag || isValidAdClientId(config.adClientId)),
        hasAdsTxt: Boolean(config.adsTxtContent?.trim() || formatAdsTxtLine(config.publisherId)),
        hasPrivacyPolicy: Boolean(privacyPage),
        consentBannerEnabled: config.requireConsent,
        childDirectedProtection: config.childDirectedMode,
        prohibitedPagesProtected: true,
        reportingApiConfigured: reportingApi.configured,
      },
    });
  } catch (err) {
    console.error('AdSense config GET error:', err);
    return NextResponse.json({ error: 'Unable to load AdSense configuration.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const { session, errorResponse } = await requireSuperAdmin();
  if (errorResponse) return errorResponse;

  const ip = getClientIp(req);
  const ua = getUserAgent(req);

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const current = await getOrCreateAdSenseConfig();

    if (action === 'save_config') {
      const pubId = normalizePublisherId(body.publisherId);
      const clientId = normalizeAdClientId(body.adClientId, pubId);
      if (pubId && !isValidPublisherId(pubId)) {
        return NextResponse.json({ error: 'Publisher ID must match format: pub-1234567890123456 (16 digits).' }, { status: 400 });
      }
      if (clientId && !isValidAdClientId(clientId)) {
        return NextResponse.json({ error: 'Ad Client ID must match format: ca-pub-1234567890123456 (16 digits).' }, { status: 400 });
      }

      const approvalStatus = VALID_APPROVAL_STATUSES.includes(body.approvalStatus)
        ? body.approvalStatus
        : !pubId
        ? 'NOT_CONNECTED'
        : current.approvalStatus === 'NOT_CONNECTED'
        ? 'PENDING_APPROVAL'
        : current.approvalStatus;

      const adsTxtContent =
        typeof body.adsTxtContent === 'string' && body.adsTxtContent.trim()
          ? body.adsTxtContent.trim()
          : pubId
          ? formatAdsTxtLine(pubId)
          : null;

      const nextFrequency = VALID_FREQUENCIES.includes(body.adFrequency) ? body.adFrequency : current.adFrequency;

      const updated = await prisma.adSenseConfig.update({
        where: { id: 'default' },
        data: {
          publisherId: pubId,
          adClientId: clientId,
          verificationMetaTag: body.verificationMetaTag ? String(body.verificationMetaTag).trim() : clientId,
          verificationCode: body.verificationCode ? String(body.verificationCode).trim() : null,
          adsTxtContent,
          approvalStatus,
          adsEnabled: approvalStatus === 'APPROVED' ? Boolean(body.adsEnabled ?? current.adsEnabled) : false,
          autoAdsEnabled: Boolean(body.autoAdsEnabled ?? current.autoAdsEnabled),
          manualAdsEnabled: Boolean(body.manualAdsEnabled ?? current.manualAdsEnabled),
          childDirectedMode: Boolean(body.childDirectedMode ?? current.childDirectedMode),
          requireConsent: Boolean(body.requireConsent ?? current.requireConsent),
          previewMode: Boolean(body.previewMode ?? current.previewMode),
          adFrequency: nextFrequency,
          lastError: null,
          updatedById: session.userId,
        },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_CONFIG_UPDATED',
        entity: 'AdSenseConfig',
        entityId: 'default',
        previousValues: {
          publisherId: current.publisherId,
          adClientId: current.adClientId,
          approvalStatus: current.approvalStatus,
          adsEnabled: current.adsEnabled,
          autoAdsEnabled: current.autoAdsEnabled,
          childDirectedMode: current.childDirectedMode,
        },
        newValues: {
          publisherId: updated.publisherId,
          adClientId: updated.adClientId,
          approvalStatus: updated.approvalStatus,
          adsEnabled: updated.adsEnabled,
          autoAdsEnabled: updated.autoAdsEnabled,
          childDirectedMode: updated.childDirectedMode,
        },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({
        success: true,
        message: 'Google AdSense settings saved.',
        config: { ...updated, pageControls: parsePageControls(updated.pageControls) },
      });
    }

    if (action === 'disconnect') {
      const updated = await prisma.adSenseConfig.update({
        where: { id: 'default' },
        data: {
          publisherId: null,
          adClientId: null,
          verificationMetaTag: null,
          verificationCode: null,
          adsTxtContent: null,
          approvalStatus: 'NOT_CONNECTED',
          adsEnabled: false,
          autoAdsEnabled: false,
          manualAdsEnabled: false,
          previewMode: false,
          lastError: null,
          updatedById: session.userId,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_DISCONNECTED',
        entity: 'AdSenseConfig',
        entityId: 'default',
        previousValues: { publisherId: current.publisherId, approvalStatus: current.approvalStatus, adsEnabled: current.adsEnabled },
        newValues: { publisherId: null, approvalStatus: 'NOT_CONNECTED', adsEnabled: false },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Google AdSense account disconnected and all ads disabled.', config: updated });
    }

    if (action === 'save_page_controls') {
      const incoming = typeof body.pageControls === 'object' && body.pageControls ? body.pageControls : {};
      const cleaned: Record<string, boolean> = {};
      for (const page of ELIGIBLE_AD_PAGES) {
        cleaned[page.key] = Boolean(incoming[page.key]);
      }
      const updated = await prisma.adSenseConfig.update({
        where: { id: 'default' },
        data: {
          pageControls: JSON.stringify(cleaned),
          adFrequency: VALID_FREQUENCIES.includes(body.adFrequency) ? body.adFrequency : current.adFrequency,
          previewMode: body.previewMode !== undefined ? Boolean(body.previewMode) : current.previewMode,
          updatedById: session.userId,
        },
      });
      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_PLACEMENTS_UPDATED',
        entity: 'AdSenseConfig',
        entityId: 'default',
        previousValues: { pageControls: parsePageControls(current.pageControls), adFrequency: current.adFrequency, previewMode: current.previewMode },
        newValues: { pageControls: cleaned, adFrequency: updated.adFrequency, previewMode: updated.previewMode },
        status: 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });
      return NextResponse.json({ success: true, message: 'Page & placement controls saved.', config: { ...updated, pageControls: cleaned } });
    }

    if (action === 'test_integration') {
      const issues: string[] = [];
      const checks: Array<{ label: string; ok: boolean; detail: string }> = [];

      const pubOk = isValidPublisherId(current.publisherId);
      checks.push({
        label: 'Publisher ID Format',
        ok: pubOk,
        detail: pubOk ? `Valid (${current.publisherId})` : 'Missing or invalid (expected pub-16 digits).',
      });
      if (!pubOk) issues.push('Valid Publisher ID missing');

      const clientOk = isValidAdClientId(current.adClientId);
      checks.push({
        label: 'Ad Client ID Format',
        ok: clientOk,
        detail: clientOk ? `Valid (${current.adClientId})` : 'Missing or invalid (expected ca-pub-16 digits).',
      });
      if (!clientOk) issues.push('Valid Ad Client ID missing');

      const adsTxtOk = Boolean(current.adsTxtContent?.trim() || formatAdsTxtLine(current.publisherId));
      checks.push({
        label: 'ads.txt Declaration',
        ok: adsTxtOk,
        detail: adsTxtOk ? 'Ready at /ads.txt' : 'Not configured yet.',
      });
      if (!adsTxtOk) issues.push('ads.txt missing');

      const approvedOk = current.approvalStatus === 'APPROVED';
      checks.push({
        label: 'Google AdSense Approval Status',
        ok: approvedOk,
        detail: approvedOk
          ? current.adsEnabled
            ? 'APPROVED & Live Ads Enabled'
            : 'APPROVED (Master Switch currently OFF)'
          : `Status: ${current.approvalStatus} — live ads stay suppressed until APPROVED.`,
      });

      const env = getReportingApiEnvStatus();
      checks.push({
        label: 'Reporting API v2 OAuth (.env)',
        ok: env.configured,
        detail: env.configured ? 'OAuth credentials detected.' : `Missing: ${env.missingKeys.join(', ')}`,
      });

      const lastError = issues.length ? issues.join('; ') : null;
      await prisma.adSenseConfig.update({
        where: { id: 'default' },
        data: { lastCheckedAt: new Date(), lastError },
      });

      await writeAuditLog({
        userId: session.userId,
        action: 'ADSENSE_DIAGNOSTIC_RUN',
        entity: 'AdSenseConfig',
        entityId: 'default',
        details: { issues, checksCount: checks.length },
        status: issues.length ? 'INFO' : 'SUCCESS',
        ipAddress: ip,
        userAgent: ua,
      });

      return NextResponse.json({ success: true, checks, issues, checkedAt: new Date().toISOString() });
    }

    return NextResponse.json({ error: 'Unsupported AdSense action.' }, { status: 400 });
  } catch (err) {
    console.error('AdSense config POST error:', err);
    return NextResponse.json({ error: 'Unable to update AdSense configuration.' }, { status: 500 });
  }
}
