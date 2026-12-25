import { requireAuth } from '@/lib/auth';
import { eventBus, getRecentRealtimeEvents, type RealtimeEvent } from '@/lib/realtime';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { errorResponse } = await requireAuth(['SUPER_ADMIN', 'ADMIN', 'EXAM_MANAGER']);
  if (errorResponse) return errorResponse;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: string) => {
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          // Stream closed
        }
      };

      // Send initial handshake + recent buffered events
      send(`event: connected\ndata: ${JSON.stringify({ ok: true, recent: getRecentRealtimeEvents().slice(0, 10) })}\n\n`);

      const onEvent = (ev: RealtimeEvent) => {
        send(`event: update\ndata: ${JSON.stringify(ev)}\n\n`);
      };

      eventBus.on('event', onEvent);

      const heartbeat = setInterval(() => {
        send(`event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
      }, 20_000);

      req.signal.addEventListener('abort', () => {
        clearInterval(heartbeat);
        eventBus.off('event', onEvent);
        try { controller.close(); } catch { /* ignore */ }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
