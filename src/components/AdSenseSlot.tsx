'use client';

import React, { useEffect, useRef } from 'react';
import { useAdSense } from './AdSenseProvider';

export function AdSenseSlot({
  placement,
  className = '',
}: {
  placement: 'HEADER' | 'FOOTER' | 'SIDEBAR' | 'IN_CONTENT' | 'BETWEEN_SECTIONS' | 'LISTING' | 'ARTICLE';
  className?: string;
}) {
  const { state, consent, pageAllowed, pageKey, prohibited } = useAdSense();
  const pushedRef = useRef(false);

  const unit = state.units.find((u) => {
    if (u.placement !== placement) return false;
    if (u.pageScope !== 'ALL_ELIGIBLE' && pageKey && u.pageScope !== pageKey) return false;
    return true;
  });

  const deviceClass =
    unit?.deviceTarget === 'DESKTOP'
      ? 'hidden md:block'
      : unit?.deviceTarget === 'MOBILE'
      ? 'block md:hidden'
      : 'block';

  const canRenderLive =
    !prohibited &&
    pageAllowed &&
    state.approvalStatus === 'APPROVED' &&
    state.adsEnabled &&
    state.manualAdsEnabled &&
    Boolean(state.adClientId && unit?.slotId) &&
    (!state.requireConsent || Boolean(consent));

  useEffect(() => {
    if (!canRenderLive || pushedRef.current) return;
    try {
      ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
      pushedRef.current = true;
    } catch {
      // AdSense script not yet ready
    }
  }, [canRenderLive]);

  // Super Admin-only wireframe placement preview (never shown to public visitors!)
  if (state.previewMode && !prohibited) {
    return (
      <div className={`my-4 ${deviceClass} ${className}`}>
        <div className="container-page">
          <div className="rounded-xl border-2 border-dashed border-gold-500 bg-gold-50/60 px-4 py-3 text-center text-[11px] font-semibold text-imperial-800">
            <span className="uppercase tracking-wider text-gold-700 font-bold">Super Admin Placement Preview:</span>{' '}
            {placement} {unit ? `· Slot ${unit.slotId} (${unit.name})` : '· No manual unit assigned yet'}
          </div>
        </div>
      </div>
    );
  }

  // Never render fake/placeholder boxes to visitors
  if (!canRenderLive || !unit || !state.adClientId) return null;

  return (
    <div className={`my-4 ${deviceClass} ${className}`} aria-label="Advertisement">
      <div className="container-page">
        <div className="text-[10px] uppercase tracking-widest text-imperial-400 text-center mb-1">Advertisement</div>
        <ins
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={state.adClientId}
          data-ad-slot={unit.slotId}
          data-ad-format={unit.format || 'auto'}
          data-full-width-responsive={unit.fullWidthResponsive ? 'true' : 'false'}
        />
      </div>
    </div>
  );
}
