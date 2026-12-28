'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';

const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '';

function isUserOnActiveFormOrExam(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p.startsWith('/exam/') || p.startsWith('/register/') || p.startsWith('/setup');
}

/**
 * Real-Time Live Update & Public Content Synchronization Manager.
 *
 * 1. Connects to zero-PII SSE stream `/api/public/events` (with 45s fallback polling on `/api/public/version`).
 * 2. When Admin publishes content updates (announcements, exam schedules, CMS text, schools, results):
 *    dispatches `ie:live-content-updated` so mounted views refresh seamlessly WITHOUT reloading the page.
 * 3. When a new production deployment SHA goes live:
 *    shows a non-disruptive toast with "Refresh Now". NEVER force-reloads users during active exams or forms!
 */
export function LiveUpdateManager() {
  const [updateReadyVersion, setUpdateReadyVersion] = useState<string | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const lastRevisionRef = useRef<number | null>(null);
  const activeVersionRef = useRef<string>(CLIENT_VERSION);

  useEffect(() => {
    let closed = false;
    let sse: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const handlePayload = (payload: { version?: string; contentRevision?: number; entity?: string }) => {
      if (closed || !payload) return;

      // 1. Live deployment version check
      if (payload.version && payload.version !== 'dev') {
        if (!activeVersionRef.current || activeVersionRef.current === 'dev') {
          activeVersionRef.current = payload.version;
        } else if (payload.version !== activeVersionRef.current) {
          setUpdateReadyVersion(payload.version);
        }
      }

      // 2. Live content revision check (no full page reload!)
      if (typeof payload.contentRevision === 'number') {
        if (lastRevisionRef.current !== null && payload.contentRevision > lastRevisionRef.current) {
          window.dispatchEvent(
            new CustomEvent('ie:live-content-updated', {
              detail: { revision: payload.contentRevision, entity: payload.entity || null },
            })
          );
        }
        lastRevisionRef.current = payload.contentRevision;
      }
    };

    const pollVersion = async () => {
      try {
        const res = await fetch('/api/public/version', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        handlePayload({
          version: data.version,
          contentRevision: data.contentRevision,
          entity: data.lastEntity,
        });
      } catch {
        // Non-blocking
      }
    };

    // Start SSE stream for instant updates
    try {
      sse = new EventSource('/api/public/events');
      sse.addEventListener('hello', (ev) => {
        try { handlePayload(JSON.parse((ev as MessageEvent).data)); } catch { /* ignore */ }
      });
      sse.addEventListener('content', (ev) => {
        try { handlePayload(JSON.parse((ev as MessageEvent).data)); } catch { /* ignore */ }
      });
      sse.addEventListener('ping', (ev) => {
        try { handlePayload(JSON.parse((ev as MessageEvent).data)); } catch { /* ignore */ }
      });
      sse.onerror = () => {
        // Keep silent; fallback poll handles proxies that drop SSE
      };
    } catch {
      // Fallback poll below
    }

    // Immediate baseline check + 45s resilient fallback polling
    pollVersion();
    pollTimer = setInterval(pollVersion, 45_000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') pollVersion();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      closed = true;
      if (sse) sse.close();
      if (pollTimer) clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!updateReadyVersion || updateReadyVersion === dismissedVersion) {
    return null;
  }

  const protectedFlow = isUserOnActiveFormOrExam();

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[60] max-w-sm rounded-2xl border border-gold-400/70 bg-imperial-950/95 px-4 py-3 text-ivory-50 shadow-2xl backdrop-blur"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gold-500 text-imperial-950">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="flex-1 text-xs leading-relaxed">
          <div className="font-bold text-gold-300">New Website Update Available</div>
          <p className="text-ivory-200 mt-0.5">
            {protectedFlow
              ? 'Finish submitting your current form or exam first, then refresh when ready so no input is lost.'
              : 'A fresh version of THE IMPERIAL EXPRESS is live with the latest updates.'}
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-1.5 text-[11px] font-bold text-imperial-950 hover:bg-gold-400 transition"
            >
              <RefreshCw className="h-3 w-3" /> Refresh Now
            </button>
            <button
              type="button"
              onClick={() => setDismissedVersion(updateReadyVersion)}
              className="text-[11px] text-ivory-300 hover:text-white px-2 py-1"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDismissedVersion(updateReadyVersion)}
          className="text-ivory-400 hover:text-white"
          aria-label="Dismiss update notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
