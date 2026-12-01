import type { LayerId, SimResult } from '../schemas';

type RGB = [number, number, number];
const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

/** Perceptually ordered, colour-vision-deficiency-friendly ramps (viridis / inferno / cividis families). */
export const RAMPS = {
  viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'].map(hex),
  inferno: ['#1b0c41', '#4a0c6b', '#932667', '#dd513a', '#fca50a', '#fcffa4'].map(hex),
  cividis: ['#00224e', '#3e4a6c', '#7c7b78', '#bcaf6f', '#fee838'].map(hex),
  gain: ['#0d2a45', '#1f5f8f', '#3b8fd9', '#9fd0ff'].map(hex),
  burden: ['#3d1a08', '#8a3d12', '#e8853a', '#ffd09b'].map(hex),
};
export type RampId = keyof typeof RAMPS;

export const LAYER_RAMP: Record<LayerId, RampId> = {
  shade: 'viridis',
  solar: 'inferno',
  surfaceTemp: 'inferno',
  heatStress: 'inferno',
  wind: 'viridis',
  treeRisk: 'inferno',
  uncertainty: 'cividis',
};

/** Which direction of change counts as a gain for each layer (null = no polarity). */
export const GAIN_IF_INCREASE: Record<LayerId, boolean | null> = {
  shade: true,
  solar: false,
  surfaceTemp: false,
  heatStress: false,
  wind: null,
  treeRisk: false,
  uncertainty: false,
};

export function rampColor(ramp: RampId, t: number): RGB {
  const stops = RAMPS[ramp];
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const a = stops[i]!;
  const b = stops[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export function rampCss(ramp: RampId): string {
  const s = RAMPS[ramp];
  return `linear-gradient(90deg, ${s.map((c, i) => `rgb(${c.join(',')}) ${(i / (s.length - 1)) * 100}%`).join(', ')})`;
}

export type DrawMode =
  | { kind: 'layer'; layer: LayerId }
  | { kind: 'diff'; layer: LayerId; view: 'gain' | 'burden' | 'uncertainty'; base: SimResult };

/** Change of 0.3 (proxy) saturates the difference colour. */
const DIFF_SATURATION = 0.3;

/**
 * Paint a result onto a 2D canvas: one block of `ppc` pixels per grid cell, row 0 = minimum z
 * (north). Building cells are transparent. With `pattern`, magnitude bands and gain/burden cells
 * also get hatching so nothing relies on colour alone.
 */
export function drawResult(
  ctx: CanvasRenderingContext2D,
  r: SimResult,
  mode: DrawMode,
  opts: { ppc: number; pattern: boolean; alpha?: number; x0?: number; clipX?: [number, number] },
): void {
  const { nx, nz } = r.grid;
  const { ppc, pattern } = opts;
  const x0 = opts.x0 ?? 0;
  const alpha = opts.alpha ?? 1;
  const values = r.layers[mode.layer]!;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const px = x0 + i * ppc;
      if (opts.clipX && (px + ppc <= opts.clipX[0] || px >= opts.clipX[1])) continue;
      const k = j * nx + i;
      if (!r.mask[k]) continue;
      let col: RGB;
      let band = 0;
      if (mode.kind === 'layer') {
        const v = values[k]!;
        col = rampColor(LAYER_RAMP[mode.layer], v);
        band = v >= 0.66 ? 2 : v >= 0.33 ? 1 : 0;
      } else if (mode.view === 'uncertainty') {
        const v = r.layers.uncertainty![k]!;
        col = rampColor('cividis', v);
        band = v >= 0.5 ? 2 : v >= 0.3 ? 1 : 0;
      } else {
        const d = values[k]! - (mode.base.layers[mode.layer]![k] ?? 0);
        const pol = GAIN_IF_INCREASE[mode.layer];
        const isGain = pol === null ? d !== 0 : pol ? d > 0 : d < 0;
        const want = mode.view === 'gain' ? isGain : pol === null ? d !== 0 : !isGain && d !== 0;
        const mag = Math.min(1, Math.abs(d) / DIFF_SATURATION);
        if (!want || mag < 0.02) {
          col = [38, 50, 66];
        } else {
          col = rampColor(mode.view === 'gain' ? 'gain' : 'burden', 0.25 + 0.75 * mag);
          band = mode.view === 'gain' ? 1 : 2;
        }
      }
      ctx.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${alpha})`;
      ctx.fillRect(px, j * ppc, ppc, ppc);
      if (pattern && band > 0 && ppc >= 4) {
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        if (band === 1) {
          ctx.fillRect(px + ppc / 2 - 1, j * ppc + ppc / 2 - 1, 2, 2);
        } else {
          for (let s = 0; s < ppc; s += 2) ctx.fillRect(px + s, j * ppc + (ppc - 1 - s), 1, 1);
        }
      }
    }
  }
}
