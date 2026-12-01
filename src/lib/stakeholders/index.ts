/**
 * Stakeholder lenses. Weights are DECLARED by users, never inferred, and are never combined across
 * roles: there is no total, ranking of people, or fairness value anywhere in this module.
 * "This view exposes trade-offs; it does not calculate fairness."
 */
import type { StakeholderPriority } from '../schemas';
import type { CriticContext } from '../critic/context';

export const NO_FAIRNESS_NOTE = 'This view exposes trade-offs; it does not calculate fairness.';
export const USER_ENTERED_NOTE = 'Priorities were entered by users and may not represent real communities.';

/** Metric kinds a role can weight. Positive weight = this role wants the metric to go up. */
export const WEIGHTABLE = [
  { key: 'heat_stress', label: 'Heat-stress proxy' },
  { key: 'shade_cover', label: 'Shade coverage' },
  { key: 'surface_temp', label: 'Surface-temperature proxy' },
  { key: 'wind', label: 'Wind-exposure heuristic' },
  { key: 'tree_risk', label: 'Tree heat-stress risk' },
] as const;

const role = (
  stakeholderId: string,
  label: string,
  metricWeights: Record<string, number>,
  zoneWeights: Record<string, number>,
  notes: string,
): StakeholderPriority => ({
  stakeholderId,
  label,
  enteredBy: 'Example role (edit or delete)',
  metricWeights,
  zoneWeights,
  notes,
  provenance: 'user-entered',
});

/** Editable EXAMPLES only. They are placeholders for people to replace, not models of real groups. */
export function exampleStakeholders(): StakeholderPriority[] {
  return [
    role(
      'designer',
      'Designer',
      { heat_stress: -0.6, shade_cover: 0.4, tree_risk: -0.4 },
      { site: 1, seating: 0.6 },
      'Example.',
    ),
    role(
      'visitor',
      'Plaza visitor',
      { heat_stress: -1, shade_cover: 0.6 },
      { seating: 1, route: 0.7 },
      'Example.',
    ),
    role(
      'event',
      'Event organizer',
      { heat_stress: -0.5, shade_cover: -0.3, wind: -0.3 },
      { 'south-forecourt': 1, seating: 0.5 },
      'Example: wants open, unobstructed forecourt.',
    ),
    role(
      'maintenance',
      'Landscape maintenance team',
      { tree_risk: -0.8, surface_temp: -0.3 },
      { site: 1 },
      'Example.',
    ),
    role(
      'ecology',
      'Tree / ecology advocate',
      { tree_risk: -1, surface_temp: -0.4 },
      { site: 1, 'south-forecourt': 0.6 },
      'Example.',
    ),
    role(
      'mobility',
      'Accessible-mobility user',
      { heat_stress: -0.8, wind: -0.5 },
      { route: 1, seating: 0.6 },
      'Example.',
    ),
  ];
}

export interface LensCell {
  stakeholderId: string;
  zoneId: string;
  /** Declared-weight-scaled change for this role in this zone (no cross-role aggregation). */
  weightedChange: number;
  direction: 'gain' | 'burden' | 'neutral';
  contributions: Array<{ metricId: string; delta: number; weight: number }>;
  evidenceIds: string[];
}

const EPS = 0.004;

/** For each role and zone: the declared-weighted change between comparison point and current design. */
export function lensMatrix(
  roles: StakeholderPriority[],
  ctx: Pick<CriticContext, 'metrics' | 'zones'>,
): LensCell[] {
  const cells: LensCell[] = [];
  for (const r of roles) {
    for (const z of ctx.zones) {
      const zw = r.zoneWeights[z.id] ?? 0;
      if (!zw) continue;
      const contributions: LensCell['contributions'] = [];
      const evidenceIds: string[] = [];
      let sum = 0;
      for (const [kind, w] of Object.entries(r.metricWeights)) {
        if (!w) continue;
        const id = kind === 'tree_risk' ? (z.id === 'site' ? 'tree_risk.mean' : null) : `${kind}.${z.id}`;
        if (!id) continue;
        const m = ctx.metrics.find((x) => x.id === id);
        if (!m) continue;
        const delta = m.unit === '%' ? m.delta / 100 : m.delta;
        contributions.push({ metricId: id, delta, weight: w });
        evidenceIds.push(m.baselineEvidenceId, m.currentEvidenceId);
        sum += w * delta;
      }
      const weightedChange = zw * sum;
      cells.push({
        stakeholderId: r.stakeholderId,
        zoneId: z.id,
        weightedChange,
        direction: weightedChange > EPS ? 'gain' : weightedChange < -EPS ? 'burden' : 'neutral',
        contributions,
        evidenceIds: [...new Set(evidenceIds)],
      });
    }
  }
  return cells;
}

/** Zones where at least one role gains and another role carries a burden. */
export function conflictZones(
  cells: LensCell[],
): Array<{ zoneId: string; gainers: string[]; burdened: string[] }> {
  const zones = [...new Set(cells.map((c) => c.zoneId))];
  return zones
    .map((zoneId) => ({
      zoneId,
      gainers: cells.filter((c) => c.zoneId === zoneId && c.direction === 'gain').map((c) => c.stakeholderId),
      burdened: cells
        .filter((c) => c.zoneId === zoneId && c.direction === 'burden')
        .map((c) => c.stakeholderId),
    }))
    .filter((z) => z.gainers.length && z.burdened.length);
}
