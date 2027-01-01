'use client';

import React, { useEffect, useState } from 'react';

export interface HeroStatItem {
  label: string;
  target: number;
  suffix: string;
}

function formatIndian(n: number): string {
  return new Intl.NumberFormat('en-IN').format(Math.max(0, Math.round(n)));
}

function AnimatedStatValue({ target, suffix }: { target: number; suffix: string }) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setVal(target);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced || target <= 0) {
      setVal(target);
      return;
    }

    const durationMs = 2400; // Smooth 2.4s cubic ease-out from 0
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(Math.round(target * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setVal(target);
      }
    };

    setVal(0);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return (
    <span className="tabular-nums">
      {formatIndian(val)}
      {suffix}
    </span>
  );
}

export function HeroAnimatedStats({ stats }: { stats: HeroStatItem[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-imperial-800/80">
      {stats.map((stat) => (
        <div key={stat.label}>
          <div className="font-serif text-2xl sm:text-3xl font-bold text-gold-300 whitespace-nowrap">
            <AnimatedStatValue target={stat.target} suffix={stat.suffix} />
          </div>
          <div className="text-xs font-medium text-imperial-300 mt-0.5">{stat.label}</div>
        </div>
      ))}
    </div>
  );
}
