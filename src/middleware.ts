import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const SESSION_COOKIE_NAME = 'ie_session';

function getSecret() {
  return new TextEncoder().encode(
    process.env.JWT_SECRET || 'imperial-express-dev-fallback-secret-change-in-production'
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isAdminRoute = pathname.startsWith('/admin');
  const isStudentRoute = pathname.startsWith('/student');
  const isSchoolRoute = pathname.startsWith('/school');
  const isExamRunner = pathname.startsWith('/exam/');

  if (!isAdminRoute && !isStudentRoute && !isSchoolRoute && !isExamRunner) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    const loginPath = isSchoolRoute ? '/login/school' : isStudentRoute || isExamRunner ? '/login/student' : '/login';
    const url = new URL(loginPath, request.url);
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  try {
    const { payload } = await jwtVerify(token, getSecret());
    const role = String(payload.role || '');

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
  } catch {
    const loginPath = isSchoolRoute ? '/login/school' : isStudentRoute || isExamRunner ? '/login/student' : '/login';
    return NextResponse.redirect(new URL(loginPath, request.url));
  }
}

export const config = {
  matcher: ['/admin/:path*', '/student/:path*', '/school/:path*', '/exam/:path*'],
};
