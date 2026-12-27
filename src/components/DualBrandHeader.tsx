'use client';

import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';

export interface DualBrandHeaderProps {
  schoolId?: string | null;
  schoolName?: string | null;
  schoolCode?: string | null;
  schoolLogoUrl?: string | null;
  schoolLogoStatus?: string | null;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'dark' | 'light';
}

/**
 * Reusable Dual-Branding Header Component.
 * ALWAYS displays THE IMPERIAL EXPRESS logo alongside the EXACT linked school's approved logo.
 * Never falls back to any global/other school logo!
 * If the school's approved logo is unavailable, displays an explicit "School Logo Pending Verification" indicator.
 */
export function DualBrandHeader({
  schoolId,
  schoolName,
  schoolCode,
  schoolLogoUrl,
  schoolLogoStatus,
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

  return (
    <div className="inline-flex flex-wrap items-center gap-3">
      {/* Common Council Logo: THE IMPERIAL EXPRESS */}
      <div className={`rounded-xl border ${isDark ? 'border-gold-400/60 bg-white' : 'border-gold-300 bg-white shadow-sm'} flex items-center justify-center shrink-0 ${dims}`}>
        <img
          src="/images/imperial-express-emblem.png"
          alt="THE IMPERIAL EXPRESS"
          className="h-full w-full object-contain"
        />
      </div>

      {/* Gold separator */}
      <div className={`h-8 w-px ${isDark ? 'bg-gold-400/50' : 'bg-gold-400'}`} />

      {/* Dynamic School-Specific Logo OR explicit Pending status */}
      {showApprovedLogo ? (
        <div className="flex items-center gap-2.5">
          <div
            className={`rounded-xl border ${isDark ? 'border-gold-400/60 bg-white' : 'border-gold-300 bg-white shadow-sm'} flex items-center justify-center shrink-0 ${dims}`}
            title={schoolName || schoolCode || 'Verified School Logo'}
          >
            <img
              src={schoolLogoUrl!}
              alt={schoolName || 'School Logo'}
              className="h-full w-full object-contain"
              onError={() => setImgFailed(true)}
            />
          </div>
          {size !== 'sm' && (schoolName || schoolCode) && (
            <div className="leading-tight">
              <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-gold-300' : 'text-gold-700'}`}>
                {schoolCode || 'Verified School'}
              </div>
              <div className={`text-xs font-semibold max-w-[200px] truncate ${isDark ? 'text-white' : 'text-imperial-950'}`}>
                {schoolName}
              </div>
            </div>
          )}
        </div>
      ) : schoolId ? (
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
      ) : null}
    </div>
  );
}
