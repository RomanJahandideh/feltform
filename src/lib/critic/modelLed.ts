/**
 * Condition C: model-led assistance BASELINE (study only). Generates up to three alternatives from
 * a fixed candidate set, scores them with an explicit, visible weighted objective, and recommends
 * the highest-scoring one. It never applies anything; the participant accepts or rejects.
 * It exists to be compared against question-first reflection, not as the preferred interface.
 */
import type { Design, DesignAction, Scenario, SimResult } from '../schemas';
import { applyAction, describeAction, validateAction } from '../state/actions';
import type { SimInput } from '../simulation/engine';
import { checkAiAction, policyFor } from './initiative';
import { sunPosition, sunwardOffset } from '../simulation/sun';

export const DEFAULT_WEIGHTS: Record<string, number> = {
  'heat_stress.seating': 0.4,
  'shade_cover.seating': 0.2,
  'heat_stress.site': 0.2,
  'tree_risk.mean': 0.2,
};

export const UNSUPPORTED_CONSIDERATIONS = [
  'Cost, construction and maintenance',
  'How people actually use the space (events, circulation, accessibility needs)',
  'Real microclimate, comfort and safety (the score uses uncalibrated proxies)',
  "Aesthetics, character and the designer's intentions",
  'Anything not in the weights above',
];

export interface Alternative {
  id: string;
  label: string;
  action: DesignAction;
  score: number;
  /** Per-metric normalized improvement used in the score (positive = better under the objective). */
  terms: Array<{ metricId: string; weight: number; improvement: number }>;
  worsens: Array<{ metricId: string; label: string; delta: number }>;
  result: SimResult;
}

const BURDEN_UP = (id: string) => !id.startsWith('shade_cover');

function candidates(
  s: Scenario,
  d: Design,
  presetId: string,
  hour: number,
  nextTree: string,
  nextCanopy: string,
): DesignAction[] {
  const seat = s.zones.find((z) => z.kind === 'seating')!.rect;
  const p = s.presets.find((x) => x.id === presetId) ?? s.presets[0]!;
  const off = sunwardOffset(sunPosition(s.latitudeDeg, p.dayOfYear, hour), 3.4, 6);
  const cx = Math.round(((seat.minX + seat.maxX) / 2 + off.dx) * 10) / 10;
  const cz = Math.round(((seat.minZ + seat.maxZ) / 2 + off.dz) * 10) / 10;
  const list: DesignAction[] = [
    {
      type: 'add_canopy',
      canopy: {
        id: nextCanopy,
        label: 'Model-led canopy',
        x: cx,
        z: cz,
        width: 10,
        depth: 8,
        rotationDeg: 0,
        height: 3.5,
        transmittance: 0.1,
      },
    },
    {
      type: 'add_tree',
      tree: {
        id: nextTree,
        label: 'Model-led tree',
        x: cx - 6,
        z: cz + 4,
        canopyDiameter: 9,
        density: 0.8,
        existing: false,
      },
    },
  ];
  for (const sf of s.surfaces) {
    const cur = d.surfaces.find((x) => x.id === sf.id)?.material;
    if (cur === 'dark_paving')
      list.push({ type: 'set_material', surfaceId: sf.id, material: 'light_permeable' });
  }
  const studio = s.buildings.find((b) => b.editable);
  if (studio) list.push({ type: 'update_building', id: studio.id, patch: { height: 24 } });
  return list;
}

export interface ModelLedOutput {
  objective: string;
  weights: Record<string, number>;
  constraints: string[];
  unsupported: string[];
  alternatives: Alternative[];
  recommendedId: string | null;
  removed: string[];
}

export async function generateAlternatives(
  s: Scenario,
  d: Design,
  presetId: string,
  hour: number,
  current: SimResult,
  weights: Record<string, number>,
  run: (input: SimInput) => Promise<SimResult>,
  ids: { tree: string; canopy: string },
): Promise<ModelLedOutput> {
  const policy = policyFor('model-led-study', d.protectedIds);
  const removed: string[] = [];
  const valid: DesignAction[] = [];
  for (const a of candidates(s, d, presetId, hour, ids.tree, ids.canopy)) {
    const p = checkAiAction(policy, a);
    if (!p.ok) {
      removed.push(p.reason);
      continue;
    }
    const v = validateAction(s, d, a);
    if (v.ok) valid.push(v.action);
    else removed.push(v.reason);
  }
  const before = new Map(current.metrics.map((m) => [m.id, m.value]));
  const scored: Alternative[] = [];
  for (const [i, a] of valid.entries()) {
    const nd = applyAction(d, a, `ml-${i}`);
    const r = await run({ scenario: s, design: nd, presetId, hour });
    const terms = Object.entries(weights).map(([metricId, weight]) => {
      const m = r.metrics.find((x) => x.id === metricId);
      const b = before.get(metricId) ?? 0;
      const scale = m?.unit === '%' ? 100 : 1;
      const raw = ((m?.value ?? b) - b) / scale;
      return { metricId, weight, improvement: BURDEN_UP(metricId) ? -raw : raw };
    });
    const worsens = r.metrics
      .filter((m) => {
        const delta = m.value - (before.get(m.id) ?? m.value);
        const big = m.unit === '%' ? Math.abs(delta) >= 1 : Math.abs(delta) >= 0.01;
        return big && m.increaseIs !== 'neutral' && (m.increaseIs === 'burden' ? delta > 0 : delta < 0);
      })
      .map((m) => ({ metricId: m.id, label: m.label, delta: m.value - (before.get(m.id) ?? m.value) }));
    scored.push({
      id: `alt-${i + 1}`,
      label: describeAction(a, s, d),
      action: a,
      score: terms.reduce((acc, t) => acc + t.weight * t.improvement, 0),
      terms,
      worsens,
      result: r,
    });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const top = scored.slice(0, 3);
  return {
    objective:
      'Score = sum over metrics of weight x normalized improvement (decrease for burden proxies, increase for shade coverage).',
    weights,
    constraints: [
      'Scenario editing limits (tree, canopy, building height and setback ranges)',
      'No placement inside buildings or outside the site',
      `Protected (human-only) objects never changed: ${d.protectedIds.length ? d.protectedIds.join(', ') : 'none set'}`,
      'One change per alternative, from a fixed candidate set',
    ],
    unsupported: UNSUPPORTED_CONSIDERATIONS,
    alternatives: top,
    recommendedId: top[0]?.id ?? null,
    removed,
  };
}
