/**
 * Which edited objects plausibly produced the difference at a plan point?
 *
 * A GEOMETRIC heuristic, labelled as such in the UI: an object is linked to a point if, in either
 * design version, it shades the point, cools ground near it, shelters or accelerates wind there,
 * or changes the ground material there. It is not a causal decomposition of the proxy values.
 */
import type { Design, Scenario, TrailEntry } from '../schemas';
import { rectContains } from '../scenarios';
import { buildContext, canopyCoolingAt, sunTransmission, windAt } from './engine';
import { COEFFS } from './config';

export interface Attribution {
  objectId: string;
  label: string;
  change: 'added' | 'removed' | 'changed';
  reasons: string[];
  lastAction: string | null;
  actor: string | null;
}

function changedObjects(a: Design, b: Design) {
  const out: Array<{ id: string; label: string; change: Attribution['change'] }> = [];
  const diff = <T extends { id: string; label?: string }>(xs: T[], ys: T[]) => {
    for (const y of ys) {
      const x = xs.find((v) => v.id === y.id);
      if (!x) out.push({ id: y.id, label: y.label ?? y.id, change: 'added' });
      else if (JSON.stringify(x) !== JSON.stringify(y))
        out.push({ id: y.id, label: y.label ?? y.id, change: 'changed' });
    }
    for (const x of xs)
      if (!ys.some((v) => v.id === x.id)) out.push({ id: x.id, label: x.label ?? x.id, change: 'removed' });
  };
  diff(a.trees, b.trees);
  diff(a.canopies, b.canopies);
  diff(a.surfaces, b.surfaces);
  diff(a.buildings, b.buildings);
  return out;
}

export function attributePoint(
  scenario: Scenario,
  comparison: Design,
  current: Design,
  trail: TrailEntry[],
  presetId: string,
  hour: number,
  x: number,
  z: number,
): Attribution[] {
  const ctxs = [comparison, current].map((design) => buildContext({ scenario, design, presetId, hour }));
  const result: Attribution[] = [];
  for (const obj of changedObjects(comparison, current)) {
    const reasons = new Set<string>();
    for (const ctx of ctxs) {
      if (sunTransmission(ctx, x, COEFFS.rayOriginY, z).contributors.some((c) => c.id === obj.id))
        reasons.add('shades this point');
      if (canopyCoolingAt(ctx, x, z).by.includes(obj.id)) reasons.add('cools ground near this point');
      const w = windAt(ctx, x, z);
      if (w.shelterBy === obj.id) reasons.add('shelters this point from wind');
      if (w.cornerBy === obj.id) reasons.add('adds corner wind exposure here');
    }
    const surf = scenario.surfaces.find((s) => s.id === obj.id);
    if (surf && rectContains(surf.rect, x, z)) reasons.add('changes the ground material here');
    // Only geometric links are reported; untraceable influences are left out rather than guessed.
    if (!reasons.size) continue;
    const label =
      scenario.surfaces.find((s) => s.id === obj.id)?.label ??
      scenario.buildings.find((b) => b.id === obj.id)?.label ??
      obj.label;
    const last = [...trail]
      .reverse()
      .find(
        (e) =>
          e.objectIds.includes(obj.id) && e.action && e.decision !== 'previewed' && e.decision !== 'rejected',
      );
    result.push({
      objectId: obj.id,
      label,
      change: obj.change,
      reasons: [...reasons],
      lastAction: last?.summary ?? null,
      actor: last ? `${last.actor} (${last.decision})` : null,
    });
  }
  return result;
}
