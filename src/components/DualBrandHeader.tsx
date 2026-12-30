'use client';

import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { DEFAULT_COLLABORATION_ATTRIBUTION, normalizeAttribution } from '@/lib/collaboration-branding';

export interface DualBrandHeaderProps {
  schoolId?: string | null;
  schoolName?: string | null;
  schoolCode?: string | null;
  schoolLogoUrl?: string | null;
  schoolLogoStatus?: string | null;
  attributionLabel?: string | null;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'dark' | 'light';
}

/**
 * Reusable Dual-Branding Header Component.
 * ALWAYS displays THE IMPERIAL EXPRESS logo alongside the EXACT linked school's/partner's
 * approved logo with clear collaboration attribution ("IN COLLABORATION WITH" by default).
 * Never falls back to any global/other school logo!
 */
export function DualBrandHeader({
  schoolId,
  schoolName,
  schoolCode,
  schoolLogoUrl,
  schoolLogoStatus,
  attributionLabel,
  size = 'md',
  theme = 'light',
}: DualBrandHeaderProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm' ? 'h-9 w-9 p-1' : size === 'lg' ? 'h-16 w-16 p-1.5' : 'h-12 w-12 p-1';
  const showApprovedLogo =
    Boolean(schoolId) &&
    schoolLogoStatus === 'APPROVED' &&
    Boolean(schoolLogoUrl) &&
    !imgFailed;

  const isDark = theme === 'dark';
  const label = normalizeAttribution(attributionLabel || DEFAULT_COLLABORATION_ATTRIBUTION);

  return (
    <div className="inline-flex flex-wrap items-center gap-2.5 sm:gap-3">
      {/* Common Council Logo: THE IMPERIAL EXPRESS */}
      <div className={`rounded-xl border ${isDark ? 'border-gold-400/60 bg-white' : 'border-gold-300 bg-white shadow-sm'} flex items-center justify-center shrink-0 ${dims}`}>
        <img
          src="/images/imperial-express-emblem.png"
          alt="THE IMPERIAL EXPRESS"
          className="h-full w-full object-contain"
        />
      </div>

      {/* Clear Collaboration Attribution between BOTH logos when approved */}
      {showApprovedLogo ? (
        <>
          <div className="flex flex-col items-center justify-center px-1.5 text-center">
            <div className={`h-px w-full ${isDark ? 'bg-gold-400/40' : 'bg-gold-400/70'} mb-1`} />
            <span
              className={`font-bold uppercase tracking-[0.14em] leading-none whitespace-nowrap ${
                size === 'sm' ? 'text-[8px]' : 'text-[9px] sm:text-[10px]'
              } ${isDark ? 'text-gold-300' : 'text-imperial-700'}`}
            >
              {label}
            </span>
            <div className={`h-px w-full ${isDark ? 'bg-gold-400/40' : 'bg-gold-400/70'} mt-1`} />
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`rounded-xl border ${isDark ? 'border-gold-400/60 bg-white' : 'border-gold-300 bg-white shadow-sm'} flex items-center justify-center shrink-0 ${dims}`}
              title={schoolName || schoolCode || 'Verified Collaborating Organisation'}
            >
              <img
                src={schoolLogoUrl!}
                alt={schoolName || 'Collaborating Organisation Logo'}
                className="h-full w-full object-contain"
                onError={() => setImgFailed(true)}
              />
            </div>
            {size !== 'sm' && (schoolName || schoolCode) && (
              <div className="leading-tight">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-gold-300' : 'text-gold-700'}`}>
                  {schoolCode || 'Verified Partner'}
                </div>
                <div className={`text-xs font-semibold max-w-[200px] truncate ${isDark ? 'text-white' : 'text-imperial-950'}`}>
                  {schoolName}
                </div>
              </div>
            )}
          </div>
        </>
      ) : schoolId ? (
        <>
          <div className={`h-8 w-px ${isDark ? 'bg-gold-400/50' : 'bg-gold-400'}`} />
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold ${
              isDark
                ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
                : 'border-amber-300 bg-amber-50 text-amber-800'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>School Logo Pending Verification</span>
          </div>
        </>
      ) : null}
    </div>
  );
}
