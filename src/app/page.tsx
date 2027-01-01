import React from 'react';
import Link from 'next/link';
import {
  ArrowRight, Award, BookOpen, Building2, Calendar, CheckCircle2,
  Compass, Download, FileText, GraduationCap, Medal, ShieldCheck,
  Sparkles, Trophy, Users, PhoneCall,
} from 'lucide-react';
import prisma from '@/lib/prisma';
import { PublicLayout } from '@/components/PublicLayout';
import { BrandLogo } from '@/components/BrandCrest';
import { FaqAccordion } from '@/components/FaqAccordion';
import { formatCurrency, formatDate, safeJsonParse } from '@/lib/utils';
import { getSiteConfig } from '@/lib/site-config';
import { AdSenseSlot } from '@/components/AdSenseSlot';
import { PartnersMarquee } from '@/components/PartnersMarquee';
import { HeroAnimatedStats, type HeroStatItem } from '@/components/HeroAnimatedStats';
import { OFFICIAL_FAQS, HOMEPAGE_FEATURED_FAQ_IDS, getFaqPlainText } from '@/lib/official-faqs';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let exams: any[] = [];
  let announcements: any[] = [];
  let awards: any[] = [];
  let schools: any[] = [];
  let faqs: any[] = [];
  let resources: any[] = [];
  let latestResults: any[] = [];
  let industryPartners: any[] = [];
  let studentCount = 0;
  let schoolCount = 0;
  let certCount = 0;
  const siteConfig = await getSiteConfig();

  try {
    [
      exams,
      announcements,
      awards,
      schools,
      faqs,
      resources,
      latestResults,
      industryPartners,
      studentCount,
      schoolCount,
      certCount,
    ] = await Promise.all([
      prisma.examination.findMany({ where: { status: 'PUBLISHED' }, orderBy: [{ featured: 'desc' }, { examDate: 'asc' }] }),
      prisma.announcement.findMany({ where: { published: true }, orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }], take: 4 }),
      prisma.award.findMany({ where: { approved: true }, orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }], take: 6 }),
      prisma.school.findMany({ where: { status: 'APPROVED' }, orderBy: { totalStudentStrength: 'desc' }, take: 6 }),
      prisma.faq.findMany({ where: { published: true }, orderBy: { sortOrder: 'asc' }, take: 6 }),
      prisma.resource.findMany({ where: { published: true }, orderBy: { downloads: 'desc' }, take: 6 }),
      prisma.result.findMany({
        where: { published: true },
        include: { student: { select: { fullName: true, schoolName: true } }, examination: { select: { shortTitle: true } } },
        orderBy: [{ percentage: 'desc' }],
        take: 5,
      }),
      prisma.industryPartner.findMany({
        where: { status: 'PUBLISHED', enabled: true, showOnHomepage: true },
        select: { id: true, name: true, category: true, logoVersion: true, websiteUrl: true, description: true },
        orderBy: [{ displayOrder: 'asc' }, { publishedAt: 'desc' }, { createdAt: 'asc' }],
      }),
      prisma.studentProfile.count(),
      prisma.school.count({ where: { status: 'APPROVED' } }),
      prisma.certificate.count({ where: { revoked: false } }),
    ]);
  } catch (err) {
    console.error('HomePage database query fallback (ensure DATABASE_URL and prisma db push are configured):', err instanceof Error ? err.message : err);
  }

  return (
    <PublicLayout>
      {/* 1. PREMIUM HERO BANNER */}
      <section className="relative overflow-hidden bg-imperial-950 text-ivory-50">
        <div className="absolute inset-0 hero-grid-pattern opacity-80" />
        <div className="absolute -top-32 right-0 h-[520px] w-[520px] rounded-full bg-gold-500/15 blur-3xl" />
        <div className="absolute bottom-0 -left-24 h-80 w-80 rounded-full bg-imperial-500/25 blur-3xl" />

        <div className="container-page relative py-16 sm:py-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6 animate-slide-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold-400/40 bg-gold-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-gold-300">
              <Sparkles className="h-3.5 w-3.5" />
              {siteConfig.hero_badge}
            </div>

            <h1 className="font-serif text-4xl sm:text-6xl font-bold leading-[1.08] tracking-tight text-ivory-50">
              {siteConfig.hero_title_line1}{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-gold-200 via-gold-400 to-gold-200">
                {siteConfig.hero_title_highlight}
              </span>
            </h1>

            <p className="text-base sm:text-lg text-imperial-200 max-w-2xl leading-relaxed">
              {siteConfig.hero_subtitle}
            </p>

            {/* 2 & 3. REGISTER NOW + REGISTER YOUR SCHOOL */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <Link href="/register/student" className="btn-gold px-7 py-3.5 text-sm sm:text-base">
                {siteConfig.hero_cta_primary} <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/register/school" className="btn-outline-light px-7 py-3.5 text-sm sm:text-base">
                <Building2 className="h-4 w-4 text-gold-300" /> {siteConfig.hero_cta_secondary}
              </Link>
              <Link href="/results" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold-300 hover:text-gold-200 px-3 py-2">
                Check Results <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Hero Metrics Strip — animates smoothly from 0 on every visit */}
            <HeroAnimatedStats
              stats={(() => {
                const parseStat = (raw: string | undefined, fallbackTarget: number, fallbackSuffix: string) => {
                  const s = String(raw || '').trim();
                  if (!s) return { target: fallbackTarget, suffix: fallbackSuffix };
                  const hasPlus = s.includes('+');
                  const lower = s.toLowerCase();
                  if (lower.includes('lakh')) {
                    const num = parseFloat(lower.replace(/[^0-9.]/g, '')) || 1;
                    return { target: Math.round(num * 100000), suffix: hasPlus ? '+' : '' };
                  }
                  const digits = Number(s.replace(/[^0-9]/g, ''));
                  if (!Number.isFinite(digits) || digits <= 0) return { target: fallbackTarget, suffix: fallbackSuffix };
                  return { target: digits, suffix: hasPlus ? '+' : '' };
                };
                const s1 = parseStat(siteConfig.hero_stat_1_value, exams.length, '');
                const s2 = parseStat(siteConfig.hero_stat_2_value, 500, '+');
                const s3 = parseStat(siteConfig.hero_stat_3_value, 100000, '+');
                const s4 = parseStat(siteConfig.hero_stat_4_value, 100000, '+');
                return [
                  { label: siteConfig.hero_stat_1_label || 'Active Olympiads', ...s1 },
                  { label: siteConfig.hero_stat_2_label || 'Partner Schools', ...s2 },
                  { label: siteConfig.hero_stat_3_label || 'Enrolled Scholars', ...s3 },
                  { label: siteConfig.hero_stat_4_label || 'Verified Certificates', ...s4 },
                ] as HeroStatItem[];
              })()}
            />
          </div>

          {/* Right Prestige Emblem Panel */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-md rounded-3xl border border-gold-400/30 bg-gradient-to-b from-imperial-900/90 to-imperial-950/95 p-8 shadow-imperial-lg backdrop-blur animate-float-slow">
              <div className="flex flex-col items-center text-center">
                <div className="rounded-2xl bg-white px-6 py-4 mb-5 shadow-md">
                  <BrandLogo className="h-16 w-auto mx-auto" />
                </div>
                <div className="font-serif text-2xl font-bold tracking-[0.08em] text-ivory-50">
                  {siteConfig.hero_card_title}
                </div>
                <div className="text-xs uppercase tracking-[0.22em] text-gold-400 mt-1 mb-6">
                  {siteConfig.hero_card_subtitle}
                </div>
                <div className="w-full space-y-2.5 text-left">
                  {[
                    { icon: ShieldCheck, label: 'QR-Verified Admit Cards & Certificates' },
                    { icon: Compass, label: 'School, Class, District, State & National Ranks' },
                    { icon: GraduationCap, label: 'Both Individual & School Bulk Registration' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center gap-3 rounded-xl border border-imperial-700/80 bg-imperial-900/70 px-4 py-3 text-xs sm:text-sm text-ivory-100">
                      <item.icon className="h-4 w-4 text-gold-400 shrink-0" />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
                <Link href="/verify" className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-gold-300 hover:underline">
                  <ShieldCheck className="h-3.5 w-3.5" /> Authenticate a Certificate or Admit Card
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. CURRENT EXAMINATION ANNOUNCEMENTS */}
      {announcements.length > 0 && (
        <section className="border-b border-ivory-300 bg-white">
          <div className="container-page py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-gold-500 animate-pulse" />
                <h2 className="font-serif text-2xl font-bold text-imperial-950">{siteConfig.sec_announcements_title}</h2>
              </div>
              <Link href="/news" className="text-sm font-semibold text-imperial-700 hover:text-gold-700 inline-flex items-center gap-1">
                All Circulars <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="marquee-container relative overflow-hidden">
              <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-white to-transparent" />
              <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-white to-transparent" />
              <div className="marquee-track py-1">
                {[...announcements, ...announcements].map((a, idx) => (
                  <Link
                    key={`${a.id}-${idx}`}
                    href={`/news/${a.slug}`}
                    className="group w-[300px] sm:w-[330px] shrink-0 rounded-xl border border-ivory-300 bg-ivory-100/70 p-4 mr-4 hover:border-gold-400 hover:bg-white hover:shadow-sm transition"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className={a.important ? 'badge-gold' : 'badge-navy'}>{a.category}</span>
                      <span className="text-[11px] text-imperial-500">{formatDate(a.publishedAt)}</span>
                    </div>
                    <h3 className="font-semibold text-sm text-imperial-950 group-hover:text-gold-700 line-clamp-2 leading-snug">
                      {a.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-imperial-600 line-clamp-2">{a.summary}</p>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5 & 6. OUR ASSESSMENTS & UPCOMING EXAMINATIONS */}
      <section className="py-16 sm:py-20">
        <div className="container-page">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-2">{siteConfig.sec_assessments_badge}</div>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-imperial-950">{siteConfig.sec_assessments_title}</h2>
              <p className="mt-2 text-imperial-600 max-w-2xl text-sm sm:text-base">
                {siteConfig.sec_assessments_subtitle}
              </p>
            </div>
            <Link href="/assessments" className="btn-outline shrink-0">
              Explore All Assessments <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {exams.map((exam) => {
              const classes = safeJsonParse<string[]>(exam.eligibleClasses, []);
              return (
                <div key={exam.id} className="card-hover flex flex-col justify-between overflow-hidden relative">
                  <div className="absolute top-0 inset-x-0 h-1.5" style={{ backgroundColor: exam.colorAccent || '#C59B38' }} />
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-4 pt-1">
                      <span className="inline-flex items-center rounded-lg bg-imperial-950 px-3 py-1.5 text-xs font-bold tracking-widest text-gold-300">
                        {exam.shortTitle}
                      </span>
                      <span className="badge-emerald">{exam.examMode}</span>
                    </div>
                    <h3 className="font-serif text-2xl font-bold text-imperial-950 leading-snug">{exam.title}</h3>
                    <p className="mt-2 text-sm text-imperial-600 line-clamp-3 leading-relaxed">{exam.description}</p>

                    <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-ivory-100 p-3.5 text-xs">
                      <div>
                        <div className="text-imperial-500">Exam Date</div>
                        <div className="font-bold text-imperial-950 mt-0.5">{formatDate(exam.examDate)}</div>
                      </div>
                      <div>
                        <div className="text-imperial-500">Registration Fee</div>
                        <div className="font-bold text-imperial-950 mt-0.5">{formatCurrency(exam.fee)}</div>
                      </div>
                      <div>
                        <div className="text-imperial-500">Eligible Classes</div>
                        <div className="font-semibold text-imperial-800 mt-0.5">
                          Classes {classes[0]}–{classes[classes.length - 1]}
                        </div>
                      </div>
                      <div>
                        <div className="text-imperial-500">Duration</div>
                        <div className="font-semibold text-imperial-800 mt-0.5">{exam.durationMinutes} min • {exam.totalMarks} marks</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-ivory-200 flex items-center justify-between gap-2">
                    <Link href={`/register/student?exam=${exam.id}`} className="btn-primary py-2 px-4 text-xs flex-1">
                      Register
                    </Link>
                    <Link href={`/assessments/${exam.slug}`} className="btn-outline py-2 px-4 text-xs">
                      Details
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <AdSenseSlot placement="BETWEEN_SECTIONS" />

      {/* 7. HOW TO PARTICIPATE */}
      <section className="py-16 bg-imperial-950 text-ivory-50 relative overflow-hidden">
        <div className="absolute inset-0 hero-grid-pattern opacity-40" />
        <div className="container-page relative">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-400 mb-2">{siteConfig.sec_participate_badge}</div>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold">{siteConfig.sec_participate_title}</h2>
            <p className="mt-2 text-imperial-200 text-sm sm:text-base">
              Two verified participation pathways designed for independent learners and partner academic institutions.
            </p>
          </div>
          <div className="grid md:grid-cols-2 gap-8">
            <div className="rounded-2xl border border-gold-400/30 bg-imperial-900/70 p-8">
              <div className="flex items-center gap-3 mb-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gold-500 text-imperial-950">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-serif text-2xl font-bold">Individual Student Pathway</h3>
                  <div className="text-xs text-gold-300">Direct online enrolment &amp; dashboard</div>
                </div>
              </div>
              <ol className="space-y-3 text-sm text-imperial-100">
                {[
                  'Complete the 5-step registration with parental consent.',
                  'Select your Olympiad, subject, and academic session.',
                  'Complete verified online fee payment & apply coupons.',
                  'Receive Registration ID, QR Receipt & Admit Card.',
                  'Attempt exam, download scorecards & verified certificates.',
                ].map((step, i) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gold-500/20 text-xs font-bold text-gold-300 border border-gold-400/40">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <Link href="/register/student" className="btn-gold mt-7 w-full sm:w-auto">
                Start Student Registration <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="rounded-2xl border border-imperial-600 bg-imperial-900/70 p-8">
              <div className="flex items-center gap-3 mb-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-ivory-50 text-imperial-950">
                  <Building2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-serif text-2xl font-bold">Partner School Pathway</h3>
                  <div className="text-xs text-imperial-300">Bulk Excel uploads &amp; school analytics</div>
                </div>
              </div>
              <ol className="space-y-3 text-sm text-imperial-100">
                {[
                  'Submit school details via the School Registration Portal.',
                  'Administrator verifies & approves your institutional code.',
                  'Download our Excel template and upload student rosters in bulk.',
                  'Manage consolidated payments, admit cards & schedules.',
                  'Track school rankings, scholar trophies & appreciation awards.',
                ].map((step, i) => (
                  <li key={step} className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-ivory-50 border border-white/25">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <Link href="/register/school" className="btn-outline-light mt-7 w-full sm:w-auto">
                Register Your School <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 8. EXAMINATION SCHEDULE */}
      <section className="py-16 bg-white border-b border-ivory-300">
        <div className="container-page">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">Academic Calendar 2026–27</div>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">{siteConfig.sec_schedule_title}</h2>
            </div>
            <Link href="/schedule" className="text-sm font-semibold text-imperial-700 hover:text-gold-700 inline-flex items-center gap-1">
              Full Schedule <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-ivory-300 shadow-sm">
            <table className="w-full text-sm text-left">
              <thead className="bg-imperial-950 text-ivory-100 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Examination</th>
                  <th className="px-5 py-3.5">Exam Date</th>
                  <th className="px-5 py-3.5">Time Slot</th>
                  <th className="px-5 py-3.5">Reg. Deadline</th>
                  <th className="px-5 py-3.5">Fee</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-200 bg-white">
                {exams.map((e) => (
                  <tr key={e.id} className="hover:bg-gold-50/40 transition">
                    <td className="px-5 py-3.5 font-bold text-imperial-950">{e.shortTitle}</td>
                    <td className="px-5 py-3.5 font-medium text-imperial-900">{e.title}</td>
                    <td className="px-5 py-3.5 font-semibold text-imperial-900 inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-gold-600" /> {formatDate(e.examDate)}
                    </td>
                    <td className="px-5 py-3.5 text-imperial-600">{e.examTimeSlot}</td>
                    <td className="px-5 py-3.5 text-imperial-600">{formatDate(e.registrationCloseAt)}</td>
                    <td className="px-5 py-3.5 font-semibold text-imperial-950">{formatCurrency(e.fee)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <Link href={`/register/student?exam=${e.id}`} className="text-xs font-bold text-gold-700 hover:underline">
                        Apply →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 9. SYLLABUS & SAMPLE PAPERS */}
      <section className="py-16">
        <div className="container-page">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">Academic Library</div>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">{siteConfig.sec_resources_title}</h2>
            </div>
            <div className="flex gap-2">
              <Link href="/syllabus" className="btn-outline py-2 px-4 text-xs">Syllabus</Link>
              <Link href="/sample-papers" className="btn-outline py-2 px-4 text-xs">Sample Papers</Link>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {resources.map((r) => (
              <div key={r.id} className="card-hover flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="badge-navy">{r.category.replace('_', ' ')}</span>
                    <span className="text-xs text-imperial-500">{r.fileSize || 'PDF'}</span>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-gold-100 p-2 text-gold-700 shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm text-imperial-950 leading-snug">{r.title}</h3>
                      <p className="text-xs text-imperial-600 mt-1 line-clamp-2">{r.description}</p>
                    </div>
                  </div>
                </div>
                <a
                  href={r.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 pt-3 border-t border-ivory-200 inline-flex items-center justify-between text-xs font-bold text-imperial-800 hover:text-gold-700"
                >
                  <span>Download PDF</span>
                  <Download className="h-4 w-4" />
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 10 & 11. AWARDS, RECOGNITION & LATEST RESULTS */}
      <section className="py-16 bg-ivory-200/70 border-y border-ivory-300">
        <div className="container-page grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 space-y-5">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">Prestigious Honours</div>
              <h2 className="font-serif text-3xl font-bold text-imperial-950">{siteConfig.sec_awards_title}</h2>
              <p className="text-sm text-imperial-600 mt-2">
                Celebrating academic dedication at every tier — from institutional excellence to national gold scholars.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { icon: Trophy, title: 'National Top 5 Scholars', desc: 'Gold trophies, scholarships & national felicitation.' },
                { icon: Medal, title: 'State & District Medalists', desc: 'Gold, Silver & Bronze medals with merit citations.' },
                { icon: Award, title: 'Class & School Toppers', desc: 'Certificates of Excellence & Distinction honours.' },
                { icon: Building2, title: 'School Excellence Awards', desc: 'Institutional shields & Teacher Appreciation certificates.' },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-ivory-300 bg-white p-4">
                  <item.icon className="h-6 w-6 text-gold-600 mb-2" />
                  <div className="font-bold text-sm text-imperial-950">{item.title}</div>
                  <div className="text-xs text-imperial-600 mt-1">{item.desc}</div>
                </div>
              ))}
            </div>
            <Link href="/awards" className="btn-primary">
              Explore Awards &amp; Scholarships <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-ivory-300 bg-white p-6 shadow-imperial">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <span className="badge-gold mb-1">Published Results</span>
                  <h3 className="font-serif text-2xl font-bold text-imperial-950">Latest Merit Leaders</h3>
                </div>
                <Link href="/results" className="text-xs font-bold text-gold-700 hover:underline">
                  Lookup Scorecard →
                </Link>
              </div>
              <div className="divide-y divide-ivory-200">
                {latestResults.map((res, idx) => (
                  <div key={res.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-imperial-950 text-xs font-bold text-gold-300">
                        {idx + 1}
                      </span>
                      <div className="truncate">
                        <div className="font-semibold text-sm text-imperial-950 truncate">{res.student.fullName}</div>
                        <div className="text-xs text-imperial-500 truncate">
                          Class {res.classLevel} • {res.student.schoolName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-sm text-imperial-950">{res.percentage}%</div>
                      <div className="text-[11px] font-semibold text-gold-700">{res.examination.shortTitle}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <Link href="/results" className="btn-primary py-2.5 text-xs">Check Your Result</Link>
                <Link href="/rankings" className="btn-outline py-2.5 text-xs">Full Rankings</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 12. HALL OF FAME */}
      <section className="py-16">
        <div className="container-page">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">Honour Roll</div>
              <h2 className="font-serif text-3xl sm:text-4xl font-bold text-imperial-950">{siteConfig.sec_hall_title}</h2>
            </div>
            <Link href="/hall-of-fame" className="btn-outline">View All Laureates <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {awards.map((aw) => (
              <div key={aw.id} className="rounded-2xl border border-gold-200 bg-gradient-to-br from-white via-white to-gold-50/50 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="badge-gold">{aw.medal || 'HONOUR'}</span>
                  <span className="text-xs font-semibold text-imperial-500">{aw.academicSession}</span>
                </div>
                <div className="flex items-center gap-3.5 mb-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-imperial-950 text-gold-300 font-serif text-lg font-bold">
                    {aw.studentName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-serif text-xl font-bold text-imperial-950 truncate">{aw.studentName}</h3>
                    <div className="text-xs font-semibold text-gold-700">{aw.rank}</div>
                  </div>
                </div>
                <div className="text-xs text-imperial-700 font-medium">{aw.schoolName}</div>
                <div className="text-xs text-imperial-500 mt-1">
                  {aw.classLevel !== 'All' ? `Class ${aw.classLevel} • ` : ''}{aw.examinationName}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 13. PARTNER SCHOOLS */}
      <section className="py-14 bg-white border-y border-ivory-300">
        <div className="container-page">
          <div className="text-center max-w-xl mx-auto mb-8">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">Academic Network</div>
            <h2 className="font-serif text-3xl font-bold text-imperial-950">{siteConfig.sec_schools_title}</h2>
          </div>
          <div className="marquee-container relative overflow-hidden">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-white to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-white to-transparent" />
            <div className="marquee-track-slow py-1">
              {(() => {
                const schoolSet = schools.length < 4 ? [...schools, ...schools] : schools;
                return [...schoolSet, ...schoolSet];
              })().map((s, idx) => (
                <div
                  key={`${s.id}-${idx}`}
                  className="w-[310px] sm:w-[340px] shrink-0 mr-4 rounded-xl border border-ivory-300 bg-ivory-100/70 p-4 flex items-center gap-3.5 hover:border-gold-400 hover:bg-white transition"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-imperial-900 text-gold-300">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-imperial-950 truncate">{s.schoolName}</div>
                    <div className="text-xs text-imperial-500 truncate">{s.city}, {s.state} • {s.schoolBoard}</div>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 ml-auto" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 13B. OUR INDUSTRY PARTNERS & COLLABORATORS (DYNAMIC — SUPER ADMIN CONTROLLED) */}
      <PartnersMarquee
        partners={industryPartners.map((p) => ({
          id: p.id,
          name: p.name,
          category: p.category,
          logoUrl: `/api/partners/${p.id}/logo?v=${p.logoVersion}`,
          websiteUrl: p.websiteUrl,
          description: p.description,
        }))}
      />

      {/* 14. FAQ */}
      <section className="py-16">
        <div className="container-page max-w-4xl">
          <div className="text-center mb-10">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-gold-700 mb-1.5">Helpdesk Knowledge</div>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold text-imperial-950">{siteConfig.sec_faq_title}</h2>
          </div>
          <FaqAccordion
            items={
              faqs.length > 0
                ? faqs
                : OFFICIAL_FAQS.filter((f) => HOMEPAGE_FEATURED_FAQ_IDS.includes(f.id)).map((f) => ({
                    id: f.id,
                    category: f.category,
                    question: f.question,
                    answer: getFaqPlainText(f),
                  }))
            }
          />
          <div className="mt-6 text-center">
            <Link href="/faq" className="text-sm font-semibold text-imperial-700 hover:text-gold-700">
              Browse All FAQs →
            </Link>
          </div>
        </div>
      </section>

      {/* 15. CONTACT CTA */}
      <section className="py-16 bg-gradient-to-r from-imperial-950 via-imperial-900 to-imperial-950 text-ivory-50">
        <div className="container-page flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="max-w-2xl">
            <span className="badge bg-gold-500/20 text-gold-300 border border-gold-400/40 mb-3">Institutional Support Desk</span>
            <h2 className="font-serif text-3xl sm:text-4xl font-bold">
              {siteConfig.sec_contact_title}
            </h2>
            <p className="mt-3 text-imperial-200 text-sm sm:text-base">
              {siteConfig.sec_contact_subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link href="/contact" className="btn-gold px-6 py-3">
              <PhoneCall className="h-4 w-4" /> Contact Support
            </Link>
            <Link href="/register" className="btn-outline-light px-6 py-3">
              <Users className="h-4 w-4" /> Registration Portal
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
