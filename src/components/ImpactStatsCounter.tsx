'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface PublicImpactMetric {
  key: 'schools' | 'scholars' | 'certificates';
  label: string;
  displayValue: number;
  showPlus: boolean;
  isTarget: boolean;
  displayMode: 'LIVE' | 'LIVE_PLUS_BASELINE' | 'TARGET';
}

function formatIndian(n: number): string {
  return new Intl.NumberFormat('en-IN').format(Math.max(0, Math.round(n)));
}

function AnimatedNumber({
  target,
  showPlus,
  start,
}: {
  target: number;
  showPlus: boolean;
  start: boolean;
}) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!start) return;
    if (typeof window === 'undefined') {
      setVal(target);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced || target === 0) {
      setVal(target);
      return;
    }

    const durationMs = 2400; // Smooth 2.4s cubic ease-out animation
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3); // cubic ease-out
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
  }, [target, start]);

  return (
    <span className="tabular-nums">
      {formatIndian(val)}
      {showPlus && target > 0 ? '+' : ''}
    </span>
  );
}

export function ImpactStatsCounter({
  initialMetrics,
  compact = false,
  refreshFromApi = true,
}: {
  initialMetrics: PublicImpactMetric[];
  compact?: boolean;
  refreshFromApi?: boolean;
}) {
  const [metrics, setMetrics] = useState<PublicImpactMetric[]>(initialMetrics);
  const [visible, setVisible] = useState(false);
  const sectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMetrics(initialMetrics);
  }, [initialMetrics]);

  // Always fetch latest live DB totals on client mount so cached pages stay accurate
  useEffect(() => {
    if (!refreshFromApi) return;
    fetch('/api/public/impact-stats', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.metrics) && d.metrics.length > 0) {
          setMetrics(d.metrics);
        }
      })
      .catch(() => {});
  }, [refreshFromApi]);

  // Start count-up from zero when scrolled into view (or immediately if observer unavailable)
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (!metrics || metrics.length === 0) return null;

  const gridCols =
    metrics.length === 1
      ? 'grid-cols-1'
      : metrics.length === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-3';

  return (
    <section
      ref={sectionRef}
      aria-label="Impact Statistics"
      className={`bg-imperial-950 border-y border-gold-400/20 ${compact ? 'rounded-2xl px-4 py-7' : 'py-12 sm:py-16'}`}
    >
      <div className={compact ? '' : 'container-page'}>
        <div
          className={`grid ${gridCols} divide-y sm:divide-y-0 sm:divide-x divide-gold-400/20 text-center`}
        >
          {metrics.map((m) => (
            <div key={m.key} className="px-6 py-5 sm:py-2 flex flex-col items-center justify-center gap-1.5">
              <div className="font-sans lining-nums tabular-nums text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-gold-300">
                <AnimatedNumber target={m.displayValue} showPlus={m.showPlus} start={visible} />
              </div>
              <div className="text-xs sm:text-sm font-medium uppercase tracking-[0.18em] text-imperial-200">
                {m.label}
              </div>
              {m.isTarget && (
                <span className="mt-1 inline-flex items-center rounded-full border border-gold-400/40 bg-gold-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold-300">
                  Target
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
