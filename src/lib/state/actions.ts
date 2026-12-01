import { DesignActionSchema, type Design, type DesignAction, type Scenario } from '../schemas';
import { rectContains, resolveBuildings } from '../scenarios';

export type ValidationResult = { ok: true; action: DesignAction } | { ok: false; reason: string };

const inRange = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi;

function checkPosition(s: Scenario, d: Design, x: number, z: number, what: string): string | null {
  const b = s.bounds;
  if (!rectContains(b, x, z, -1)) return `${what} must stay at least 1 m inside the site boundary.`;
  for (const bld of resolveBuildings(s, d)) {
    if (rectContains(bld.rect, x, z, 0.5)) return `${what} cannot be placed inside ${bld.label}.`;
  }
  return null;
}

/**
 * Parse an untrusted action (from the UI, a saved file, or an AI response) and check it against
 * the scenario constraints and the current design. Nothing outside this path can change a design.
 */
export function validateAction(s: Scenario, d: Design, raw: unknown): ValidationResult {
  const parsed = DesignActionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'Action does not match the allowed action schema.' };
  const a = parsed.data;
  const c = s.constraints;
  const allIds = new Set([...d.trees.map((t) => t.id), ...d.canopies.map((x) => x.id)]);

  switch (a.type) {
    case 'add_tree': {
      if (allIds.has(a.tree.id)) return { ok: false, reason: `Object id "${a.tree.id}" already exists.` };
      if (d.trees.length >= c.tree.max)
        return { ok: false, reason: `At most ${c.tree.max} trees are allowed.` };
      if (!inRange(a.tree.canopyDiameter, c.tree.canopyDiameter))
        return { ok: false, reason: 'Canopy diameter out of range.' };
      if (!inRange(a.tree.density, c.tree.density))
        return { ok: false, reason: 'Canopy density out of range.' };
      const pos = checkPosition(s, d, a.tree.x, a.tree.z, 'A tree');
      return pos ? { ok: false, reason: pos } : { ok: true, action: a };
    }
    case 'update_tree': {
      const t = d.trees.find((x) => x.id === a.id);
      if (!t) return { ok: false, reason: `No tree with id "${a.id}".` };
      const n = { ...t, ...a.patch };
      if (!inRange(n.canopyDiameter, c.tree.canopyDiameter))
        return { ok: false, reason: 'Canopy diameter out of range.' };
      if (!inRange(n.density, c.tree.density)) return { ok: false, reason: 'Canopy density out of range.' };
      const pos = checkPosition(s, d, n.x, n.z, 'A tree');
      return pos ? { ok: false, reason: pos } : { ok: true, action: a };
    }
    case 'remove_tree':
      return d.trees.some((x) => x.id === a.id)
        ? { ok: true, action: a }
        : { ok: false, reason: `No tree "${a.id}".` };
    case 'add_canopy':
    case 'update_canopy': {
      let n;
      if (a.type === 'add_canopy') {
        if (allIds.has(a.canopy.id))
          return { ok: false, reason: `Object id "${a.canopy.id}" already exists.` };
        if (d.canopies.length >= c.canopy.max)
          return { ok: false, reason: `At most ${c.canopy.max} shade canopies are allowed.` };
        n = a.canopy;
      } else {
        const cur = d.canopies.find((x) => x.id === a.id);
        if (!cur) return { ok: false, reason: `No canopy with id "${a.id}".` };
        n = { ...cur, ...a.patch };
      }
      if (!inRange(n.width, c.canopy.width)) return { ok: false, reason: 'Canopy width out of range.' };
      if (!inRange(n.depth, c.canopy.depth)) return { ok: false, reason: 'Canopy depth out of range.' };
      if (!inRange(n.height, c.canopy.height)) return { ok: false, reason: 'Canopy height out of range.' };
      if (!inRange(n.transmittance, c.canopy.transmittance))
        return { ok: false, reason: 'Transmittance out of range.' };
      if (!inRange(n.rotationDeg, [-360, 360])) return { ok: false, reason: 'Rotation out of range.' };
      const pos = checkPosition(s, d, n.x, n.z, 'A canopy');
      return pos ? { ok: false, reason: pos } : { ok: true, action: a };
    }
    case 'remove_canopy':
      return d.canopies.some((x) => x.id === a.id)
        ? { ok: true, action: a }
        : { ok: false, reason: `No canopy "${a.id}".` };
    case 'set_material':
      return d.surfaces.some((x) => x.id === a.surfaceId)
        ? { ok: true, action: a }
        : { ok: false, reason: `No surface "${a.surfaceId}".` };
    case 'update_building': {
      const def = s.buildings.find((b) => b.id === a.id);
      const cur = d.buildings.find((b) => b.id === a.id);
      if (!def || !cur) return { ok: false, reason: `No building "${a.id}".` };
      if (!def.editable) return { ok: false, reason: `${def.label} is fixed in this scenario.` };
      const n = { ...cur, ...a.patch };
      if (!inRange(n.height, c.building.height))
        return { ok: false, reason: 'Building height out of safe limits.' };
      if (!inRange(n.setback, c.building.setback))
        return { ok: false, reason: 'Setback out of safe limits.' };
      return { ok: true, action: a };
    }
  }
}

/** Pure reducer. Callers must validate first; this never throws on a validated action. */
export function applyAction(d: Design, a: DesignAction, nextId: string): Design {
  const base = { ...d, id: nextId };
  switch (a.type) {
    case 'add_tree':
      return { ...base, trees: [...d.trees, { ...a.tree }] };
    case 'update_tree':
      return { ...base, trees: d.trees.map((t) => (t.id === a.id ? { ...t, ...a.patch } : t)) };
    case 'remove_tree':
      return { ...base, trees: d.trees.filter((t) => t.id !== a.id) };
    case 'add_canopy':
      return { ...base, canopies: [...d.canopies, { ...a.canopy }] };
    case 'update_canopy':
      return { ...base, canopies: d.canopies.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)) };
    case 'remove_canopy':
      return { ...base, canopies: d.canopies.filter((c) => c.id !== a.id) };
    case 'set_material':
      return {
        ...base,
        surfaces: d.surfaces.map((x) => (x.id === a.surfaceId ? { ...x, material: a.material } : x)),
      };
    case 'update_building':
      return { ...base, buildings: d.buildings.map((b) => (b.id === a.id ? { ...b, ...a.patch } : b)) };
  }
}

/** Short human-readable description used in the decision trail and the event log. */
export function describeAction(a: DesignAction, s: Scenario, d: Design): string {
  const name = (id: string) =>
    d.trees.find((t) => t.id === id)?.label ??
    d.canopies.find((c) => c.id === id)?.label ??
    s.surfaces.find((x) => x.id === id)?.label ??
    s.buildings.find((b) => b.id === id)?.label ??
    id;
  const fmt = (o: Record<string, unknown>) =>
    Object.entries(o)
      .map(([k, v]) => `${k} ${typeof v === 'number' ? Math.round(v * 100) / 100 : String(v)}`)
      .join(', ');
  switch (a.type) {
    case 'add_tree':
      return `Add ${a.tree.label} (diameter ${a.tree.canopyDiameter} m, density ${a.tree.density}) at (${a.tree.x.toFixed(1)}, ${a.tree.z.toFixed(1)})`;
    case 'update_tree':
      return `Edit ${name(a.id)}: ${fmt(a.patch)}`;
    case 'remove_tree':
      return `Remove ${name(a.id)}`;
    case 'add_canopy':
      return `Add ${a.canopy.label} (${a.canopy.width} x ${a.canopy.depth} m) at (${a.canopy.x.toFixed(1)}, ${a.canopy.z.toFixed(1)})`;
    case 'update_canopy':
      return `Edit ${name(a.id)}: ${fmt(a.patch)}`;
    case 'remove_canopy':
      return `Remove ${name(a.id)}`;
    case 'set_material':
      return `Change ${name(a.surfaceId)} to ${materialLabel(a.material)}`;
    case 'update_building':
      return `Edit ${name(a.id)}: ${fmt(a.patch)}`;
  }
}

export function actionObjectId(a: DesignAction): string {
  switch (a.type) {
    case 'add_tree':
      return a.tree.id;
    case 'add_canopy':
      return a.canopy.id;
    case 'set_material':
      return a.surfaceId;
    default:
      return a.id;
  }
}

export const MATERIAL_LABELS: Record<string, string> = {
  dark_paving: 'dark paving',
  standard_concrete: 'standard concrete',
  light_permeable: 'light permeable paving',
  planted_ground: 'planted ground',
};
export const materialLabel = (m: string) => MATERIAL_LABELS[m] ?? m;

export function canopyClass(diameter: number): 'Small Canopy' | 'Medium Canopy' | 'Large Canopy' {
  if (diameter < 4.5) return 'Small Canopy';
  if (diameter < 8) return 'Medium Canopy';
  return 'Large Canopy';
}
