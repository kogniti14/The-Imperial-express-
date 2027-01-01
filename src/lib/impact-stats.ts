import prisma from './prisma';

export type ImpactDisplayMode = 'LIVE' | 'LIVE_PLUS_BASELINE' | 'TARGET';

export interface ImpactMetricConfig {
  enabled: boolean;
  label: string;
  showPlus: boolean;
  displayMode: ImpactDisplayMode;
  baseline: number;
  baselineApproved: boolean;
  baselineSource: string;
  baselineApprovedBy: string | null;
  baselineApprovedAt: string | null;
  targetValue: number;
}

export interface ImpactStatsConfig {
  schools: ImpactMetricConfig;
  scholars: ImpactMetricConfig;
  certificates: ImpactMetricConfig;
  updatedAt: string;
}

export interface ComputedImpactMetric {
  key: 'schools' | 'scholars' | 'certificates';
  enabled: boolean;
  label: string;
  displayValue: number;
  showPlus: boolean;
  displayMode: ImpactDisplayMode;
  isTarget: boolean;
  actual: number;
  baseline: number;
  baselineApproved: boolean;
  baselineSource: string;
  baselineApprovedBy: string | null;
  baselineApprovedAt: string | null;
  targetValue: number;
}

export const IMPACT_STATS_SETTING_KEY = 'impact_stats_config';

export const DEFAULT_IMPACT_STATS_CONFIG: ImpactStatsConfig = {
  schools: {
    enabled: true,
    label: 'Partner Schools',
    showPlus: true,
    displayMode: 'LIVE', // Honest by default: NEVER show unverified figures as actual achievements!
    baseline: 0,
    baselineApproved: false,
    baselineSource: '',
    baselineApprovedBy: null,
    baselineApprovedAt: null,
    targetValue: 500,
  },
  scholars: {
    enabled: true,
    label: 'Enrolled Scholars',
    showPlus: true,
    displayMode: 'LIVE',
    baseline: 0,
    baselineApproved: false,
    baselineSource: '',
    baselineApprovedBy: null,
    baselineApprovedAt: null,
    targetValue: 100000,
  },
  certificates: {
    enabled: true,
    label: 'Verified Certificates',
    showPlus: true,
    displayMode: 'LIVE',
    baseline: 0,
    baselineApproved: false,
    baselineSource: '',
    baselineApprovedBy: null,
    baselineApprovedAt: null,
    targetValue: 100000,
  },
  updatedAt: new Date(0).toISOString(),
};

function sanitizeMetric(raw: any, fallback: ImpactMetricConfig): ImpactMetricConfig {
  const mode: ImpactDisplayMode =
    raw?.displayMode === 'LIVE_PLUS_BASELINE' || raw?.displayMode === 'TARGET' || raw?.displayMode === 'LIVE'
      ? raw.displayMode
      : fallback.displayMode;
  const baseline = Math.max(0, Math.floor(Number(raw?.baseline ?? fallback.baseline) || 0));
  const baselineApproved = Boolean(raw?.baselineApproved) && baseline >= 0;
  const targetValue = Math.max(0, Math.floor(Number(raw?.targetValue ?? fallback.targetValue) || 0));

  return {
    enabled: raw?.enabled !== false,
    label: typeof raw?.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 60) : fallback.label,
    showPlus: raw?.showPlus !== false,
    displayMode: mode === 'LIVE_PLUS_BASELINE' && !baselineApproved ? 'LIVE' : mode,
    baseline,
    baselineApproved,
    baselineSource: typeof raw?.baselineSource === 'string' ? raw.baselineSource.trim().slice(0, 240) : '',
    baselineApprovedBy: typeof raw?.baselineApprovedBy === 'string' ? raw.baselineApprovedBy : null,
    baselineApprovedAt: typeof raw?.baselineApprovedAt === 'string' ? raw.baselineApprovedAt : null,
    targetValue,
  };
}

export async function getImpactStatsConfig(): Promise<ImpactStatsConfig> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: IMPACT_STATS_SETTING_KEY },
    });
    if (!row?.value) return DEFAULT_IMPACT_STATS_CONFIG;
    const parsed = JSON.parse(row.value);
    return {
      schools: sanitizeMetric(parsed.schools, DEFAULT_IMPACT_STATS_CONFIG.schools),
      scholars: sanitizeMetric(parsed.scholars, DEFAULT_IMPACT_STATS_CONFIG.scholars),
      certificates: sanitizeMetric(parsed.certificates, DEFAULT_IMPACT_STATS_CONFIG.certificates),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch {
    return DEFAULT_IMPACT_STATS_CONFIG;
  }
}

export async function computeImpactStatistics(): Promise<{
  metrics: ComputedImpactMetric[];
  config: ImpactStatsConfig;
  updatedAt: string;
}> {
  const [config, actualSchools, actualScholars, actualCertificates] = await Promise.all([
    getImpactStatsConfig(),
    // Strict counting rules using efficient DB aggregation queries:
    prisma.school.count({ where: { status: 'APPROVED' } }),
    prisma.studentProfile.count({ where: { user: { isActive: true } } }),
    prisma.certificate.count({ where: { revoked: false } }),
  ]);

  const mapMetric = (
    key: 'schools' | 'scholars' | 'certificates',
    cfg: ImpactMetricConfig,
    actual: number
  ): ComputedImpactMetric => {
    let displayValue = actual;
    let isTarget = false;
    if (cfg.displayMode === 'TARGET') {
      displayValue = cfg.targetValue;
      isTarget = true;
    } else if (cfg.displayMode === 'LIVE_PLUS_BASELINE' && cfg.baselineApproved) {
      displayValue = actual + cfg.baseline;
    }
    return {
      key,
      enabled: cfg.enabled,
      label: cfg.label,
      displayValue,
      showPlus: cfg.showPlus,
      displayMode: cfg.displayMode,
      isTarget,
      actual,
      baseline: cfg.baseline,
      baselineApproved: cfg.baselineApproved,
      baselineSource: cfg.baselineSource,
      baselineApprovedBy: cfg.baselineApprovedBy,
      baselineApprovedAt: cfg.baselineApprovedAt,
      targetValue: cfg.targetValue,
    };
  };

  return {
    metrics: [
      mapMetric('schools', config.schools, actualSchools),
      mapMetric('scholars', config.scholars, actualScholars),
      mapMetric('certificates', config.certificates, actualCertificates),
    ],
    config,
    updatedAt: new Date().toISOString(),
  };
}
