/**
 * Proxy-versus-reference comparison harness. It only produces scores when a user supplies real
 * reference data; the bundled synthetic fixture is format-only and the UI hides scores for it.
 */
import type { LayerId, ReferenceDataset, SimResult } from '../schemas';
import { sampleLayer } from './engine';

export interface ComparisonReport {
  n: number;
  pearson: number | null;
  /** Only when units are compatible (reference declares the same proxy unit). */
  mae: number | null;
  maeReason: string;
  hotspotOverlap: number | null;
  warnings: string[];
}

export function pearson(a: number[], b: number[]): number | null {
  const n = a.length;
  if (n < 3 || n !== b.length) return null;
  const ma = a.reduce((x, y) => x + y, 0) / n;
  const mb = b.reduce((x, y) => x + y, 0) / n;
  let num = 0,
    da = 0,
    db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  if (da === 0 || db === 0) return null;
  return num / Math.sqrt(da * db);
}

/** Jaccard overlap of the top `fraction` cells of each array. */
export function hotspotOverlap(a: number[], b: number[], fraction = 0.2): number | null {
  const n = a.length;
  if (n < 5 || n !== b.length) return null;
  const k = Math.max(1, Math.round(n * fraction));
  const top = (v: number[]) =>
    new Set(
      v
        .map((x, i) => [x, i] as const)
        .sort((p, q) => q[0] - p[0])
        .slice(0, k)
        .map((p) => p[1]),
    );
  const ta = top(a);
  const tb = top(b);
  let inter = 0;
  for (const i of ta) if (tb.has(i)) inter++;
  return inter / (ta.size + tb.size - inter);
}

/** Kendall's tau-a for the rank order of design alternatives. */
export function kendallTau(a: number[], b: number[]): number | null {
  const n = a.length;
  if (n < 3 || n !== b.length) return null;
  let s = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) s += Math.sign(a[i]! - a[j]!) * Math.sign(b[i]! - b[j]!);
  return s / ((n * (n - 1)) / 2);
}

export function compareProxyToReference(
  proxy: SimResult,
  proxyLayer: LayerId,
  ref: ReferenceDataset,
  refLayerId: string,
): ComparisonReport {
  const warnings: string[] = [];
  const layer = ref.layers.find((l) => l.id === refLayerId);
  if (!layer)
    return {
      n: 0,
      pearson: null,
      mae: null,
      maeReason: 'Layer not found.',
      hotspotOverlap: null,
      warnings: ['Layer not found.'],
    };
  const { nx, nz, bounds } = ref.grid;
  const cw = (bounds.maxX - bounds.minX) / nx;
  const ch = (bounds.maxZ - bounds.minZ) / nz;
  const pa: number[] = [];
  const ra: number[] = [];
  let missing = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const rv = layer.values[j * nx + i];
      const pv = sampleLayer(proxy, proxyLayer, bounds.minX + (i + 0.5) * cw, bounds.minZ + (j + 0.5) * ch);
      if (rv === null || rv === undefined || pv === null) {
        missing++;
        continue;
      }
      pa.push(pv);
      ra.push(rv);
    }
  }
  if (missing)
    warnings.push(`${missing} of ${nx * nz} cells skipped (missing reference value or inside a building).`);
  if (nx !== proxy.grid.nx) warnings.push('Different resolutions: proxy sampled at reference cell centres.');
  if (pa.length < 30) warnings.push('Fewer than 30 paired cells: statistics are unstable.');
  const compatible = layer.unit === 'normalized proxy (0-1)';
  const mae =
    compatible && pa.length ? pa.reduce((s, v, i) => s + Math.abs(v - ra[i]!), 0) / pa.length : null;
  return {
    n: pa.length,
    pearson: pearson(pa, ra),
    mae,
    maeReason: compatible
      ? 'Units declared compatible.'
      : `Not computed: reference unit "${layer.unit}" is not the proxy's normalized 0-1 scale.`,
    hotspotOverlap: hotspotOverlap(pa, ra),
    warnings,
  };
}
