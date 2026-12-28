/**
 * Centralized Release Identity & Live Content Revision tracking.
 * Used by /api/health, /api/public/version, /api/public/events, and LiveUpdateManager
 * so browsers and CI/CD can verify the exact running production version instantaneously.
 */
const gRel = globalThis as unknown as {
  __ieContentRevision?: number;
  __ieLastContentEntity?: string;
  __ieLastContentAt?: string;
};

export function getAppVersion(): string {
  return (
    process.env.NEXT_PUBLIC_APP_VERSION ||
    process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
    process.env.GITHUB_SHA?.slice(0, 7) ||
    'dev'
  );
}

export function getAppBuildTime(): string {
  return process.env.NEXT_PUBLIC_BUILD_TIME || new Date().toISOString();
}

export function getContentRevisionState() {
  return {
    revision: gRel.__ieContentRevision || 1,
    lastEntity: gRel.__ieLastContentEntity || null,
    lastUpdatedAt: gRel.__ieLastContentAt || null,
  };
}

export function bumpContentRevision(entity?: string) {
  gRel.__ieContentRevision = (gRel.__ieContentRevision || 1) + 1;
  if (entity) gRel.__ieLastContentEntity = entity;
  gRel.__ieLastContentAt = new Date().toISOString();
  return getContentRevisionState();
}
