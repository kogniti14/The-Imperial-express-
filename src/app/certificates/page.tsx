import React from 'react';
import Link from 'next/link';
import { PublicLayout } from '@/components/PublicLayout';
import { PageHero } from '@/components/PageHero';
import { Award, ShieldCheck, QrCode, FileBadge } from 'lucide-react';

export default function CertificatesPage() {
  const categories = [
    { name: 'Certificate of Excellence', desc: 'Conferred upon scholars scoring 90%+ or securing top national distinctions.' },
    { name: 'Certificate of Merit', desc: 'Awarded to high-achieving candidates scoring 75% to 89%.' },
    { name: 'Certificate of Achievement', desc: 'Honouring strong conceptual performance between 60% and 74%.' },
    { name: 'Certificate of Participation', desc: 'Issued to every candidate who completes an official Olympiad examination.' },
    { name: 'School Recognition Certificate', desc: 'Presented to partner schools demonstrating academic leadership.' },
    { name: 'Teacher Appreciation Certificate', desc: 'Celebrating educators and coordinators mentoring Olympiad cohorts.' },
  ];
  return (
    <PublicLayout>
      <PageHero badge="QR-Verified Credentials" title="Certificates" subtitle="Every certificate issued by THE IMPERIAL EXPRESS is uniquely numbered, digitally signed, and verifiable online.">
        <Link href="/verify" className="btn-gold"><QrCode className="h-4 w-4" /> Verify a Certificate</Link>
        <Link href="/login/student" className="btn-outline-light">Download from Dashboard</Link>
      </PageHero>
      <section className="py-14">
        <div className="container-page grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((c) => (
            <div key={c.name} className="card-hover">
              <FileBadge className="h-7 w-7 text-gold-600 mb-3" />
              <h2 className="font-serif text-xl font-bold text-imperial-950">{c.name}</h2>
              <p className="text-sm text-imperial-600 mt-1.5">{c.desc}</p>
            </div>
          ))}
        </div>
        <div className="container-page mt-10">
          <div className="card bg-imperial-950 text-ivory-50 flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <ShieldCheck className="h-10 w-10 text-gold-400 shrink-0" />
              <div>
                <h3 className="font-serif text-2xl font-bold">Instant Public Verification</h3>
                <p className="text-sm text-imperial-200 mt-1">Institutions and parents can validate any Certificate ID, Verification Code, Admit Card QR token, or Registration Number in real time.</p>
              </div>
            </div>
            <Link href="/verify" className="btn-gold shrink-0"><Award className="h-4 w-4" /> Open Verification Portal</Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
