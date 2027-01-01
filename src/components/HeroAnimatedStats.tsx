'use client';

import React, { useEffect, useRef } from 'react';

export interface HeroStatItem {
  label: string;
  target: number;
  suffix: string;
}

const indianFmt = new Intl.NumberFormat('en-IN');

function formatIndian(n: number): string {
  return indianFmt.format(Math.max(0, Math.round(n)));
}

function formatFinalDisplay(target: number, suffix: string): string {
  if (target >= 100000 && target % 100000 === 0) {
    return `${target / 100000}Lakh${suffix}`;
  }
  return `${formatIndian(target)}${suffix}`;
}

/**
 * Ultra-smooth 60/120fps count-up animation updating DOM textContent directly
 * via requestAnimationFrame (zero per-frame React re-renders!).
 */
function AnimatedStatValue({ target, suffix }: { target: number; suffix: string }) {
  const spanRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const finalText = formatFinalDisplay(target, suffix);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced || target <= 0) {
      el.textContent = finalText;
      return;
    }

    const durationMs = 3000; // Silky 3-second glide
    const startDelayMs = 150; // Brief settle after hydration so first frame is never dropped
    let rafId = 0;
    let startTime = 0;
    let lastRendered = -1;

    el.textContent = `0${suffix}`;

    const timer = window.setTimeout(() => {
      startTime = performance.now();

      const tick = (now: number) => {
        const rawT = Math.min(1, Math.max(0, (now - startTime) / durationMs));
        // Smooth ease-out-quart: glides evenly without shooting up or crawling abruptly
        const eased = 1 - Math.pow(1 - rawT, 4);
        const current = Math.round(target * eased);

        if (current !== lastRendered) {
          lastRendered = current;
          el.textContent = `${formatIndian(current)}${suffix}`;
        }

        if (rawT < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          el.textContent = finalText;
        }
      };

      rafId = requestAnimationFrame(tick);
    }, startDelayMs);

    return () => {
      window.clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, suffix]);

  return (
    <span ref={spanRef} className="tabular-nums inline-block">
      0{suffix}
    </span>
  );
}

export function HeroAnimatedStats({ stats }: { stats: HeroStatItem[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-imperial-800/80">
      {stats.map((stat) => (
        <div key={stat.label}>
          <div className="font-sans lining-nums tabular-nums text-2xl sm:text-3xl font-bold tracking-tight text-gold-300 whitespace-nowrap">
            <AnimatedStatValue target={stat.target} suffix={stat.suffix} />
          </div>
          <div className="text-xs font-medium text-imperial-300 mt-0.5">{stat.label}</div>
        </div>
      ))}
    </div>
  );
}
