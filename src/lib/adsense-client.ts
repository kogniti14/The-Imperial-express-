// Client-safe path helpers (no Prisma imports)
export const PROHIBITED_AD_PATH_PREFIXES = [
  '/admin',
  '/school',
  '/student',
  '/exam',
  '/login',
  '/register',
  '/forgot-password',
  '/change-password',
  '/verify',
];

export function isPathProhibited(pathname: string): boolean {
  return PROHIBITED_AD_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function getPageKeyFromPath(pathname: string): string | null {
  if (pathname === '/') return 'home';
  if (pathname.startsWith('/news/')) return 'article';
  if (pathname === '/news') return 'news';
  if (pathname.startsWith('/assessments')) return 'assessments';
  if (pathname.startsWith('/schedule')) return 'schedule';
  if (pathname.startsWith('/syllabus')) return 'syllabus';
  if (pathname.startsWith('/sample-papers')) return 'sample-papers';
  if (pathname.startsWith('/practice-papers')) return 'practice-papers';
  if (pathname.startsWith('/awards')) return 'awards';
  if (pathname.startsWith('/hall-of-fame')) return 'hall-of-fame';
  if (pathname.startsWith('/about') || pathname.startsWith('/vision-mission')) return 'about';
  if (pathname.startsWith('/faq')) return 'faq';
  if (pathname.startsWith('/gallery')) return 'gallery';
  if (pathname.startsWith('/results')) return 'results';
  if (pathname.startsWith('/rankings')) return 'rankings';
  return null;
}
