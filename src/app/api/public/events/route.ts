import { eventBus, type RealtimeEvent } from '@/lib/realtime';
import { getAppVersion, getContentRevisionState } from '@/lib/release';

export const dynamic = 'force-dynamic';

// Strictly allow only non-sensitive public-facing entities on the public SSE stream (ZERO PII!)
const PUBLIC_SAFE_ENTITIES = new Set([
  'Examination',
  'Announcement',
  'School',
  'Result',
  'Award',
  'Faq',
  'Resource',
  'GalleryItem',
  'CmsPage',
  'SystemSetting',
  'AdSenseConfig',
  'AdSenseUnit',
  'MaintenanceConfig',
]);

/**
 * GET /api/public/events
 * Zero-PII Server-Sent Events stream notifying public visitors, students, and schools
 * immediately when:
 *  - Admin publishes an announcement, exam schedule, result, school update, or CMS change
 *  - Maintenance Mode toggles
 *  - A new production deployment version goes live
 *
 * NEVER sends emails, user IDs, phone numbers, tokens, marks, or private details.
 */
export async function GET(req: Request) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (eventName: string, payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Stream closed
        }
      };

      const rev = getContentRevisionState();
      send('hello', {
        version: getAppVersion(),
        contentRevision: rev.revision,
        lastEntity: rev.lastEntity,
        timestamp: new Date().toISOString(),
      });

      const onEvent = (ev: RealtimeEvent) => {
        if (!PUBLIC_SAFE_ENTITIES.has(ev.entity)) return;
        const nextRev = getContentRevisionState();
        send('content', {
          version: getAppVersion(),
          contentRevision: nextRev.revision,
          entity: ev.entity,
          timestamp: ev.timestamp,
        });
      };

      eventBus.on('event', onEvent);

      const heartbeat = setInterval(() => {
        const cur = getContentRevisionState();
        send('ping', {
          version: getAppVersion(),
          contentRevision: cur.revision,
          ts: Date.now(),
        });
      }, 25_000);

      req.signal.addEventListener('abort', () => {
        clearInterval(heartbeat);
        eventBus.off('event', onEvent);
        try { controller.close(); } catch { /* ignore */ }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      'CDN-Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
