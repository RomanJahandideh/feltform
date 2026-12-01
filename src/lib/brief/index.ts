import type { BriefItem, SimResult } from '../schemas';

export type BriefCheck =
  | { status: 'pass' | 'fail'; detail: string }
  | { status: 'not-verifiable'; detail: string }
  | { status: 'pending'; detail: string };

/** Only numeric items with explicit logic are checked; nothing else is implied to be verified. */
export function checkBriefItem(item: BriefItem, r: SimResult | null): BriefCheck {
  if (!item.check)
    return { status: 'not-verifiable', detail: 'Not machine-verifiable: recorded as stated, not checked.' };
  if (!r) return { status: 'pending', detail: 'Waiting for analysis.' };
  const m = r.metrics.find((x) => x.id === item.check!.metricId);
  if (!m)
    return {
      status: 'not-verifiable',
      detail: `Metric "${item.check.metricId}" does not exist in this engine.`,
    };
  const ok = item.check.op === '<=' ? m.value <= item.check.value : m.value >= item.check.value;
  const fmt = (v: number) => (m.unit === '%' ? `${v.toFixed(1)}%` : v.toFixed(3));
  return {
    status: ok ? 'pass' : 'fail',
    detail: `${m.label}: ${fmt(m.value)} ${item.check.op} ${fmt(item.check.value)} (${m.unit}, proxy check only).`,
  };
}

export function newBriefId(existing: BriefItem[]): string {
  let k = existing.length + 1;
  while (existing.some((b) => b.id === `brief-${k}`)) k++;
  return `brief-${k}`;
}
