import { describe, expect, it } from 'vitest';
import { buildContext, computeCell, runSimulation, sampleLayer, windAt } from '../src/lib/simulation/engine';
import { sunPosition } from '../src/lib/simulation/sun';
import { COEFFS } from '../src/lib/simulation/config';
import type { Design } from '../src/lib/schemas';
import { UNIT_LABELS } from '../src/lib/schemas';
import { baseline } from './helpers';

const PRESET = 'summer-afternoon';

function withCanopy(d: Design, transmittance = 0.05): Design {
  return {
    ...d,
    id: 'c',
    canopies: [
      {
        id: 'cx',
        label: 'Test canopy',
        x: 11,
        z: 10,
        width: 8,
        depth: 8,
        rotationDeg: 0,
        height: 3.5,
        transmittance,
      },
    ],
  };
}

describe('simplified sun', () => {
  it('places the afternoon sun in the south-west and above the horizon', () => {
    const p = sunPosition(49, 196, 15);
    expect(p.azimuthDeg).toBeGreaterThan(200);
    expect(p.azimuthDeg).toBeLessThan(270);
    expect(p.elevationDeg).toBeGreaterThan(30);
  });
  it('places the sun near due south at solar noon', () => {
    expect(Math.abs(sunPosition(49, 172, 12).azimuthDeg - 180)).toBeLessThan(0.5);
  });
});

describe('proxy engine directionality', () => {
  it('adding opaque shade cannot increase direct solar exposure directly below it', () => {
    const { scenario, design } = baseline();
    const a = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    const b = runSimulation({ scenario, design: withCanopy(design), presetId: PRESET, hour: 15 });
    // Every cell, not only directly below: an extra blocker can never add sun.
    for (let k = 0; k < a.layers.solar!.length; k++) {
      expect(b.layers.solar![k]!).toBeLessThanOrEqual(a.layers.solar![k]! + 1e-12);
    }
    // And somewhere it must actually reduce it.
    const reduced = a.layers.solar!.some((v, k) => v - b.layers.solar![k]! > 0.3);
    expect(reduced).toBe(true);
  });

  it('increasing tree-canopy radius does not reduce its shaded area', () => {
    const { scenario, design } = baseline();
    const shadedCells = (diameter: number) => {
      const d: Design = {
        ...design,
        trees: design.trees.map((t) => (t.id === 'tree-route-1' ? { ...t, canopyDiameter: diameter } : t)),
      };
      const r = runSimulation({ scenario, design: d, presetId: PRESET, hour: 15 });
      return r.layers.shade!.filter((v) => v >= COEFFS.shadedThreshold).length;
    };
    let prev = shadedCells(2);
    for (const dia of [3, 5, 7, 9, 12]) {
      const cur = shadedCells(dia);
      expect(cur).toBeGreaterThanOrEqual(prev);
      prev = cur;
    }
  });

  it('dark paving to light permeable paving does not increase the surface-temperature proxy', () => {
    const { scenario, design } = baseline();
    const a = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    const d: Design = {
      ...design,
      surfaces: design.surfaces.map((s) =>
        s.id === 'seating-terrace' ? { ...s, material: 'light_permeable' } : s,
      ),
    };
    const b = runSimulation({ scenario, design: d, presetId: PRESET, hour: 15 });
    for (let k = 0; k < a.layers.surfaceTemp!.length; k++) {
      expect(b.layers.surfaceTemp![k]!).toBeLessThanOrEqual(a.layers.surfaceTemp![k]! + 1e-12);
    }
    const seatA = a.metrics.find((m) => m.id === 'surface_temp.seating')!.value;
    const seatB = b.metrics.find((m) => m.id === 'surface_temp.seating')!.value;
    expect(seatB).toBeLessThan(seatA);
  });

  it('increasing obstacle shelter does not increase wind exposure in the sheltered cell', () => {
    const { scenario, design } = baseline();
    const tree = {
      id: 'wind-tree',
      label: 'W',
      x: 0,
      z: -30,
      canopyDiameter: 8,
      density: 0.3,
      existing: false,
    };
    // Summer wind blows from 340 degrees, so a point a few metres downwind (south-south-east) is sheltered.
    const px = 1.5;
    const pz = -25;
    let prev = Infinity;
    for (const density of [0.3, 0.5, 0.7, 0.95]) {
      const ctx = buildContext({
        scenario,
        design: { ...design, trees: [...design.trees, { ...tree, density }] },
        presetId: PRESET,
        hour: 15,
      });
      const w = windAt(ctx, px, pz).value;
      expect(w).toBeLessThanOrEqual(prev + 1e-12);
      prev = w;
    }
    const open = windAt(buildContext({ scenario, design, presetId: PRESET, hour: 15 }), px, pz).value;
    expect(prev).toBeLessThan(open);
  });

  it('identical input produces identical output', () => {
    const { scenario, design } = baseline();
    const a = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    const b = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    expect(a.inputHash).toBe(b.inputHash);
    expect({ ...a, durationMs: 0 }).toEqual({ ...b, durationMs: 0 });
  });

  it('different design produces a different hash', () => {
    const { scenario, design } = baseline();
    const a = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    const b = runSimulation({ scenario, design: withCanopy(design), presetId: PRESET, hour: 15 });
    expect(a.inputHash).not.toBe(b.inputHash);
  });
});

describe('honest labelling', () => {
  it('only uses the allowed unit labels and stays within 0..1 for proxies', () => {
    const { scenario, design } = baseline();
    const r = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    for (const m of r.metrics) {
      expect(UNIT_LABELS).toContain(m.unit);
      if (m.unit === 'normalized proxy (0-1)') {
        expect(m.value).toBeGreaterThanOrEqual(0);
        expect(m.value).toBeLessThanOrEqual(1);
      }
      expect(m.unit).not.toMatch(/°|celsius|utci|pet|m\/s/i);
    }
  });

  it('excludes building interiors and returns null when sampling there', () => {
    const { scenario, design } = baseline();
    const r = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    expect(sampleLayer(r, 'heatStress', -30, -20)).toBeNull();
    expect(sampleLayer(r, 'heatStress', 10, 10)).not.toBeNull();
  });

  it('raises uncertainty in the low-sun evening preset', () => {
    const { scenario, design } = baseline();
    const day = runSimulation({ scenario, design, presetId: PRESET, hour: 13 });
    const eve = runSimulation({ scenario, design, presetId: 'warm-evening', hour: 18 });
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(eve.layers.uncertainty!)).toBeGreaterThan(mean(day.layers.uncertainty!));
    expect(eve.warnings.join(' ')).toMatch(/Low sun/);
  });

  it('finishes the included scenario well inside the 800 ms target', () => {
    const { scenario, design } = baseline();
    const r = runSimulation({ scenario, design, presetId: PRESET, hour: 15 });
    expect(r.durationMs).toBeLessThan(800);
  });

  it('explains a cell with consistent terms', () => {
    const { scenario, design } = baseline();
    const ctx = buildContext({ scenario, design, presetId: PRESET, hour: 15 });
    const c = computeCell(ctx, 11, 10);
    expect(c.material).toBe('dark_paving');
    expect(c.shade + c.solar / Math.max(ctx.irradiance, 1e-9)).toBeCloseTo(1, 6);
  });
});
