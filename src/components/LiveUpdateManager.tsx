'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';

const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '';
const DISMISSED_KEY = 'ie_update_dismissed_ver';
const RELOADED_KEY = 'ie_update_reloaded_ver';

function isUserOnActiveFormOrExam(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return p.startsWith('/exam/') || p.startsWith('/register/') || p.startsWith('/setup');
}

function safeSessionGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string) {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage restrictions
  }
}

/**
 * Real-Time Live Update & Public Content Synchronization Manager.
 *
 * 1. Connects to zero-PII SSE stream `/api/public/events` (with 60s fallback polling on `/api/public/version`).
 * 2. When Admin publishes content updates, dispatches `ie:live-content-updated` without reloading.
 * 3. When a new deployment version goes live, shows a non-disruptive "Refresh Now" toast.
 *    Prevents infinite refresh loops (common when Hostinger CDN serves a briefly cached HTML/JS shell)
 *    by tracking refreshed/dismissed versions in sessionStorage and using cache-busted reload URLs.
 */
export function LiveUpdateManager() {
  const [updateReadyVersion, setUpdateReadyVersion] = useState<string | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(() => safeSessionGet(DISMISSED_KEY));
  const lastRevisionRef = useRef<number | null>(null);
  const activeVersionRef = useRef<string>(CLIENT_VERSION);

  useEffect(() => {
    // Silently strip any temporary cache-busting ?_v= param left after a Refresh Now click
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('_v')) {
        url.searchParams.delete('_v');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore
    }

    let closed = false;
    let sse: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const handlePayload = (payload: { version?: string; contentRevision?: number; entity?: string }) => {
      if (closed || !payload) return;

      // 1. Live deployment version check (loop-safe!)
      if (payload.version && payload.version !== 'dev') {
        if (!activeVersionRef.current || activeVersionRef.current === 'dev') {
          activeVersionRef.current = payload.version;
        } else if (payload.version === activeVersionRef.current) {
          // Already running latest version — hide any stale prompt
          setUpdateReadyVersion(null);
        } else {
          const alreadyReloaded = safeSessionGet(RELOADED_KEY) === payload.version;
          const alreadyDismissed = safeSessionGet(DISMISSED_KEY) === payload.version;
          if (!alreadyReloaded && !alreadyDismissed) {
            setUpdateReadyVersion(payload.version);
          }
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
        const res = await fetch(`/api/public/version?t=${Date.now()}`, { cache: 'no-store' });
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
        // Fallback polling below handles dropped SSE
      };
    } catch {
      // Fallback poll below
    }

    pollVersion();
    pollTimer = setInterval(pollVersion, 60_000);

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

  const dismiss = () => {
    safeSessionSet(DISMISSED_KEY, updateReadyVersion);
    setDismissedVersion(updateReadyVersion);
    setUpdateReadyVersion(null);
  };

  const refreshHard = () => {
    // Record that user already refreshed for this version so CDN lag can NEVER trigger an infinite loop
    safeSessionSet(RELOADED_KEY, updateReadyVersion);
    setUpdateReadyVersion(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('_v', updateReadyVersion);
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  };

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
              onClick={refreshHard}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold-500 px-3 py-1.5 text-[11px] font-bold text-imperial-950 hover:bg-gold-400 transition"
            >
              <RefreshCw className="h-3 w-3" /> Refresh Now
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="text-[11px] text-ivory-300 hover:text-white px-2 py-1"
            >
              Later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="text-ivory-400 hover:text-white"
          aria-label="Dismiss update notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
