import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export function PageHero({
  badge,
  title,
  subtitle,
  children,
}: {
  badge?: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative overflow-hidden bg-imperial-950 text-ivory-50 border-b-2 border-gold-500/70">
      <div className="absolute inset-0 hero-grid-pattern opacity-70" />
      <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gold-500/15 blur-3xl" />
      <div className="absolute -left-24 bottom-0 h-56 w-56 rounded-full bg-imperial-500/25 blur-3xl" />
      <div className="container-page relative py-14 sm:py-16">
        <div className="flex items-center gap-1.5 text-xs text-imperial-300 mb-4">
          <Link href="/" className="hover:text-gold-300 transition">Home</Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-gold-300 font-medium">{title}</span>
        </div>
        {badge && (
          <div className="inline-flex items-center rounded-full border border-gold-400/40 bg-gold-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-[0.16em] text-gold-300 mb-4">
            {badge}
          </div>
        )}
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-ivory-50 max-w-3xl leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-4 text-base sm:text-lg text-imperial-200 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
        {children && <div className="mt-7 flex flex-wrap gap-3">{children}</div>}
      </div>
    </section>
  );
}
