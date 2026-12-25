'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Menu, X, ShieldCheck, GraduationCap, Building2, LayoutDashboard, LogOut } from 'lucide-react';
import { BrandLogo } from './BrandCrest';
import type { ActivePublicUser } from './PublicLayout';

const NAV_GROUPS = [
  {
    label: 'Assessments',
    items: [
      { label: 'Our Assessments', href: '/assessments', desc: 'IEMO, IESO, IEEO, IECO, IEGO & IESSO' },
      { label: 'Examination Information', href: '/exam-info', desc: 'Eligibility, modes & structure' },
      { label: 'Examination Schedule', href: '/schedule', desc: '2026–27 dates & deadlines' },
      { label: 'Examination Pattern', href: '/exam-pattern', desc: 'Sections, marking & duration' },
      { label: 'Registration Fees', href: '/fees', desc: 'Fee chart & waiver options' },
    ],
  },
  {
    label: 'Prepare',
    items: [
      { label: 'Syllabus', href: '/syllabus', desc: 'Class-wise & subject-wise PDFs' },
      { label: 'Sample Papers', href: '/sample-papers', desc: 'Official specimen question papers' },
      { label: 'Practice Papers', href: '/practice-papers', desc: 'Drills & timed online practice' },
      { label: 'Examination Guidelines', href: '/guidelines', desc: 'Candidate rules & checklists' },
    ],
  },
  {
    label: 'Honours',
    items: [
      { label: 'Results Portal', href: '/results', desc: 'Verified scorecard lookup' },
      { label: 'Rankings & Merit List', href: '/rankings', desc: 'National, State & School ranks' },
      { label: 'Awards & Recognition', href: '/awards', desc: 'Medals, scholarships & trophies' },
      { label: 'Hall of Fame', href: '/hall-of-fame', desc: 'Top scholars across India' },
      { label: 'Certificates & Verify', href: '/verify', desc: 'QR authentication portal' },
    ],
  },
  {
    label: 'Institute',
    items: [
      { label: 'About Us', href: '/about', desc: 'Our heritage & academic council' },
      { label: 'Vision & Mission', href: '/vision-mission', desc: 'Guiding educational charter' },
      { label: 'News & Announcements', href: '/news', desc: 'Official circulars & alerts' },
      { label: 'Gallery', href: '/gallery', desc: 'Ceremonies & exam highlights' },
      { label: 'FAQs', href: '/faq', desc: 'Answers to common queries' },
      { label: 'Contact Us', href: '/contact', desc: 'Reach our support desk' },
    ],
  },
];

function getPortalLink(role?: string): { href: string; label: string } {
  if (role === 'SCHOOL_COORDINATOR') return { href: '/school', label: 'School Portal' };
  if (role === 'STUDENT' || role === 'PARENT') return { href: '/student', label: 'Student Portal' };
  return { href: '/admin', label: 'Admin Panel' };
}

export function SiteHeader({
  siteConfig,
  currentUser,
}: {
  siteConfig?: Record<string, string>;
  currentUser?: ActivePublicUser | null;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const sessionBadge = siteConfig?.header_session_badge || 'Session 2026–27 Open';
  const bannerText = siteConfig?.header_banner_text || 'National Olympiad Registrations for Classes 4 to 9';
  const portal = getPortalLink(currentUser?.role);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  }

  return (
    <header className="sticky top-0 z-40 w-full border-b border-ivory-300/90 bg-white/95 backdrop-blur-md">
      {/* Top institutional utility strip */}
      <div className="bg-imperial-950 text-ivory-200">
        <div className="container-page flex items-center justify-between py-1.5 text-[11px] sm:text-xs">
          <div className="flex items-center gap-3 truncate">
            <span className="inline-flex items-center gap-1.5 font-semibold text-gold-300">
              <span className="h-1.5 w-1.5 rounded-full bg-gold-400 animate-pulse" />
              {sessionBadge}
            </span>
            <span className="hidden sm:inline text-imperial-300">•</span>
            <span className="hidden sm:inline truncate text-imperial-200">
              {bannerText}
            </span>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <Link href="/verify" className="inline-flex items-center gap-1 hover:text-gold-300 transition">
              <ShieldCheck className="h-3.5 w-3.5 text-gold-400" />
              Verify Certificate
            </Link>
            <Link href={currentUser ? portal.href : '/login'} className="hidden md:inline hover:text-gold-300 transition font-semibold">
              {currentUser ? `${portal.label} (${currentUser.role === 'SUPER_ADMIN' ? 'Super Admin' : currentUser.role})` : 'Admin Portal'}
            </Link>
          </div>
        </div>
      </div>

      {/* Main Nav */}
      <div className="container-page flex h-18 items-center justify-between py-3">
        <Link href="/" className="flex items-center group shrink-0">
          <BrandLogo className="h-11 sm:h-12 w-auto transition-transform duration-300 group-hover:scale-[1.02]" />
        </Link>

        {/* Desktop Links */}
        <nav className="hidden lg:flex items-center gap-1">
          {NAV_GROUPS.map((group) => (
            <div
              key={group.label}
              className="relative"
              onMouseEnter={() => setOpenMenu(group.label)}
              onMouseLeave={() => setOpenMenu(null)}
            >
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-imperial-800 hover:bg-ivory-200/70 hover:text-imperial-950 transition"
              >
                {group.label}
                <ChevronDown className="h-3.5 w-3.5 text-imperial-500" />
              </button>
              {openMenu === group.label && (
                <div className="absolute left-0 top-full w-72 pt-2 animate-fade-in">
                  <div className="rounded-xl border border-ivory-300 bg-white p-2 shadow-imperial-lg">
                    {group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="block rounded-lg px-3.5 py-2.5 hover:bg-gold-50/70 transition"
                        onClick={() => setOpenMenu(null)}
                      >
                        <div className="text-sm font-semibold text-imperial-900">{item.label}</div>
                        <div className="text-xs text-imperial-500">{item.desc}</div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </nav>

        {/* Desktop Actions */}
        <div className="hidden lg:flex items-center gap-2.5">
          {currentUser ? (
            <>
              <Link href={portal.href} className="btn-primary text-xs px-3.5 py-2 inline-flex items-center gap-1.5">
                <LayoutDashboard className="h-3.5 w-3.5 text-gold-400" />
                {portal.label}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ivory-300 px-3 py-2 text-xs font-semibold text-imperial-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 transition"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <div className="relative group">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-imperial-200 px-3.5 py-2 text-sm font-semibold text-imperial-900 hover:border-gold-500 transition"
              >
                Login <ChevronDown className="h-3.5 w-3.5" />
              </button>
              <div className="invisible group-hover:visible opacity-0 group-hover:opacity-100 transition-all duration-150 absolute right-0 top-full pt-2 w-56">
                <div className="rounded-xl border border-ivory-300 bg-white p-2 shadow-imperial-lg">
                  <Link href="/login/student" className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-imperial-900 hover:bg-gold-50">
                    <GraduationCap className="h-4 w-4 text-gold-600" /> Student Login
                  </Link>
                  <Link href="/login/school" className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-imperial-900 hover:bg-gold-50">
                    <Building2 className="h-4 w-4 text-imperial-700" /> School Login
                  </Link>
                  <Link href="/login" className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-imperial-900 hover:bg-gold-50">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" /> Admin Login
                  </Link>
                </div>
              </div>
            </div>
          )}
          <Link href="/register" className="btn-gold">
            Register Now
          </Link>
        </div>

        {/* Mobile menu toggle */}
        <button
          type="button"
          className="lg:hidden rounded-lg p-2 text-imperial-900 hover:bg-ivory-200"
          aria-label="Toggle Menu"
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-ivory-300 bg-white px-4 pb-6 pt-4 shadow-imperial-lg max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-2 mb-4">
            <Link href="/register/student" onClick={() => setMobileOpen(false)} className="btn-gold text-xs py-2.5">
              Student Register
            </Link>
            <Link href="/register/school" onClick={() => setMobileOpen(false)} className="btn-primary text-xs py-2.5">
              School Register
            </Link>
          </div>
          {currentUser ? (
            <div className="flex gap-2 mb-4 text-xs">
              <Link href={portal.href} onClick={() => setMobileOpen(false)} className="btn-primary flex-1 py-2 inline-flex items-center justify-center gap-1.5">
                <LayoutDashboard className="h-3.5 w-3.5 text-gold-400" /> {portal.label}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="btn-outline px-4 py-2 text-rose-700 border-rose-200 inline-flex items-center gap-1.5"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          ) : (
            <div className="flex gap-2 mb-4 text-xs">
              <Link href="/login/student" onClick={() => setMobileOpen(false)} className="btn-outline flex-1 py-2">Student Login</Link>
              <Link href="/login/school" onClick={() => setMobileOpen(false)} className="btn-outline flex-1 py-2">School Login</Link>
              <Link href="/login" onClick={() => setMobileOpen(false)} className="btn-outline flex-1 py-2">Admin</Link>
            </div>
          )}
          <div className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="text-xs font-bold uppercase tracking-wider text-gold-700 mb-1.5">{group.label}</div>
                <div className="grid grid-cols-1 gap-1">
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg px-3 py-2 text-sm font-medium text-imperial-800 hover:bg-ivory-200"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
