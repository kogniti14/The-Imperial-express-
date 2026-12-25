import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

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
    pathname === '/api/health' ||
    pathname === '/api/webhooks/deploy' ||
    pathname === '/api/payments/webhook' ||
    pathname === '/api/public/maintenance-status' ||
    pathname === '/api/public/auth-config' ||
    pathname === '/api/public/site-config' ||
    pathname === '/api/public/adsense' ||
    pathname === '/api/auth/login' ||
    pathname === '/api/auth/logout' ||
    pathname === '/api/auth/me' ||
    pathname === '/api/events/stream'
  ) {
    return true;
  }
  return false;
}

async function getSessionRole(request: NextRequest): Promise<string | null> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return payload.role ? String(payload.role) : null;
  } catch {
    return null;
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

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Canonicalize www.theimperialexpress.com -> theimperialexpress.com so session cookies are never split!
  const host = request.headers.get('host') || '';
  if (host.toLowerCase() === 'www.theimperialexpress.com' && request.method === 'GET' && !pathname.startsWith('/api/')) {
    const apexUrl = new URL(request.url);
    apexUrl.host = 'theimperialexpress.com';
    return NextResponse.redirect(apexUrl, 308);
  }

  const isApi = pathname.startsWith('/api/');
  const isAdminRoute = pathname.startsWith('/admin');
  const isStudentRoute = pathname.startsWith('/student');
  const isSchoolRoute = pathname.startsWith('/school');
  const isExamRunner = pathname.startsWith('/exam/');

  const role = await getSessionRole(request);
  const isSuperAdmin = role === 'SUPER_ADMIN';

  // 1. Check Global Maintenance Mode / Emergency Lockdown (fast 5s cached check)
  if (!isMaintenanceExempt(pathname) && !isSuperAdmin) {
    const locked = await isMaintenanceLocked(request);
    if (locked) {
      if (isApi) {
        return NextResponse.json(
          { error: 'Website is currently under maintenance. Only authorized Super Admin access is permitted.' },
          { status: 503 }
        );
      }
      return NextResponse.redirect(new URL('/maintenance', request.url));
    }
  }

  // 2. Normal RBAC route protection for portals
  if (!isAdminRoute && !isStudentRoute && !isSchoolRoute && !isExamRunner) {
    return NextResponse.next();
  }

  if (!role) {
    const loginPath = isSchoolRoute ? '/login/school' : isStudentRoute || isExamRunner ? '/login/student' : '/login';
    const url = new URL(loginPath, request.url);
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  if (isAdminRoute && !['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER', 'TEACHER'].includes(role)) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  if (isSchoolRoute && !['SCHOOL_COORDINATOR', 'SUPER_ADMIN', 'ADMIN'].includes(role)) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  if ((isStudentRoute || isExamRunner) && !['STUDENT', 'PARENT', 'SUPER_ADMIN', 'ADMIN'].includes(role)) {
    return NextResponse.redirect(new URL('/', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.png|images/|robots.txt|sitemap.xml|ads.txt).*)'],
};
