import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL || 'http://localhost:3000';
  const routes = [
    '', '/about', '/vision-mission', '/assessments', '/exam-info', '/schedule',
    '/register', '/register/student', '/register/school', '/syllabus',
    '/sample-papers', '/practice-papers', '/guidelines', '/exam-pattern',
    '/fees', '/awards', '/hall-of-fame', '/results', '/rankings',
    '/certificates', '/verify', '/news', '/gallery', '/faq', '/contact',
    '/terms', '/privacy', '/refund-policy', '/exam-rules', '/student-guidelines',
    '/school-guidelines', '/data-protection',
  ];
  return routes.map((r) => ({
    url: `${base}${r}`,
    lastModified: new Date(),
    changeFrequency: r === '' || r === '/news' || r === '/schedule' ? 'weekly' : 'monthly',
    priority: r === '' ? 1 : r.startsWith('/register') ? 0.9 : 0.7,
  }));
}
