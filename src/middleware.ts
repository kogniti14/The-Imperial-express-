import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const SESSION_COOKIE_NAME = 'ie_session';

function getSecret() {
  return new TextEncoder().encode(
    process.env.JWT_SECRET || 'imperial-express-dev-fallback-secret-change-in-production'
  );
}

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
    pathname === '/api/health' ||
    pathname === '/api/webhooks/deploy' ||
    pathname === '/api/payments/webhook' ||
    pathname === '/api/public/maintenance-status' ||
    pathname === '/api/public/auth-config' ||
    pathname === '/api/public/site-config' ||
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
  const port = process.env.PORT || '3000';
  const candidates = [
    `http://127.0.0.1:${port}/api/public/maintenance-status`,
    new URL('/api/public/maintenance-status', request.url).toString(),
  ];

  for (const statusUrl of candidates) {
    try {
      const res = await fetch(statusUrl, {
        cache: 'no-store',
        headers: { 'x-maintenance-check': '1' },
      });
      if (!res.ok) continue;
      const data = await res.json();
      return Boolean(data?.isLocked);
    } catch {
      continue;
    }
  }
  return false;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isApi = pathname.startsWith('/api/');
  const isAdminRoute = pathname.startsWith('/admin');
  const isStudentRoute = pathname.startsWith('/student');
  const isSchoolRoute = pathname.startsWith('/school');
  const isExamRunner = pathname.startsWith('/exam/');

  const role = await getSessionRole(request);
  const isSuperAdmin = role === 'SUPER_ADMIN';

  // 1. Check Global Maintenance Mode / Emergency Lockdown (skipping exempt routes & static files)
  if (!isMaintenanceExempt(pathname)) {
    const locked = await isMaintenanceLocked(request);
    if (locked && !isSuperAdmin) {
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
  matcher: ['/((?!_next/static|_next/image|favicon.ico|images/).*)'],
};
