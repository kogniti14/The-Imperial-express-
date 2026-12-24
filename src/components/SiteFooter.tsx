import React from 'react';
import Link from 'next/link';
import { Mail, Phone, MapPin, ShieldCheck } from 'lucide-react';
import { BrandLogo } from './BrandCrest';

export function SiteFooter({ siteConfig }: { siteConfig?: Record<string, string> }) {
  const address = siteConfig?.office_address || 'Imperial Academic Bhawan, Plot 14, Institutional Area, Vasant Kunj, New Delhi – 110070';
  const phone = siteConfig?.contact_phone || '+91 11 4088 2200 (Mon–Sat, 9:00 AM – 6:00 PM IST)';
  const email = siteConfig?.contact_email || 'info@theimperialexpress.com';
  const tagline = siteConfig?.footer_tagline || 'Advancing national scholastic excellence through rigorous, transparent, and globally benchmarked Olympiad assessments for Classes 4 to 9.';
  const siteName = siteConfig?.site_name || 'THE IMPERIAL EXPRESS';
  return (
    <footer className="mt-auto bg-imperial-950 text-ivory-200 border-t-4 border-gold-500">
      <div className="container-page py-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10">
        {/* Brand column */}
        <div className="lg:col-span-2 space-y-4">
          <div className="inline-block rounded-xl bg-white px-4 py-2.5 shadow-sm">
            <BrandLogo className="h-12 w-auto" />
          </div>
          <p className="text-sm leading-relaxed text-imperial-200 max-w-sm">
            {tagline}
          </p>
          <div className="space-y-2 text-xs text-imperial-200 pt-1">
            <div className="flex items-start gap-2.5">
              <MapPin className="h-4 w-4 text-gold-400 shrink-0 mt-0.5" />
              <span>{address}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 text-gold-400 shrink-0" />
              <span>{phone}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 text-gold-400 shrink-0" />
              <span>{email}</span>
            </div>
          </div>
        </div>

        {/* Examinations */}
        <div>
          <h4 className="font-serif text-base font-bold text-gold-300 mb-4 tracking-wide">Examinations</h4>
          <ul className="space-y-2.5 text-sm text-imperial-200">
            <li><Link href="/assessments" className="hover:text-gold-300 transition">Our Assessments</Link></li>
            <li><Link href="/exam-info" className="hover:text-gold-300 transition">Examination Info</Link></li>
            <li><Link href="/schedule" className="hover:text-gold-300 transition">Exam Schedule</Link></li>
            <li><Link href="/exam-pattern" className="hover:text-gold-300 transition">Exam Pattern</Link></li>
            <li><Link href="/syllabus" className="hover:text-gold-300 transition">Syllabus PDFs</Link></li>
            <li><Link href="/sample-papers" className="hover:text-gold-300 transition">Sample Papers</Link></li>
            <li><Link href="/practice-papers" className="hover:text-gold-300 transition">Practice Papers</Link></li>
            <li><Link href="/fees" className="hover:text-gold-300 transition">Registration Fees</Link></li>
          </ul>
        </div>

        {/* Portals & Honours */}
        <div>
          <h4 className="font-serif text-base font-bold text-gold-300 mb-4 tracking-wide">Portals &amp; Honours</h4>
          <ul className="space-y-2.5 text-sm text-imperial-200">
            <li><Link href="/register/student" className="hover:text-gold-300 transition">Register as Student</Link></li>
            <li><Link href="/register/school" className="hover:text-gold-300 transition">Register Your School</Link></li>
            <li><Link href="/login/student" className="hover:text-gold-300 transition">Student Dashboard</Link></li>
            <li><Link href="/login/school" className="hover:text-gold-300 transition">School Portal</Link></li>
            <li><Link href="/results" className="hover:text-gold-300 transition">Results Lookup</Link></li>
            <li><Link href="/rankings" className="hover:text-gold-300 transition">National Rankings</Link></li>
            <li><Link href="/awards" className="hover:text-gold-300 transition">Awards &amp; Recognition</Link></li>
            <li><Link href="/hall-of-fame" className="hover:text-gold-300 transition">Hall of Fame</Link></li>
            <li><Link href="/verify" className="inline-flex items-center gap-1.5 text-gold-300 hover:underline"><ShieldCheck className="h-3.5 w-3.5" /> Verify Certificate</Link></li>
          </ul>
        </div>

        {/* Legal & Policies */}
        <div>
          <h4 className="font-serif text-base font-bold text-gold-300 mb-4 tracking-wide">Policies &amp; Info</h4>
          <ul className="space-y-2.5 text-sm text-imperial-200">
            <li><Link href="/about" className="hover:text-gold-300 transition">About Us</Link></li>
            <li><Link href="/vision-mission" className="hover:text-gold-300 transition">Vision &amp; Mission</Link></li>
            <li><Link href="/news" className="hover:text-gold-300 transition">News &amp; Announcements</Link></li>
            <li><Link href="/gallery" className="hover:text-gold-300 transition">Gallery</Link></li>
            <li><Link href="/faq" className="hover:text-gold-300 transition">FAQs</Link></li>
            <li><Link href="/contact" className="hover:text-gold-300 transition">Contact Us</Link></li>
            <li><Link href="/terms" className="hover:text-gold-300 transition">Terms &amp; Conditions</Link></li>
            <li><Link href="/privacy" className="hover:text-gold-300 transition">Privacy Policy</Link></li>
            <li><Link href="/refund-policy" className="hover:text-gold-300 transition">Refund Policy</Link></li>
            <li><Link href="/data-protection" className="hover:text-gold-300 transition">Data Protection</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-imperial-800/80 bg-imperial-950/80">
        <div className="container-page py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-imperial-300">
          <div>© {new Date().getFullYear()} {siteName}. All rights reserved.</div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/exam-rules" className="hover:text-gold-300">Exam Rules</Link>
            <Link href="/student-guidelines" className="hover:text-gold-300">Student Guidelines</Link>
            <Link href="/school-guidelines" className="hover:text-gold-300">School Guidelines</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
