import { EventEmitter } from 'events';

export interface RealtimeEvent {
  id: string;
  type: string;
  entity: string;
  summary: string;
  status?: string;
  timestamp: string;
}

const globalForRealtime = globalThis as unknown as {
  __ieEventBus?: EventEmitter;
  __ieRecentEvents?: RealtimeEvent[];
};

export const eventBus: EventEmitter =
  globalForRealtime.__ieEventBus ||
  (() => {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(100);
    globalForRealtime.__ieEventBus = emitter;
    return emitter;
  })();

const recentEvents: RealtimeEvent[] =
  globalForRealtime.__ieRecentEvents ||
  (() => {
    const arr: RealtimeEvent[] = [];
    globalForRealtime.__ieRecentEvents = arr;
    return arr;
  })();

export function broadcastEvent(event: Omit<RealtimeEvent, 'id' | 'timestamp'>) {
  const full: RealtimeEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...event,
  };
  recentEvents.unshift(full);
  if (recentEvents.length > 50) recentEvents.length = 50;
  eventBus.emit('event', full);
  return full;
}

export function getRecentRealtimeEvents(): RealtimeEvent[] {
  return [...recentEvents];
}
