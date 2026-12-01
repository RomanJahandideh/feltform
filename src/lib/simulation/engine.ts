/**
 * FeltForm deterministic environmental PROXY engine.
 *
 * Purpose: rapid comparison and causal explanation between design variants. Every output is a
 * normalized proxy or a grid proportion, never a physical quantity. Same input -> same output
 * (no randomness, no clocks in the calculation; only the reported duration varies).
 */
import type {
  Design,
  LayerId,
  MaterialId,
  MetricValue,
  Preset,
  Scenario,
  SimResult,
  TreeRisk,
} from '../schemas';
import { LayerInfo } from '../schemas';
import { rectContains, resolveBuildings, type ResolvedBuilding } from '../scenarios';
import { COEFFS, ENGINE_VERSION, MATERIALS, confidenceFromUncertainty, riskLevel } from './config';
import { sunPosition, sunVector, windVector, type SunPosition } from './sun';

export interface SimInput {
  scenario: Scenario;
  design: Design;
  presetId: string;
  hour: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const RAD = Math.PI / 180;

interface TreeGeo {
  id: string;
  label: string;
  x: number;
  z: number;
  r: number;
  cy: number;
  top: number;
  density: number;
}
interface CanopyGeo {
  id: string;
  x: number;
  z: number;
  hw: number;
  hd: number;
  cos: number;
  sin: number;
  h: number;
  transmittance: number;
}

export interface Ctx {
  scenario: Scenario;
  design: Design;
  preset: Preset;
  hour: number;
  sun: SunPosition;
  s: [number, number, number];
  sunUp: boolean;
  irradiance: number;
  flow: [number, number];
  buildings: ResolvedBuilding[];
  trees: TreeGeo[];
  canopies: CanopyGeo[];
  nx: number;
  nz: number;
  cell: number;
  materialGrid: MaterialId[];
  maskGrid: Uint8Array;
}

export function getPreset(s: Scenario, presetId: string): Preset {
  const p = s.presets.find((x) => x.id === presetId) ?? s.presets[0];
  if (!p) throw new Error('Scenario has no presets');
  return p;
}

export function buildContext(input: SimInput): Ctx {
  const { scenario, design } = input;
  const preset = getPreset(scenario, input.presetId);
  const hour = Math.min(preset.hourRange[1], Math.max(preset.hourRange[0], input.hour));
  const sun = sunPosition(scenario.latitudeDeg, preset.dayOfYear, hour);
  const sunUp = sun.elevationDeg > 0.5;
  // Direct-sun intensity rises with the sine of the elevation; full at ~65 degrees.
  const irradiance = sunUp
    ? clamp01(Math.sin(sun.elevationDeg * RAD) / Math.sin(COEFFS.fullSunElevationDeg * RAD))
    : 0;
  const nx = scenario.gridResolution;
  const nz = scenario.gridResolution;
  const b = scenario.bounds;
  const cell = (b.maxX - b.minX) / nx;
  const buildings = resolveBuildings(scenario, design);

  const trees: TreeGeo[] = design.trees.map((t) => {
    const r = t.canopyDiameter / 2;
    const cy = COEFFS.tree.trunkHeight + r;
    return { id: t.id, label: t.label, x: t.x, z: t.z, r, cy, top: cy + r, density: t.density };
  });
  const canopies: CanopyGeo[] = design.canopies.map((c) => ({
    id: c.id,
    x: c.x,
    z: c.z,
    hw: c.width / 2,
    hd: c.depth / 2,
    cos: Math.cos(c.rotationDeg * RAD),
    sin: Math.sin(c.rotationDeg * RAD),
    h: c.height,
    transmittance: c.transmittance,
  }));

  // Material per cell: default, then each scenario surface rectangle in order (later wins).
  const materialGrid: MaterialId[] = new Array(nx * nz).fill(scenario.defaultMaterial);
  const maskGrid = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = b.minX + (i + 0.5) * cell;
      const z = b.minZ + (j + 0.5) * cell;
      const k = j * nx + i;
      for (const sf of scenario.surfaces) {
        if (rectContains(sf.rect, x, z)) {
          materialGrid[k] = design.surfaces.find((d) => d.id === sf.id)?.material ?? sf.material;
        }
      }
      maskGrid[k] = buildings.some((bl) => rectContains(bl.rect, x, z)) ? 0 : 1;
    }
  }

  return {
    scenario,
    design,
    preset,
    hour,
    sun,
    s: sunVector(sun),
    sunUp,
    irradiance,
    flow: windVector(preset.windFromDeg),
    buildings,
    trees,
    canopies,
    nx,
    nz,
    cell,
    materialGrid,
    maskGrid,
  };
}

/** Slab test: does a ray from o along d hit the axis-aligned box? */
function rayHitsBox(o: [number, number, number], d: [number, number, number], b: ResolvedBuilding): boolean {
  const lo = [b.rect.minX, 0, b.rect.minZ];
  const hi = [b.rect.maxX, b.height, b.rect.maxZ];
  let tmin = 0;
  let tmax = Infinity;
  for (let a = 0; a < 3; a++) {
    const oa = o[a]!;
    const da = d[a]!;
    if (Math.abs(da) < 1e-9) {
      if (oa < lo[a]! || oa > hi[a]!) return false;
    } else {
      let t1 = (lo[a]! - oa) / da;
      let t2 = (hi[a]! - oa) / da;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return tmax > 0;
}

/** Length of the ray segment inside a crown sphere (0 if it misses). */
function chordThroughSphere(o: [number, number, number], d: [number, number, number], t: TreeGeo): number {
  const ox = o[0] - t.x;
  const oy = o[1] - t.cy;
  const oz = o[2] - t.z;
  const bq = ox * d[0] + oy * d[1] + oz * d[2];
  const c = ox * ox + oy * oy + oz * oz - t.r * t.r;
  const disc = bq * bq - c;
  if (disc <= 0) return 0;
  const sq = Math.sqrt(disc);
  const t1 = -bq - sq;
  const t2 = -bq + sq;
  if (t2 <= 0) return 0;
  return t2 - Math.max(t1, 0);
}

export interface ShadeContributor {
  id: string;
  kind: 'building' | 'tree' | 'canopy';
  /** Fraction of the remaining sun this object blocks on its own (0..1). */
  blocks: number;
}

/**
 * Direct-sun transmission from point (x, y0, z) toward the sun. Opaque buildings block fully;
 * crowns attenuate with chord length and density; fabric canopies pass their transmittance.
 */
export function sunTransmission(
  ctx: Ctx,
  x: number,
  y0: number,
  z: number,
  excludeTreeId?: string,
): { T: number; contributors: ShadeContributor[] } {
  if (!ctx.sunUp) return { T: 0, contributors: [] };
  const o: [number, number, number] = [x, y0, z];
  const d = ctx.s;
  const contributors: ShadeContributor[] = [];
  let T = 1;
  for (const b of ctx.buildings) {
    if (rayHitsBox(o, d, b)) {
      contributors.push({ id: b.id, kind: 'building', blocks: 1 });
      T = 0;
    }
  }
  for (const t of ctx.trees) {
    if (t.id === excludeTreeId) continue;
    const chord = chordThroughSphere(o, d, t);
    if (chord > 0) {
      const tr = Math.exp((-COEFFS.tree.attenuationK * t.density * chord) / (2 * t.r));
      contributors.push({ id: t.id, kind: 'tree', blocks: 1 - tr });
      T *= tr;
    }
  }
  for (const c of ctx.canopies) {
    if (d[1] <= 0 || c.h <= y0) continue;
    const tt = (c.h - y0) / d[1];
    const dx = x + d[0] * tt - c.x;
    const dz = z + d[2] * tt - c.z;
    // Inverse of world = centre + R(theta) * local; see CanopyMesh for the matching rendering.
    const u = dx * c.cos + dz * c.sin;
    const v = -dx * c.sin + dz * c.cos;
    if (Math.abs(u) <= c.hw && Math.abs(v) <= c.hd) {
      contributors.push({ id: c.id, kind: 'canopy', blocks: 1 - c.transmittance });
      T *= c.transmittance;
    }
  }
  return { T, contributors };
}

export interface WindTerms {
  value: number;
  shelter: number;
  shelterBy: string | null;
  cornerBoost: number;
  cornerBy: string | null;
  tallBuildingInfluence: boolean;
}

/**
 * Wind-exposure HEURISTIC. Open-ground exposure from the preset, reduced in the lee of obstacles
 * (linear decay over a wake length) and raised in a narrow band beside building corners.
 * It ignores turbulence, channelling between buildings, gust factors and vertical profiles.
 */
export function windAt(ctx: Ctx, x: number, z: number): WindTerms {
  const [fx, fz] = ctx.flow;
  const nxv = -fz;
  const nzv = fx;
  const pf = x * fx + z * fz;
  const pn = x * nxv + z * nzv;
  let shelter = 0;
  let shelterBy: string | null = null;
  let boost = 0;
  let cornerBy: string | null = null;
  let tall = false;
  const calibratedMax = ctx.scenario.constraints.calibrated.buildingHeightMax;

  for (const b of ctx.buildings) {
    const cs = [
      [b.rect.minX, b.rect.minZ],
      [b.rect.maxX, b.rect.minZ],
      [b.rect.minX, b.rect.maxZ],
      [b.rect.maxX, b.rect.maxZ],
    ] as const;
    let fmin = Infinity,
      fmax = -Infinity,
      nmin = Infinity,
      nmax = -Infinity;
    for (const [cx, cz] of cs) {
      const f = cx * fx + cz * fz;
      const n = cx * nxv + cz * nzv;
      fmin = Math.min(fmin, f);
      fmax = Math.max(fmax, f);
      nmin = Math.min(nmin, n);
      nmax = Math.max(nmax, n);
    }
    const H = b.height;
    if (pn >= nmin && pn <= nmax && pf > fmax) {
      const dist = pf - fmax;
      const s = COEFFS.building.shelterStrength * Math.max(0, 1 - dist / (COEFFS.building.wakeFactor * H));
      if (s > shelter) {
        shelter = s;
        shelterBy = b.id;
      }
      if (s > 0 && H > calibratedMax) tall = true;
    }
    const ld = pn < nmin ? nmin - pn : pn > nmax ? pn - nmax : 0;
    const band = COEFFS.building.cornerBandFactor * H;
    if (ld > 0 && ld < band && pf >= fmin - 0.5 * H && pf <= fmax + H) {
      const bst = COEFFS.building.cornerBoost * (1 - ld / band);
      if (bst > boost) {
        boost = bst;
        cornerBy = b.id;
      }
      if (H > calibratedMax) tall = true;
    }
  }
  for (const t of ctx.trees) {
    const tf = t.x * fx + t.z * fz;
    const tn = t.x * nxv + t.z * nzv;
    if (Math.abs(pn - tn) < t.r && pf > tf) {
      const dist = Math.max(0, pf - tf - t.r);
      const s =
        COEFFS.tree.shelterStrength * t.density * Math.max(0, 1 - dist / (COEFFS.tree.wakeFactor * t.top));
      if (s > shelter) {
        shelter = s;
        shelterBy = t.id;
      }
    }
  }
  const value = clamp01(ctx.preset.windStrength * (1 - shelter) + boost);
  return { value, shelter, shelterBy, cornerBoost: boost, cornerBy, tallBuildingInfluence: tall };
}

/** Evapotranspiration-like cooling from nearby crowns, capped. */
export function canopyCoolingAt(ctx: Ctx, x: number, z: number): { value: number; by: string[] } {
  let v = 0;
  const by: string[] = [];
  for (const t of ctx.trees) {
    const dist = Math.hypot(x - t.x, z - t.z);
    const f = Math.max(0, 1 - dist / (t.r + COEFFS.tree.coolingReach));
    if (f > 0) {
      v += COEFFS.tree.coolingStrength * t.density * f;
      by.push(t.id);
    }
  }
  return { value: Math.min(COEFFS.tree.coolingCap, v), by };
}

function cellIndexAt(ctx: Ctx, x: number, z: number): number {
  const b = ctx.scenario.bounds;
  const i = Math.min(ctx.nx - 1, Math.max(0, Math.floor((x - b.minX) / ctx.cell)));
  const j = Math.min(ctx.nz - 1, Math.max(0, Math.floor((z - b.minZ) / ctx.cell)));
  return j * ctx.nx + i;
}

/** Mean heat storage and permeability of the ground around a cell (tree rooting context). */
function neighbourhood(ctx: Ctx, k: number): { storage: number; permeability: number } {
  const i0 = k % ctx.nx;
  const j0 = Math.floor(k / ctx.nx);
  const R = COEFFS.treeRisk.neighbourhoodRadiusCells;
  let s = 0,
    p = 0,
    n = 0;
  for (let j = j0 - R; j <= j0 + R; j++) {
    for (let i = i0 - R; i <= i0 + R; i++) {
      if (i < 0 || j < 0 || i >= ctx.nx || j >= ctx.nz) continue;
      const kk = j * ctx.nx + i;
      if (!ctx.maskGrid[kk]) continue;
      const m = MATERIALS[ctx.materialGrid[kk]!];
      s += m.heatStorage;
      p += m.permeability;
      n++;
    }
  }
  return n ? { storage: s / n, permeability: p / n } : { storage: 0, permeability: 0 };
}

export interface CellTerms {
  x: number;
  z: number;
  open: boolean;
  material: MaterialId;
  shade: number;
  solar: number;
  shadeContributors: ShadeContributor[];
  absorbedTerm: number;
  storageTerm: number;
  evaporationTerm: number;
  coolingTerm: number;
  coolingBy: string[];
  surfaceTemp: number;
  wind: WindTerms;
  heatStress: number;
  heatStressTerms: { preset: number; solar: number; surface: number; wind: number };
  treeRisk: number;
  uncertainty: number;
  uncertaintyReasons: string[];
}

/** All proxy terms for one ground point. Used by the grid and by the "Explain" critic mode. */
export function computeCell(ctx: Ctx, x: number, z: number): CellTerms {
  const k = cellIndexAt(ctx, x, z);
  const open = ctx.maskGrid[k] === 1;
  const material = ctx.materialGrid[k]!;
  const m = MATERIALS[material];
  const pr = ctx.preset;

  const { T, contributors } = sunTransmission(ctx, x, COEFFS.rayOriginY, z);
  // Shade = share of direct sun blocked. Solar exposure = what is left, scaled by sun height.
  const shade = ctx.sunUp ? 1 - T : 0;
  const solar = T * ctx.irradiance;

  // Surface-temperature proxy: absorbed sun + stored heat - evaporation - nearby crown cooling.
  const cooling = canopyCoolingAt(ctx, x, z);
  const absorbedTerm = COEFFS.surface.absorbed * solar * (1 - m.albedo);
  const storageTerm = COEFFS.surface.storage * m.heatStorage * pr.heatLoad;
  const evaporationTerm = COEFFS.surface.evaporation * m.evaporation;
  const surfaceTemp = clamp01(
    COEFFS.surface.base + absorbedTerm + storageTerm - evaporationTerm - cooling.value,
  );

  const wind = windAt(ctx, x, z);

  // Human heat-stress proxy: weather background + sun on the body + warm ground - air movement.
  const hsTerms = {
    preset: COEFFS.heatStress.preset * pr.baseHeat,
    solar: COEFFS.heatStress.solar * solar,
    surface: COEFFS.heatStress.surface * surfaceTemp,
    wind: COEFFS.heatStress.wind * wind.value,
  };
  const heatStress = clamp01(
    COEFFS.heatStress.base + hsTerms.preset + hsTerms.solar + hsTerms.surface - hsTerms.wind,
  );

  // Tree heat-stress risk (planting-condition proxy): sun + hot, sealed surroundings - soil support.
  const nb = neighbourhood(ctx, k);
  const treeRisk = clamp01(
    COEFFS.treeRisk.base +
      COEFFS.treeRisk.solar * solar +
      COEFFS.treeRisk.surroundingStorage * nb.storage * pr.heatLoad -
      COEFFS.treeRisk.permeability * nb.permeability +
      COEFFS.treeRisk.preset * pr.baseHeat,
  );

  // Uncertainty heuristic: where simplified effects overlap or assumptions are stretched.
  const U = COEFFS.uncertainty;
  let u = U.base;
  const reasons: string[] = [];
  const partialShaders = contributors.filter((c) => c.blocks > 0.05).length;
  if (partialShaders >= 2) {
    u += U.overlappingShade;
    reasons.push('several simplified shading effects overlap');
  }
  if (shade > 0.2 && cooling.value > 0.02) {
    u += U.shadeAndCooling;
    reasons.push('shade and canopy cooling are combined additively');
  }
  if (wind.cornerBoost > 0) {
    u += U.cornerWind;
    reasons.push('corner wind acceleration is a coarse heuristic');
  }
  if (ctx.sun.elevationDeg < ctx.scenario.constraints.calibrated.sunElevationMin) {
    u += U.lowSun;
    reasons.push('low sun angle is outside the calibrated demonstration range');
  }
  const tallShade = contributors.some(
    (c) =>
      c.kind === 'building' &&
      (ctx.buildings.find((b) => b.id === c.id)?.height ?? 0) >
        ctx.scenario.constraints.calibrated.buildingHeightMax,
  );
  if (tallShade || wind.tallBuildingInfluence) {
    u += U.outsideCalibratedHeight;
    reasons.push('a building taller than the calibrated range influences this point');
  }
  const b = ctx.scenario.bounds;
  const edgeDist = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
  if (edgeDist < U.edgeDistance) {
    u += U.edge;
    reasons.push('surroundings beyond the site boundary are unknown');
  }

  return {
    x,
    z,
    open,
    material,
    shade,
    solar,
    shadeContributors: contributors,
    absorbedTerm,
    storageTerm,
    evaporationTerm,
    coolingTerm: cooling.value,
    coolingBy: cooling.by,
    surfaceTemp,
    wind,
    heatStress,
    heatStressTerms: hsTerms,
    treeRisk,
    uncertainty: clamp01(u),
    uncertaintyReasons: reasons,
  };
}

/** Per-tree risk at the crown (self-shading excluded) with the ground context at its base. */
export function treeRisks(ctx: Ctx, uncertaintyLayer: number[]): TreeRisk[] {
  return ctx.trees.map((t) => {
    const { T } = sunTransmission(ctx, t.x, t.cy + t.r * 0.6, t.z, t.id);
    const solar = T * ctx.irradiance;
    const k = cellIndexAt(ctx, t.x, t.z);
    const nb = neighbourhood(ctx, k);
    const v = clamp01(
      COEFFS.treeRisk.base +
        COEFFS.treeRisk.solar * solar +
        COEFFS.treeRisk.surroundingStorage * nb.storage * ctx.preset.heatLoad -
        COEFFS.treeRisk.permeability * nb.permeability +
        COEFFS.treeRisk.preset * ctx.preset.baseHeat,
    );
    return {
      treeId: t.id,
      label: t.label,
      value: v,
      level: riskLevel(v),
      confidence: confidenceFromUncertainty(uncertaintyLayer[k] ?? 0.5),
    };
  });
}

/** Stable 32-bit FNV-1a hash of the calculation input, hex encoded. */
export function hashInput(input: SimInput): string {
  const { design } = input;
  const payload = JSON.stringify({
    v: ENGINE_VERSION,
    s: input.scenario.id,
    p: input.presetId,
    h: Math.round(input.hour * 1000) / 1000,
    t: design.trees,
    c: design.canopies,
    m: design.surfaces,
    b: design.buildings,
  });
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const METRIC_KINDS = [
  { key: 'shade_cover', label: 'Shade coverage', unit: '%', increaseIs: 'gain' },
  {
    key: 'heat_stress',
    label: 'Human heat-stress proxy',
    unit: 'normalized proxy (0-1)',
    increaseIs: 'burden',
  },
  {
    key: 'surface_temp',
    label: 'Surface-temperature proxy',
    unit: 'normalized proxy (0-1)',
    increaseIs: 'burden',
  },
  { key: 'wind', label: 'Wind-exposure heuristic', unit: 'normalized proxy (0-1)', increaseIs: 'neutral' },
] as const;

export const UNSUPPORTED_INTERPRETATIONS = [
  'Values are not temperatures: no degrees Celsius can be read from any layer.',
  'The heat-stress proxy is not UTCI or PET and does not predict thermal comfort.',
  'The wind layer is a heuristic, not CFD, and cannot assess pedestrian wind safety.',
  'Tree risk is a planting-condition proxy, not a horticultural or arboricultural assessment.',
  'Nothing here measures fairness, health, safety or overall design quality.',
];

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function runSimulation(input: SimInput): SimResult {
  const t0 = now();
  const ctx = buildContext(input);
  const { nx, nz, cell } = ctx;
  const b = ctx.scenario.bounds;
  const N = nx * nz;
  const layers: Record<LayerId, number[]> = {
    shade: new Array(N).fill(0),
    solar: new Array(N).fill(0),
    surfaceTemp: new Array(N).fill(0),
    heatStress: new Array(N).fill(0),
    wind: new Array(N).fill(0),
    treeRisk: new Array(N).fill(0),
    uncertainty: new Array(N).fill(0),
  };
  const mask = Array.from(ctx.maskGrid);

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (!ctx.maskGrid[k]) continue;
      const c = computeCell(ctx, b.minX + (i + 0.5) * cell, b.minZ + (j + 0.5) * cell);
      layers.shade[k] = c.shade;
      layers.solar[k] = c.solar;
      layers.surfaceTemp[k] = c.surfaceTemp;
      layers.heatStress[k] = c.heatStress;
      layers.wind[k] = c.wind.value;
      layers.treeRisk[k] = c.treeRisk;
      layers.uncertainty[k] = c.uncertainty;
    }
  }

  const metrics: MetricValue[] = [];
  for (const zone of ctx.scenario.zones) {
    let n = 0,
      shaded = 0,
      hs = 0,
      st = 0,
      w = 0,
      u = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (!ctx.maskGrid[k]) continue;
        if (!rectContains(zone.rect, b.minX + (i + 0.5) * cell, b.minZ + (j + 0.5) * cell)) continue;
        n++;
        if (layers.shade[k]! >= COEFFS.shadedThreshold) shaded++;
        hs += layers.heatStress[k]!;
        st += layers.surfaceTemp[k]!;
        w += layers.wind[k]!;
        u += layers.uncertainty[k]!;
      }
    }
    if (!n) continue;
    const conf = confidenceFromUncertainty(u / n);
    const values: Record<string, number> = {
      shade_cover: (100 * shaded) / n,
      heat_stress: hs / n,
      surface_temp: st / n,
      wind: w / n,
    };
    for (const mk of METRIC_KINDS) {
      metrics.push({
        id: `${mk.key}.${zone.id}`,
        label: `${mk.label}, ${zone.label.toLowerCase()}`,
        value: values[mk.key]!,
        unit: mk.unit,
        confidence: conf,
        zoneId: zone.id,
        increaseIs: mk.increaseIs,
      });
    }
  }

  const risks = treeRisks(ctx, layers.uncertainty);
  if (risks.length) {
    const mean = risks.reduce((a, r) => a + r.value, 0) / risks.length;
    metrics.push({
      id: 'tree_risk.mean',
      label: 'Mean tree heat-stress risk proxy',
      value: mean,
      unit: 'normalized proxy (0-1)',
      confidence: 'medium',
      level: riskLevel(mean),
      increaseIs: 'burden',
    });
    metrics.push({
      id: 'tree_risk.high_count',
      label: 'Trees at high illustrative risk',
      value: risks.filter((r) => r.level === 'high').length,
      unit: 'comparative index',
      confidence: 'medium',
      increaseIs: 'burden',
    });
  }

  const warnings: string[] = [];
  if (!ctx.sunUp) warnings.push('The simplified sun is below the horizon: direct-sun layers are zero.');
  else if (ctx.sun.elevationDeg < ctx.scenario.constraints.calibrated.sunElevationMin)
    warnings.push(
      `Low sun (${ctx.sun.elevationDeg.toFixed(1)} degrees): long-shadow geometry is outside the calibrated demonstration range.`,
    );
  for (const bl of ctx.buildings) {
    if (bl.height > ctx.scenario.constraints.calibrated.buildingHeightMax)
      warnings.push(
        `${bl.label} is taller than the calibrated demonstration range; uncertainty is raised nearby.`,
      );
  }

  return {
    inputHash: hashInput(input),
    engineVersion: ENGINE_VERSION,
    grid: { nx, nz, bounds: { ...b }, cellSize: cell },
    sun: { azimuthDeg: ctx.sun.azimuthDeg, elevationDeg: ctx.sun.elevationDeg },
    windToDeg: (ctx.preset.windFromDeg + 180) % 360,
    mask,
    layers,
    metrics,
    treeRisks: risks,
    durationMs: Math.max(0, now() - t0),
    warnings,
    unsupportedInterpretations: UNSUPPORTED_INTERPRETATIONS,
  };
}

/** Value of a layer at a plan point (nearest cell). Returns null inside buildings. */
export function sampleLayer(r: SimResult, layer: LayerId, x: number, z: number): number | null {
  const { nx, nz, bounds, cellSize } = r.grid;
  const i = Math.floor((x - bounds.minX) / cellSize);
  const j = Math.floor((z - bounds.minZ) / cellSize);
  if (i < 0 || j < 0 || i >= nx || j >= nz) return null;
  const k = j * nx + i;
  if (!r.mask[k]) return null;
  return r.layers[layer]?.[k] ?? null;
}

export function layerUnit(layer: LayerId) {
  return LayerInfo[layer].unit;
}
