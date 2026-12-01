/**
 * Professional data exchange. Files only: there is no live Rhino/Grasshopper connection.
 * Object IDs are stable through every round trip. Plan coordinates are local metres.
 * GeoJSON uses [x, y] with y = north = -z, and carries a FeltForm CRS label because local
 * coordinates are not WGS84 (RFC 7946 consumers should treat them as a local engineering CRS).
 */
import { z } from 'zod';
import {
  CanopySchema,
  MaterialIdSchema,
  RectSchema,
  TreeSchema,
  type Design,
  type Rect,
  type Scenario,
  type SimResult,
} from '../schemas';
import { designFromScenario } from '../scenarios';
import { csvField } from '../export';
import { applyAction, validateAction } from '../state/actions';

export const EXCHANGE_FORMAT = 'feltform-exchange';

export const ExchangeDocSchema = z.object({
  format: z.literal(EXCHANGE_FORMAT),
  formatVersion: z.literal(1),
  scenarioId: z.string(),
  scenarioVersion: z.string(),
  crsLabel: z.string(),
  units: z.literal('m'),
  axes: z.string(),
  objects: z.object({
    buildings: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        footprint: RectSchema,
        height: z.number(),
        setback: z.number(),
        editable: z.boolean(),
        aiEditable: z.boolean(),
      }),
    ),
    trees: z.array(TreeSchema.extend({ aiEditable: z.boolean().default(true) })),
    canopies: z.array(CanopySchema.extend({ aiEditable: z.boolean().default(true) })),
    surfaces: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        rect: RectSchema,
        material: MaterialIdSchema,
        aiEditable: z.boolean(),
      }),
    ),
    zones: z.array(z.object({ id: z.string(), label: z.string(), kind: z.string(), rect: RectSchema })),
  }),
});
export type ExchangeDoc = z.infer<typeof ExchangeDocSchema>;

export interface ImportReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  info: string[];
}

export function toFeltformJson(s: Scenario, d: Design): ExchangeDoc {
  const prot = new Set(d.protectedIds);
  return {
    format: EXCHANGE_FORMAT,
    formatVersion: 1,
    scenarioId: s.id,
    scenarioVersion: s.version,
    crsLabel: s.coordinateSystem,
    units: 'm',
    axes: 'x east, z south, y up (plan origin at plaza centre)',
    objects: {
      buildings: s.buildings.map((b) => {
        const p = d.buildings.find((x) => x.id === b.id)!;
        return {
          id: b.id,
          label: b.label,
          footprint: b.footprint,
          height: p.height,
          setback: p.setback,
          editable: b.editable,
          aiEditable: !prot.has(b.id),
        };
      }),
      trees: d.trees.map((t) => ({ ...t, aiEditable: !prot.has(t.id) })),
      canopies: d.canopies.map((c) => ({ ...c, aiEditable: !prot.has(c.id) })),
      surfaces: s.surfaces.map((x) => ({
        id: x.id,
        label: x.label,
        rect: x.rect,
        material: d.surfaces.find((m) => m.id === x.id)?.material ?? x.material,
        aiEditable: !prot.has(x.id),
      })),
      zones: s.zones.map((zn) => ({ id: zn.id, label: zn.label, kind: zn.kind, rect: zn.rect })),
    },
  };
}

/**
 * Rebuild a design from exchange objects through the same validated actions as the UI, so
 * imported geometry obeys every constraint. Returns a report even on success.
 */
function designFromObjects(
  s: Scenario,
  objs: {
    trees: z.infer<typeof TreeSchema>[];
    canopies: z.infer<typeof CanopySchema>[];
    materials: Record<string, string>;
    buildings: Record<string, { height?: number; setback?: number }>;
    protectedIds: string[];
  },
  report: ImportReport,
): Design | null {
  const base = designFromScenario(s);
  let d: Design = { ...base, trees: [], canopies: [] };
  const step = (action: Parameters<typeof validateAction>[2], what: string) => {
    const v = validateAction(s, d, action);
    if (!v.ok) report.errors.push(`${what}: ${v.reason}`);
    else d = applyAction(d, v.action, d.id);
  };
  for (const t of objs.trees) step({ type: 'add_tree', tree: t }, `Tree ${t.id}`);
  for (const c of objs.canopies) step({ type: 'add_canopy', canopy: c }, `Canopy ${c.id}`);
  for (const [id, m] of Object.entries(objs.materials)) {
    if (!s.surfaces.some((x) => x.id === id)) {
      report.warnings.push(`Surface "${id}" is not part of this scenario and was ignored.`);
      continue;
    }
    const parsed = MaterialIdSchema.safeParse(m);
    if (!parsed.success) report.errors.push(`Surface ${id}: unsupported material "${m}".`);
    else step({ type: 'set_material', surfaceId: id, material: parsed.data }, `Surface ${id}`);
  }
  for (const [id, p] of Object.entries(objs.buildings)) {
    const def = s.buildings.find((b) => b.id === id);
    if (!def) {
      report.warnings.push(`Building "${id}" is not part of this scenario and was ignored.`);
      continue;
    }
    const cur = base.buildings.find((b) => b.id === id)!;
    const patch: { height?: number; setback?: number } = {};
    if (p.height !== undefined && p.height !== cur.height) patch.height = p.height;
    if (p.setback !== undefined && p.setback !== cur.setback) patch.setback = p.setback;
    if (Object.keys(patch).length) step({ type: 'update_building', id, patch }, `Building ${id}`);
  }
  d = {
    ...d,
    protectedIds: objs.protectedIds.filter((id) =>
      [...d.trees, ...d.canopies, ...s.surfaces, ...s.buildings].some((o) => o.id === id),
    ),
  };
  report.info.push(
    `${d.trees.length} trees, ${d.canopies.length} canopies, ${Object.keys(objs.materials).length} surfaces read.`,
  );
  report.ok = report.errors.length === 0;
  return report.ok ? d : null;
}

export function fromFeltformJson(text: string, s: Scenario): { design: Design | null; report: ImportReport } {
  const report: ImportReport = { ok: false, errors: [], warnings: [], info: [] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    report.errors.push('The file is not valid JSON.');
    return { design: null, report };
  }
  const p = ExchangeDocSchema.safeParse(json);
  if (!p.success) {
    for (const i of p.error.issues.slice(0, 6))
      report.errors.push(`${i.path.join('.') || '(root)'}: ${i.message}`);
    return { design: null, report };
  }
  const doc = p.data;
  if (doc.scenarioId !== s.id) report.errors.push(`File is for scenario "${doc.scenarioId}", not "${s.id}".`);
  if (doc.scenarioVersion !== s.version)
    report.warnings.push(`Scenario version ${doc.scenarioVersion} differs from ${s.version}.`);
  for (const b of doc.objects.buildings) {
    const def = s.buildings.find((x) => x.id === b.id);
    if (def && JSON.stringify(def.footprint) !== JSON.stringify(b.footprint))
      report.warnings.push(
        `Building ${b.id}: footprint differs from the scenario; only height and setback are imported.`,
      );
  }
  if (report.errors.length) return { design: null, report };
  const prot = [
    ...doc.objects.trees.filter((t) => !t.aiEditable).map((t) => t.id),
    ...doc.objects.canopies.filter((c) => !c.aiEditable).map((c) => c.id),
    ...doc.objects.surfaces.filter((x) => !x.aiEditable).map((x) => x.id),
    ...doc.objects.buildings.filter((b) => !b.aiEditable).map((b) => b.id),
  ];
  const design = designFromObjects(
    s,
    {
      trees: doc.objects.trees.map(({ aiEditable: _a, ...t }) => t),
      canopies: doc.objects.canopies.map(({ aiEditable: _a, ...c }) => c),
      materials: Object.fromEntries(doc.objects.surfaces.map((x) => [x.id, x.material])),
      buildings: Object.fromEntries(
        doc.objects.buildings.map((b) => [b.id, { height: b.height, setback: b.setback }]),
      ),
      protectedIds: prot,
    },
    report,
  );
  return { design, report };
}

/* ---------------- GeoJSON ---------------- */

type Pos = [number, number];
const toPos = (x: number, zz: number): Pos => [round(x), round(-zz)];
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Counter-clockwise exterior ring (RFC 7946) in [x, north] space. */
function rectRing(r: Rect): Pos[] {
  return [
    toPos(r.minX, r.maxZ),
    toPos(r.maxX, r.maxZ),
    toPos(r.maxX, r.minZ),
    toPos(r.minX, r.minZ),
    toPos(r.minX, r.maxZ),
  ];
}

function canopyRing(c: { x: number; z: number; width: number; depth: number; rotationDeg: number }): Pos[] {
  const t = (c.rotationDeg * Math.PI) / 180;
  const pts: Array<[number, number]> = [
    [-c.width / 2, c.depth / 2],
    [c.width / 2, c.depth / 2],
    [c.width / 2, -c.depth / 2],
    [-c.width / 2, -c.depth / 2],
  ];
  const ring = pts.map(([u, v]) =>
    toPos(c.x + u * Math.cos(t) - v * Math.sin(t), c.z + u * Math.sin(t) + v * Math.cos(t)),
  );
  return [...ring, ring[0]!];
}

export function toGeoJSON(s: Scenario, d: Design) {
  const prot = new Set(d.protectedIds);
  const feat = (geometry: object, properties: Record<string, unknown>) => ({
    type: 'Feature',
    geometry,
    properties,
  });
  const features = [
    ...s.buildings.map((b) => {
      const p = d.buildings.find((x) => x.id === b.id)!;
      return feat(
        { type: 'Polygon', coordinates: [rectRing(b.footprint)] },
        {
          feltformId: b.id,
          kind: 'building',
          label: b.label,
          height: p.height,
          setback: p.setback,
          setbackEdge: b.setbackEdge,
          aiEditable: !prot.has(b.id),
        },
      );
    }),
    ...s.zones.map((zn) =>
      feat(
        { type: 'Polygon', coordinates: [rectRing(zn.rect)] },
        { feltformId: zn.id, kind: 'zone', zoneKind: zn.kind, label: zn.label },
      ),
    ),
    ...s.surfaces.map((x) =>
      feat(
        { type: 'Polygon', coordinates: [rectRing(x.rect)] },
        {
          feltformId: x.id,
          kind: 'surface',
          label: x.label,
          material: d.surfaces.find((m) => m.id === x.id)?.material ?? x.material,
          aiEditable: !prot.has(x.id),
        },
      ),
    ),
    ...d.trees.map((t) =>
      feat(
        { type: 'Point', coordinates: toPos(t.x, t.z) },
        {
          feltformId: t.id,
          kind: 'tree',
          label: t.label,
          canopyDiameter: t.canopyDiameter,
          density: t.density,
          existing: t.existing,
          aiEditable: !prot.has(t.id),
        },
      ),
    ),
    ...d.canopies.map((c) =>
      feat(
        { type: 'Polygon', coordinates: [canopyRing(c)] },
        {
          feltformId: c.id,
          kind: 'canopy',
          label: c.label,
          centerX: c.x,
          centerZ: c.z,
          width: c.width,
          depth: c.depth,
          rotationDeg: c.rotationDeg,
          height: c.height,
          transmittance: c.transmittance,
          aiEditable: !prot.has(c.id),
        },
      ),
    ),
  ];
  return {
    type: 'FeatureCollection',
    feltform: {
      format: 'feltform-geojson',
      formatVersion: 1,
      scenarioId: s.id,
      scenarioVersion: s.version,
      crsLabel: s.coordinateSystem,
      units: 'm',
      axisNote: 'Coordinates are [x east, y north] in local plan metres; FeltForm z (south) = -y. Not WGS84.',
    },
    features,
  };
}

const FeatureSchema = z.object({
  type: z.literal('Feature'),
  geometry: z.object({ type: z.string(), coordinates: z.unknown() }).nullable(),
  properties: z.record(z.string(), z.unknown()).nullable(),
});
const FCSchema = z.object({
  type: z.literal('FeatureCollection'),
  feltform: z.object({ scenarioId: z.string(), units: z.string().optional() }).passthrough().optional(),
  features: z.array(z.unknown()),
});

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function fromGeoJSON(text: string, s: Scenario): { design: Design | null; report: ImportReport } {
  const report: ImportReport = { ok: false, errors: [], warnings: [], info: [] };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    report.errors.push('The file is not valid JSON.');
    return { design: null, report };
  }
  const fc = FCSchema.safeParse(json);
  if (!fc.success) {
    report.errors.push('Expected a GeoJSON FeatureCollection.');
    return { design: null, report };
  }
  if (!fc.data.feltform)
    report.warnings.push('No FeltForm metadata: coordinates are assumed to be local plan metres [x, north].');
  else if (fc.data.feltform.scenarioId !== s.id)
    report.errors.push(`File is for scenario "${fc.data.feltform.scenarioId}".`);
  if (fc.data.feltform?.units && fc.data.feltform.units !== 'm')
    report.errors.push(`Units "${fc.data.feltform.units}" are not supported; use metres.`);

  const trees: z.infer<typeof TreeSchema>[] = [];
  const canopies: z.infer<typeof CanopySchema>[] = [];
  const materials: Record<string, string> = {};
  const buildings: Record<string, { height?: number; setback?: number }> = {};
  const protectedIds: string[] = [];

  fc.data.features.forEach((raw, i) => {
    const f = FeatureSchema.safeParse(raw);
    if (!f.success) {
      report.errors.push(`Feature ${i}: not a valid GeoJSON Feature.`);
      return;
    }
    const p = f.data.properties ?? {};
    const id = typeof p.feltformId === 'string' ? p.feltformId : null;
    const kind = p.kind;
    const g = f.data.geometry;
    const where = `Feature ${i}${id ? ` (${id})` : ''}`;
    if (!id) {
      report.errors.push(`${where}: missing "feltformId" property; stable IDs are required.`);
      return;
    }
    if (!g) {
      report.errors.push(`${where}: has no geometry.`);
      return;
    }
    if (p.aiEditable === false) protectedIds.push(id);
    if (kind === 'tree') {
      if (g.type !== 'Point') {
        report.errors.push(`${where}: ${g.type} geometry is not supported for trees; use Point.`);
        return;
      }
      const c = g.coordinates as unknown[];
      const x = num(c?.[0]);
      const y = num(c?.[1]);
      if (x === undefined || y === undefined) {
        report.errors.push(`${where}: Point coordinates must be two numbers.`);
        return;
      }
      trees.push({
        id,
        label: typeof p.label === 'string' ? p.label : id,
        x,
        z: -y,
        canopyDiameter: num(p.canopyDiameter) ?? 4,
        density: num(p.density) ?? 0.6,
        existing: p.existing === true,
      });
    } else if (kind === 'canopy') {
      if (g.type !== 'Polygon') {
        report.errors.push(`${where}: ${g.type} geometry is not supported for canopies; use Polygon.`);
        return;
      }
      const cx = num(p.centerX);
      const cz = num(p.centerZ);
      const width = num(p.width);
      const depth = num(p.depth);
      if (cx === undefined || cz === undefined || width === undefined || depth === undefined) {
        report.errors.push(
          `${where}: canopy needs centerX, centerZ, width and depth properties (free polygons are not supported).`,
        );
        return;
      }
      canopies.push({
        id,
        label: typeof p.label === 'string' ? p.label : id,
        x: cx,
        z: cz,
        width,
        depth,
        rotationDeg: num(p.rotationDeg) ?? 0,
        height: num(p.height) ?? 3.5,
        transmittance: num(p.transmittance) ?? 0.15,
      });
    } else if (kind === 'surface') {
      if (typeof p.material === 'string') materials[id] = p.material;
    } else if (kind === 'building') {
      buildings[id] = { height: num(p.height), setback: num(p.setback) };
    } else if (kind === 'zone') {
      report.info.push(`${where}: analysis zone read for reference (zones are fixed by the scenario).`);
    } else {
      report.errors.push(
        `${where}: unsupported kind "${String(kind)}". Supported: tree, canopy, surface, building, zone.`,
      );
    }
  });
  if (report.errors.length) return { design: null, report };
  const design = designFromObjects(s, { trees, canopies, materials, buildings, protectedIds }, report);
  return { design, report };
}

export function zoneMetricsCsv(s: Scenario, r: SimResult, presetLabel: string): string {
  const header = [
    'scenario',
    'scenario_version',
    'preset',
    'engine_version',
    'input_hash',
    'metric_id',
    'label',
    'zone',
    'value',
    'unit',
    'confidence',
  ];
  const rows = r.metrics.map((m) =>
    [
      s.id,
      s.version,
      presetLabel,
      r.engineVersion,
      r.inputHash,
      m.id,
      m.label,
      m.zoneId ?? '',
      Math.round(m.value * 10000) / 10000,
      m.unit,
      m.confidence,
    ]
      .map(csvField)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}
