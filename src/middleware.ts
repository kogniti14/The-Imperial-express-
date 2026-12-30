import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';
import { updateSupabaseSession, applySupabaseCookies } from '@/lib/supabase/middleware';

const SESSION_COOKIE_NAME = 'ie_session';

function getSecret() {
  return new TextEncoder().encode(
    process.env.JWT_SECRET || 'imperial-express-dev-fallback-secret-change-in-production'
  );
}

// Fast in-memory TTL cache for maintenance status inside the server process.
// Eliminates loopback HTTP fetch lag on every single page/API request!
const gMaint = globalThis as unknown as {
  __ieMwMaintCache?: { isLocked: boolean; expiresAt: number };
};
const MAINT_CACHE_TTL_MS = 5_000;

// Essential infrastructure routes that remain operational during Maintenance / Emergency Lockdown
function isMaintenanceExempt(pathname: string): boolean {
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/images') ||
    pathname === '/favicon.ico' ||
    pathname === '/icon.png' ||
    pathname === '/ads.txt' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/maintenance' ||
    pathname === '/login' ||
    pathname === '/setup' ||
    pathname === '/auth/callback' ||
    pathname === '/api/health' ||
    pathname === '/api/webhooks/deploy' ||
    pathname === '/api/payments/webhook' ||
    pathname === '/api/public/maintenance-status' ||
    pathname === '/api/public/version' ||
    pathname === '/api/public/events' ||
    pathname === '/api/public/auth-config' ||
    pathname === '/api/public/site-config' ||
    pathname === '/api/public/adsense' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/logout' ||
    pathname === '/api/auth/me' ||
    pathname === '/api/auth/supabase/session' ||
    pathname === '/api/events/stream'
  ) {
    return true;
  }
  return false;
}

async function getSessionInfo(request: NextRequest): Promise<{ role: string | null; profileStatus: string; dashboardAccessStatus: string }> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return { role: null, profileStatus: 'COMPLETED', dashboardAccessStatus: 'ACTIVE' };
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return {
      role: payload.role ? String(payload.role) : null,
      profileStatus: payload.profileStatus ? String(payload.profileStatus) : 'COMPLETED',
      dashboardAccessStatus: payload.dashboardAccessStatus ? String(payload.dashboardAccessStatus) : 'ACTIVE',
    };
  } catch {
    return { role: null, profileStatus: 'COMPLETED', dashboardAccessStatus: 'ACTIVE' };
  }
}

async function isMaintenanceLocked(request: NextRequest): Promise<boolean> {
  const now = Date.now();
  const cached = gMaint.__ieMwMaintCache;
  if (cached && cached.expiresAt > now) {
    return cached.isLocked;
  }

  const port = process.env.PORT || '3000';
  const statusUrl = `http://127.0.0.1:${port}/api/public/maintenance-status`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch(statusUrl, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'x-maintenance-check': '1' },
    }).finally(() => clearTimeout(timer));

    if (res.ok) {
      const data = await res.json();
      const locked = Boolean(data?.isLocked);
      gMaint.__ieMwMaintCache = { isLocked: locked, expiresAt: now + MAINT_CACHE_TTL_MS };
      return locked;
    }
  } catch {
    // Do NOT stall requests with a slow hairpin HTTPS fallback on every page load
    // Client-side PublicLayout + backend requireAuth() provide defense-in-depth!
  }

  // Fallback check: cache briefly (3s) on error so we never hammer loopback during startup
  gMaint.__ieMwMaintCache = { isLocked: cached?.isLocked ?? false, expiresAt: now + 3_000 };
  return cached?.isLocked ?? false;
}

function buildPublicUrl(request: NextRequest, targetPath: string, forceHost?: string): URL {
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const fwdHost = (forceHost || request.headers.get('x-forwarded-host') || request.headers.get('host') || '').split(',')[0].trim();
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(fwdHost);
  if (fwdHost && !isLocal) {
    const cleanHost = fwdHost.replace(/:\d+$/, '');
    const proto = fwdProto || 'https';
    return new URL(targetPath, `${proto}://${cleanHost}`);
  }
  return new URL(targetPath, request.url);
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Canonicalize www.theimperialexpress.com -> theimperialexpress.com (without internal :3000 port!)
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
  if (host === 'www.theimperialexpress.com' && request.method === 'GET' && !pathname.startsWith('/api/')) {
    return NextResponse.redirect(buildPublicUrl(request, `${pathname}${search}`, 'theimperialexpress.com'), 308);
  }

  const isApi = pathname.startsWith('/api/');
  const isAdminRoute = pathname.startsWith('/admin');
  const isStudentRoute = pathname.startsWith('/student');
  const isSchoolRoute = pathname.startsWith('/school');
  const isExamRunner = pathname.startsWith('/exam/');
  const isCompleteProfile = pathname.startsWith('/complete-profile');

  // Refresh Supabase Auth cookies (no-op when Supabase public env vars aren't set yet)
  const sb = await updateSupabaseSession(request);

  // Authoritative role & profile completion resolution:
  // 1) Existing `ie_session` HttpOnly JWT cookie (authoritative RBAC across all 7 roles)
  // 2) Verified Supabase Auth `app_metadata.role` (NEVER `user_metadata`!)
  const ieSession = await getSessionInfo(request);
  const role = ieSession.role || (sb.user ? sb.appMetadataRole || 'STUDENT' : null);
  const profileStatus = ieSession.profileStatus || 'COMPLETED';
  const dashboardAccessStatus = ieSession.dashboardAccessStatus || 'ACTIVE';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isStaff = Boolean(role && ['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(role));

  // 1. Check Global Maintenance Mode / Emergency Lockdown (fast 5s cached check)
  if (!isMaintenanceExempt(pathname) && !isSuperAdmin) {
    const locked = await isMaintenanceLocked(request);
    if (locked) {
      if (isApi) {
        return applySupabaseCookies(
          NextResponse.json(
            { error: 'Website is currently under maintenance. Only authorized Super Admin access is permitted.' },
            { status: 503 }
          ),
          sb.supabaseCookies
        );
      }
      return applySupabaseCookies(NextResponse.redirect(buildPublicUrl(request, '/maintenance')), sb.supabaseCookies);
    }
  }

  // 2. Normal RBAC + Mandatory First-Time Profile Completion guards
  if (!isAdminRoute && !isStudentRoute && !isSchoolRoute && !isExamRunner && !isCompleteProfile) {
    return sb.response;
  }

  if (!role) {
    const loginPath = isSchoolRoute ? '/login/school' : isStudentRoute || isExamRunner || isCompleteProfile ? '/login/student' : '/login';
    const url = buildPublicUrl(request, loginPath);
    url.searchParams.set('next', pathname);
    return applySupabaseCookies(NextResponse.redirect(url), sb.supabaseCookies);
  }

  // Strictly block dashboard/exam direct URL access until profile is COMPLETED AND dashboard access is ACTIVE!
  if ((isStudentRoute || isSchoolRoute || isExamRunner) && !isStaff && (profileStatus !== 'COMPLETED' || dashboardAccessStatus !== 'ACTIVE')) {
    return applySupabaseCookies(NextResponse.redirect(buildPublicUrl(request, '/complete-profile')), sb.supabaseCookies);
  }

  if (isCompleteProfile && isStaff) {
    return applySupabaseCookies(NextResponse.redirect(buildPublicUrl(request, '/admin')), sb.supabaseCookies);
  }

  if (isAdminRoute && !['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(role)) {
    return applySupabaseCookies(NextResponse.redirect(buildPublicUrl(request, '/')), sb.supabaseCookies);
  }
  if (isSchoolRoute && !['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN'].includes(role)) {
    return applySupabaseCookies(NextResponse.redirect(buildPublicUrl(request, '/')), sb.supabaseCookies);
  }
  if ((isStudentRoute || isExamRunner) && !['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN'].includes(role)) {
    return applySupabaseCookies(NextResponse.redirect(buildPublicUrl(request, '/')), sb.supabaseCookies);
  }

  return sb.response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|images/|robots.txt|sitemap.xml|ads.txt).*)'],
};
