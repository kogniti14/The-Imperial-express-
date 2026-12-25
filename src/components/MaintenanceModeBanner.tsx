'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Wrench, ShieldAlert, ArrowRight } from 'lucide-react';

interface MaintState {
  isLocked: boolean;
  emergencyLockdown: boolean;
  state: string;
  reason?: string | null;
}

/**
 * Sticky, responsive top banner visible across mobile, tablet, laptop, and desktop
 * whenever Maintenance Mode / Emergency Lockdown is ON and a Super Admin is signed in.
 */
export function MaintenanceModeBanner({
  initialState,
  onManage,
  href = '/admin?tab=maintenance',
  role,
}: {
  initialState?: MaintState | null;
  onManage?: () => void;
  href?: string;
  role?: string | null;
}) {
  const [maint, setMaint] = useState<MaintState | null>(initialState ?? null);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(role === 'SUPER_ADMIN');

  useEffect(() => {
    if (role !== undefined) {
      setIsSuperAdmin(role === 'SUPER_ADMIN');
    }
  }, [role]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/public/maintenance-status', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setMaint({
        isLocked: Boolean(data?.isLocked),
        emergencyLockdown: Boolean(data?.emergencyLockdown),
        state: String(data?.state || 'ONLINE'),
        reason: data?.reason || null,
      });

      if (data?.isLocked && role === undefined) {
        const meRes = await fetch('/api/auth/me', { cache: 'no-store' });
        if (meRes.ok) {
          const me = await meRes.json();
          setIsSuperAdmin(me?.user?.role === 'SUPER_ADMIN');
        }
      }
    } catch {
      // Non-blocking
    }
  }, [role]);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 15_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const onMaintChanged = () => refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('ie:maintenance-changed', onMaintChanged);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('ie:maintenance-changed', onMaintChanged);
    };
  }, [refresh]);

  if (!maint?.isLocked || !isSuperAdmin) return null;

  const isEmergency = maint.emergencyLockdown;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`sticky top-0 z-[60] w-full px-3 sm:px-6 py-2.5 text-white shadow-md border-b ${
        isEmergency
          ? 'bg-rose-700 border-rose-500'
          : 'bg-amber-600 border-amber-400'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {isEmergency ? (
            <ShieldAlert className="h-4 w-4 shrink-0 animate-pulse" />
          ) : (
            <Wrench className="h-4 w-4 shrink-0" />
          )}
          <span className="leading-snug">
            <strong className="uppercase tracking-wider">
              {isEmergency ? 'Emergency Lockdown ON' : 'Maintenance Mode ON'}
            </strong>
            <span className="opacity-95">
              {' '}— Public website is locked for visitors on all devices (web, tablet &amp; mobile). Only Super Admin has access.
            </span>
          </span>
        </div>

        {onManage ? (
          <button
            type="button"
            onClick={onManage}
            className="inline-flex items-center gap-1 rounded-lg bg-white text-imperial-950 hover:bg-ivory-100 px-3 py-1 text-[11px] font-bold transition shrink-0"
          >
            Manage / Turn Off <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <Link
            href={href}
            className="inline-flex items-center gap-1 rounded-lg bg-white text-imperial-950 hover:bg-ivory-100 px-3 py-1 text-[11px] font-bold transition shrink-0"
          >
            Manage / Turn Off <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
