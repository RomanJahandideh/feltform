import type { EventType, InteractionEvent } from '../schemas';

export const MAX_EVENTS = 20000;

/** Pseudonymous random session id. Not derived from the device, browser or person. */
export function newSessionId(): string {
  const c = globalThis.crypto;
  if (c && 'randomUUID' in c) return `s-${c.randomUUID().slice(0, 8)}`;
  return `s-${Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0')}`;
}

type Prim = string | number | boolean | null;

export function makeEvent(
  seq: number,
  t: number,
  sessionId: string,
  type: EventType,
  data: Record<string, Prim | undefined> = {},
): InteractionEvent {
  const clean: Record<string, Prim> = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined) clean[k] = v;
  return { seq, t: Math.max(0, Math.round(t)), sessionId, type, data: clean };
}

/** Append immutably and keep the log bounded. */
export function appendEvent(events: InteractionEvent[], e: InteractionEvent): InteractionEvent[] {
  const next = [...events, e];
  return next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next;
}
