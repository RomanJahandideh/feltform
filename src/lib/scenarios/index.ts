import { ScenarioSchema, type Building, type Design, type Rect, type Scenario } from '../schemas';

export const SCENARIO_PATH = 'scenarios/north-campus-commons.json';

/** Validate any unknown JSON as a Scenario. Throws a readable error. */
export function parseScenario(raw: unknown): Scenario {
  const parsed = ScenarioSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Scenario file is invalid at "${first?.path.join('.') ?? '?'}": ${first?.message ?? 'unknown'}`,
    );
  }
  return parsed.data;
}

export async function loadScenario(baseUrl: string, fetchImpl: typeof fetch = fetch): Promise<Scenario> {
  const res = await fetchImpl(`${baseUrl}${SCENARIO_PATH}`);
  if (!res.ok) throw new Error(`Could not load scenario (HTTP ${res.status}).`);
  return parseScenario(await res.json());
}

/** The baseline design is exactly the scenario's initial objects. */
export function designFromScenario(s: Scenario): Design {
  return {
    id: s.baselineDesignId,
    trees: s.trees.map((t) => ({ ...t })),
    canopies: s.canopies.map((c) => ({ ...c })),
    surfaces: s.surfaces.map((x) => ({ id: x.id, material: x.material })),
    buildings: s.buildings.map((b) => ({ id: b.id, height: b.height, setback: b.setback })),
    protectedIds: [],
  };
}

/** Footprint after applying the setback to the configured edge. */
export function effectiveFootprint(b: Pick<Building, 'footprint' | 'setbackEdge'>, setback: number): Rect {
  const f = { ...b.footprint };
  switch (b.setbackEdge) {
    case 'west':
      f.minX += setback;
      break;
    case 'east':
      f.maxX -= setback;
      break;
    case 'north':
      f.minZ += setback;
      break;
    case 'south':
      f.maxZ -= setback;
      break;
  }
  return f;
}

export interface ResolvedBuilding {
  id: string;
  label: string;
  rect: Rect;
  height: number;
  editable: boolean;
}

/** Combine the static scenario building definitions with the current design parameters. */
export function resolveBuildings(s: Scenario, d: Design): ResolvedBuilding[] {
  return s.buildings.map((b) => {
    const p = d.buildings.find((x) => x.id === b.id) ?? { height: b.height, setback: b.setback };
    return {
      id: b.id,
      label: b.label,
      rect: effectiveFootprint(b, p.setback),
      height: p.height,
      editable: b.editable,
    };
  });
}

export function rectContains(r: Rect, x: number, z: number, margin = 0): boolean {
  return x >= r.minX - margin && x <= r.maxX + margin && z >= r.minZ - margin && z <= r.maxZ + margin;
}

export function rectCenter(r: Rect): { x: number; z: number } {
  return { x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 };
}

/**
 * Near-transfer variant for the study: the same model with mirrored geometry (x -> -x) and mirrored
 * wind directions. The sun is NOT mirrored, so shadows now fall on different objects: the layout
 * relationships differ while the physics stays identical.
 */
export function mirrorScenario(s: Scenario): Scenario {
  const mr = (r: Rect): Rect => ({ minX: -r.maxX, maxX: -r.minX, minZ: r.minZ, maxZ: r.maxZ });
  const edge = { west: 'east', east: 'west', north: 'north', south: 'south' } as const;
  return {
    ...s,
    id: `${s.id}-mirrored`,
    name: `${s.name} (mirrored transfer variant)`,
    version: `${s.version}-mirrored`,
    bounds: mr(s.bounds),
    presets: s.presets.map((p) => ({ ...p, windFromDeg: (360 - p.windFromDeg) % 360 })),
    buildings: s.buildings.map((b) => ({
      ...b,
      footprint: mr(b.footprint),
      setbackEdge: edge[b.setbackEdge],
    })),
    trees: s.trees.map((t) => ({ ...t, x: -t.x })),
    canopies: s.canopies.map((c) => ({ ...c, x: -c.x, rotationDeg: -c.rotationDeg })),
    surfaces: s.surfaces.map((x) => ({ ...x, rect: mr(x.rect) })),
    zones: s.zones.map((z) => ({ ...z, rect: mr(z.rect) })),
  };
}
