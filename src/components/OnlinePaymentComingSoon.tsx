'use client';

import React from 'react';
import { Clock } from 'lucide-react';

export function OnlinePaymentComingSoon({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-amber-700 shrink-0" />
          <span className="font-bold uppercase tracking-wide">Online Payment – Coming Soon</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[10px] font-bold uppercase">
          Temporarily Unavailable
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-ivory-50 p-5 space-y-3 text-center">
      <div className="flex items-center justify-center gap-2 flex-wrap">
        <Clock className="h-5 w-5 text-amber-700" />
        <span className="font-serif text-xl font-bold text-imperial-950">Online Payment</span>
        <span className="px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[11px] font-bold uppercase tracking-wider">
          Coming Soon
        </span>
      </div>
      <p className="text-xs text-imperial-700 max-w-xl mx-auto leading-relaxed">
        Online payment facility is currently under development and will be available soon. We appreciate your patience.
      </p>
      <button
        type="button"
        disabled
        aria-disabled="true"
        className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-200 text-slate-500 border border-slate-300 text-xs font-bold uppercase tracking-wider cursor-not-allowed"
      >
        Online Payment – Coming Soon
      </button>
    </div>
  );
}
