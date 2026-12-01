import type { InteractionEvent, TrailEntry } from '../schemas';

/** RFC 4180 style field quoting. Also neutralises spreadsheet formula injection. */
export function csvField(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s =
    typeof v === 'string'
      ? v
      : typeof v === 'number' || typeof v === 'boolean'
        ? String(v)
        : JSON.stringify(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string') s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function eventsToCsv(events: InteractionEvent[]): string {
  const keys = Array.from(new Set(events.flatMap((e) => Object.keys(e.data)))).sort();
  const header = ['seq', 't_ms', 'session_id', 'type', ...keys.map((k) => `data.${k}`)];
  const rows = events.map((e) =>
    [e.seq, e.t, e.sessionId, e.type, ...keys.map((k) => e.data[k])].map(csvField).join(','),
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}

export function trailToCsv(trail: TrailEntry[]): string {
  const header = [
    'id',
    't_ms',
    'actor',
    'decision',
    'summary',
    'evidence',
    'deltas',
    'uncertainty',
    'object_ids',
  ];
  const rows = trail.map((e) =>
    [
      e.id,
      e.t,
      e.actor,
      e.decision,
      e.summary,
      e.evidence.join(' | '),
      e.deltas ? e.deltas.map((d) => `${d.metricId}:${d.delta.toFixed(3)}`).join(' | ') : 'pending',
      e.uncertainty,
      e.objectIds.join(' '),
    ]
      .map(csvField)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}

/** Trigger a local download. Nothing is sent anywhere. */
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
