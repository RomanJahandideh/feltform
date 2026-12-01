/**
 * Causal Evidence Inspector back end. Everything here is computed from the proxy engine:
 *  - factorDecomposition: the exact additive terms of the documented proxy equation at a point
 *    ("contributed within this proxy model"), before clamping;
 *  - sensitivity: local perturbation results (re-run the engine at the point with one input
 *    changed). These are model sensitivities, not causal effects in the world.
 */
import type { Design, DesignAction, LayerId, Scenario } from '../schemas';
import { applyAction, validateAction } from '../state/actions';
import { buildContext, computeCell, type CellTerms } from './engine';
import { COEFFS, MATERIALS, confidenceFromUncertainty } from './config';
import { GAIN_IF_INCREASE } from './colors';
import { sunwardOffset } from './sun';

export interface Factor {
  id: string;
  label: string;
  /** Signed contribution to the selected proxy, in proxy units. */
  value: number;
  source: 'equation-term';
}

export interface Sensitivity {
  id: string;
  label: string;
  perturbation: string;
  delta: number;
  /** For design perturbations: the action that would produce it (used for the "What if?" preview). */
  action?: DesignAction;
  kind: 'design' | 'time';
}

const layerValue = (c: CellTerms, layer: LayerId): number => {
  switch (layer) {
    case 'shade':
      return c.shade;
    case 'solar':
      return c.solar;
    case 'surfaceTemp':
      return c.surfaceTemp;
    case 'heatStress':
      return c.heatStress;
    case 'wind':
      return c.wind.value;
    case 'treeRisk':
      return c.treeRisk;
    case 'uncertainty':
      return c.uncertainty;
  }
};

export interface PointInspection {
  x: number;
  z: number;
  layer: LayerId;
  open: boolean;
  value: number;
  baselineValue: number | null;
  factors: Factor[];
  clamped: boolean;
  confidence: 'low' | 'medium' | 'high';
  uncertaintyReasons: string[];
  material: string;
  shadeBy: string[];
}

/** Exact additive terms of the selected proxy at a point. */
export function factorDecomposition(
  c: CellTerms,
  layer: LayerId,
  irradiance: number,
  windStrength: number,
): Factor[] {
  const f = (id: string, label: string, value: number): Factor => ({
    id,
    label,
    value,
    source: 'equation-term',
  });
  switch (layer) {
    case 'heatStress':
      return [
        f('base', 'Model base', COEFFS.heatStress.base),
        f('preset', 'Time/weather preset background', c.heatStressTerms.preset),
        f('solar', 'Direct solar exposure', c.heatStressTerms.solar),
        f('surface', 'Surface coefficient (via surface proxy)', c.heatStressTerms.surface),
        f('wind', 'Air movement (obstacle shelter lowers it)', -c.heatStressTerms.wind),
      ];
    case 'surfaceTemp':
      return [
        f('base', 'Model base', COEFFS.surface.base),
        f('absorbed', 'Absorbed direct sun (albedo)', c.absorbedTerm),
        f('storage', 'Stored heat (surface coefficient x preset)', c.storageTerm),
        f('evaporation', 'Evaporation of the ground material', -c.evaporationTerm),
        f('cooling', 'Distance to vegetation (canopy cooling)', -c.coolingTerm),
      ];
    case 'solar':
      return [
        f('sun', 'Sun height at this preset', irradiance),
        ...c.shadeContributors.map((s) => f(`blk-${s.id}`, `Blocked by ${s.id}`, -irradiance * s.blocks)),
      ];
    case 'shade':
      return c.shadeContributors.map((s) => f(`blk-${s.id}`, `Canopy/obstacle shade: ${s.id}`, s.blocks));
    case 'wind':
      return [
        f('open', 'Open-ground exposure of the preset', windStrength),
        f(
          'shelter',
          `Obstacle shelter${c.wind.shelterBy ? ` (${c.wind.shelterBy})` : ''}`,
          -windStrength * c.wind.shelter,
        ),
        f(
          'corner',
          `Corner acceleration${c.wind.cornerBy ? ` (${c.wind.cornerBy})` : ''}`,
          c.wind.cornerBoost,
        ),
      ];
    case 'treeRisk': {
      const m = MATERIALS[c.material as keyof typeof MATERIALS];
      return [
        f('base', 'Model base', COEFFS.treeRisk.base),
        f('solar', 'Direct solar exposure', COEFFS.treeRisk.solar * c.solar),
        f(
          'ground',
          `Surrounding ground storage minus soil support, plus preset (here: ${c.material}, storage ${m.heatStorage})`,
          c.treeRisk - COEFFS.treeRisk.base - COEFFS.treeRisk.solar * c.solar,
        ),
      ];
    }
    case 'uncertainty':
      return [
        f('base', 'Base uncertainty', COEFFS.uncertainty.base),
        ...c.uncertaintyReasons.map((r, i) => f(`u${i}`, r, 0)),
      ];
  }
}

export function inspectPoint(
  scenario: Scenario,
  design: Design,
  baseline: Design | null,
  presetId: string,
  hour: number,
  x: number,
  z: number,
  layer: LayerId,
): PointInspection {
  const ctx = buildContext({ scenario, design, presetId, hour });
  const c = computeCell(ctx, x, z);
  const factors = factorDecomposition(c, layer, ctx.irradiance, ctx.preset.windStrength);
  const raw = factors.reduce((a, b) => a + b.value, 0);
  const value = layerValue(c, layer);
  let baselineValue: number | null = null;
  if (baseline) {
    const bc = computeCell(buildContext({ scenario, design: baseline, presetId, hour }), x, z);
    baselineValue = bc.open ? layerValue(bc, layer) : null;
  }
  return {
    x,
    z,
    layer,
    open: c.open,
    value,
    baselineValue,
    factors,
    clamped: layer !== 'uncertainty' && layer !== 'shade' && Math.abs(raw - value) > 1e-9,
    confidence: confidenceFromUncertainty(c.uncertainty),
    uncertaintyReasons: c.uncertaintyReasons,
    material: c.material,
    shadeBy: c.shadeContributors.filter((s) => s.blocks > 0.05).map((s) => s.id),
  };
}

/**
 * Local sensitivity: re-run the engine at the point with exactly one input perturbed.
 * Design perturbations are real, validated DesignActions so a "What if?" can be previewed.
 */
export function sensitivity(
  scenario: Scenario,
  design: Design,
  presetId: string,
  hour: number,
  x: number,
  z: number,
  layer: LayerId,
  ids: { tree: string; canopy: string },
): Sensitivity[] {
  const base = buildContext({ scenario, design, presetId, hour });
  const c0 = computeCell(base, x, z);
  if (!c0.open) return [];
  const v0 = layerValue(c0, layer);
  const out: Sensitivity[] = [];
  const tryAction = (id: string, label: string, perturbation: string, action: DesignAction) => {
    const v = validateAction(scenario, design, action);
    if (!v.ok) return;
    const d2 = applyAction(design, v.action, 'sens');
    const c = computeCell(buildContext({ scenario, design: d2, presetId, hour }), x, z);
    out.push({ id, label, perturbation, delta: layerValue(c, layer) - v0, action: v.action, kind: 'design' });
  };
  const r1 = (n: number) => Math.round(n * 10) / 10;

  // Centre the canopy toward the sun so that its shadow, not its footprint, lands on the point.
  const off = sunwardOffset(base.sun, 3.4);
  tryAction(
    'canopy',
    'Canopy shade',
    `a 6 x 6 m fabric canopy whose shadow falls here (centred ${Math.hypot(off.dx, off.dz).toFixed(1)} m toward the sun)`,
    {
      type: 'add_canopy',
      canopy: {
        id: ids.canopy,
        label: 'What-if canopy',
        x: r1(x + off.dx),
        z: r1(z + off.dz),
        width: 6,
        depth: 6,
        rotationDeg: 0,
        height: 3.5,
        transmittance: 0.15,
      },
    },
  );

  const surf = [...scenario.surfaces]
    .reverse()
    .find((s) => x >= s.rect.minX && x <= s.rect.maxX && z >= s.rect.minZ && z <= s.rect.maxZ);
  if (surf) {
    const cur = design.surfaces.find((s) => s.id === surf.id)?.material ?? surf.material;
    const alt = cur === 'light_permeable' ? 'dark_paving' : 'light_permeable';
    tryAction('surface', 'Surface coefficient', `${surf.label} changed from ${cur} to ${alt}`, {
      type: 'set_material',
      surfaceId: surf.id,
      material: alt,
    });
  }

  // Distance to vegetation: a medium crown 5 m toward the sun (shade and cooling both act).
  const az = (base.sun.azimuthDeg * Math.PI) / 180;
  tryAction('vegetation', 'Distance to vegetation', 'a medium-canopy tree 5 m toward the sun', {
    type: 'add_tree',
    tree: {
      id: ids.tree,
      label: 'What-if tree',
      x: r1(x + Math.sin(az) * 5),
      z: r1(z - Math.cos(az) * 5),
      canopyDiameter: 6,
      density: 0.7,
      existing: false,
    },
  });

  // Obstacle shelter: a dense crown 6 m upwind.
  const [fx, fz] = base.flow;
  tryAction('shelter', 'Obstacle shelter', 'a dense small crown 6 m upwind', {
    type: 'add_tree',
    tree: {
      id: `${ids.tree}-w`,
      label: 'What-if windbreak',
      x: r1(x - fx * 6),
      z: r1(z - fz * 6),
      canopyDiameter: 4,
      density: 0.9,
      existing: false,
    },
  });

  for (const p of scenario.presets) {
    if (p.id === presetId) continue;
    const c = computeCell(buildContext({ scenario, design, presetId: p.id, hour: p.hour }), x, z);
    out.push({
      id: `time-${p.id}`,
      label: 'Time/weather preset',
      perturbation: `${p.label} instead`,
      delta: layerValue(c, layer) - v0,
      kind: 'time',
    });
  }
  return out;
}

/** The single design perturbation that improves the selected layer most at this point (if any). */
export function minimalCounterfactual(list: Sensitivity[], layer: LayerId): Sensitivity | null {
  const pol = GAIN_IF_INCREASE[layer];
  if (pol === null) return null;
  const good = list.filter(
    (s) => s.kind === 'design' && s.action && (pol ? s.delta > 0.005 : s.delta < -0.005),
  );
  good.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return good[0] ?? null;
}
