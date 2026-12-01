import { z } from 'zod';
import {
  ConfidenceSchema,
  CriticModeSchema,
  InitiativeLevelSchema,
  type BriefItem,
  type InitiativeLevel,
  MaterialIdSchema,
  RectSchema,
  RiskLevelSchema,
  UnitLabelSchema,
  type Design,
  type Scenario,
  type SimResult,
} from '../schemas';
import { resolveBuildings } from '../scenarios';
import { buildContext, computeCell } from '../simulation/engine';
import { confidenceFromUncertainty } from '../simulation/config';
import { metricEvidenceId, pointEvidenceId } from '../evidence/ledger';

/**
 * The MINIMUM structured state any critic provider receives. No participant code, no free-text
 * notes, no physiological data, no session id. The optional user question is capped at 300 chars.
 */
export const CriticContextSchema = z.object({
  mode: CriticModeSchema,
  scenarioId: z.string().max(80),
  presetLabel: z.string().max(80),
  hour: z.number(),
  sunElevationDeg: z.number(),
  priority: z.string().max(200),
  userQuestion: z.string().max(300).optional(),
  lastHumanAction: z.string().max(300).optional(),
  metrics: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        unit: UnitLabelSchema,
        confidence: ConfidenceSchema,
        baseline: z.number(),
        current: z.number(),
        delta: z.number(),
        increaseIs: z.enum(['gain', 'burden', 'neutral']),
        baselineEvidenceId: z.string(),
        currentEvidenceId: z.string(),
      }),
    )
    .max(40),
  treeRisks: z
    .array(
      z.object({
        treeId: z.string(),
        label: z.string(),
        baselineLevel: RiskLevelSchema.nullable(),
        currentLevel: RiskLevelSchema,
        current: z.number(),
        baselineEvidenceId: z.string().nullable(),
        currentEvidenceId: z.string(),
      }),
    )
    .max(30),
  point: z
    .object({
      x: z.number(),
      z: z.number(),
      material: MaterialIdSchema,
      shade: z.number(),
      solar: z.number(),
      surfaceTemp: z.number(),
      wind: z.number(),
      heatStress: z.number(),
      baselineHeatStress: z.number().nullable(),
      terms: z.object({
        base: z.number(),
        preset: z.number(),
        solar: z.number(),
        surface: z.number(),
        wind: z.number(),
      }),
      shadeBy: z.array(z.string()).max(10),
      coolingBy: z.array(z.string()).max(10),
      uncertaintyReasons: z.array(z.string()).max(8),
      evidenceId: z.string(),
      confidence: ConfidenceSchema,
    })
    .optional(),
  initiative: InitiativeLevelSchema,
  protectedObjectIds: z.array(z.string()).max(60),
  briefIntentions: z
    .array(
      z.object({ id: z.string(), text: z.string().max(400), protected: z.boolean(), evidenceId: z.string() }),
    )
    .max(30),
  warnings: z.array(z.string()).max(10),
  design: z.object({
    trees: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        x: z.number(),
        z: z.number(),
        canopyDiameter: z.number(),
        density: z.number(),
      }),
    ),
    canopies: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        x: z.number(),
        z: z.number(),
        width: z.number(),
        depth: z.number(),
      }),
    ),
    surfaces: z.array(z.object({ id: z.string(), label: z.string(), material: MaterialIdSchema })),
    buildings: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        height: z.number(),
        setback: z.number(),
        editable: z.boolean(),
      }),
    ),
  }),
  zones: z.array(z.object({ id: z.string(), label: z.string(), rect: RectSchema })),
  sun: z.object({ azimuthDeg: z.number(), elevationDeg: z.number() }),
  nextIds: z.object({ tree: z.string(), canopy: z.string() }),
});
export type CriticContext = z.infer<typeof CriticContextSchema>;

export interface BuildCriticContextArgs {
  mode: CriticContext['mode'];
  scenario: Scenario;
  design: Design;
  presetId: string;
  hour: number;
  baseline: SimResult;
  current: SimResult;
  priority: string;
  userQuestion?: string;
  lastHumanAction?: string;
  point?: { x: number; z: number };
  nextIds: { tree: string; canopy: string };
  initiative: InitiativeLevel;
  brief: BriefItem[];
}

export function buildCriticContext(a: BuildCriticContextArgs): CriticContext {
  const preset = a.scenario.presets.find((p) => p.id === a.presetId) ?? a.scenario.presets[0]!;
  const metrics = a.current.metrics.map((m) => {
    const b = a.baseline.metrics.find((x) => x.id === m.id);
    const baseline = b?.value ?? m.value;
    return {
      id: m.id,
      label: m.label,
      unit: m.unit,
      confidence: m.confidence,
      baseline,
      current: m.value,
      delta: m.value - baseline,
      increaseIs: m.increaseIs,
      baselineEvidenceId: metricEvidenceId(a.baseline.inputHash, m.id),
      currentEvidenceId: metricEvidenceId(a.current.inputHash, m.id),
    };
  });
  const treeRisks = a.current.treeRisks.map((r) => ({
    treeId: r.treeId,
    label: r.label,
    baselineLevel: a.baseline.treeRisks.find((x) => x.treeId === r.treeId)?.level ?? null,
    currentLevel: r.level,
    current: r.value,
    baselineEvidenceId: a.baseline.treeRisks.some((x) => x.treeId === r.treeId)
      ? metricEvidenceId(a.baseline.inputHash, `tree_risk.${r.treeId}`)
      : null,
    currentEvidenceId: metricEvidenceId(a.current.inputHash, `tree_risk.${r.treeId}`),
  }));

  let point: CriticContext['point'];
  if (a.point) {
    const ctx = buildContext({ scenario: a.scenario, design: a.design, presetId: a.presetId, hour: a.hour });
    const c = computeCell(ctx, a.point.x, a.point.z);
    const bIdx = (() => {
      const g = a.baseline.grid;
      const i = Math.floor((a.point.x - g.bounds.minX) / g.cellSize);
      const j = Math.floor((a.point.z - g.bounds.minZ) / g.cellSize);
      return j * g.nx + i;
    })();
    const bhs = a.baseline.mask[bIdx] ? (a.baseline.layers.heatStress?.[bIdx] ?? null) : null;
    point = {
      x: a.point.x,
      z: a.point.z,
      material: c.material,
      shade: c.shade,
      solar: c.solar,
      surfaceTemp: c.surfaceTemp,
      wind: c.wind.value,
      heatStress: c.heatStress,
      baselineHeatStress: bhs,
      terms: { base: 0.05, ...c.heatStressTerms },
      shadeBy: c.shadeContributors.filter((s) => s.blocks > 0.05).map((s) => s.id),
      coolingBy: c.coolingBy,
      uncertaintyReasons: c.uncertaintyReasons,
      evidenceId: pointEvidenceId(a.current.inputHash, a.point.x, a.point.z, 'heatStress'),
      confidence: confidenceFromUncertainty(c.uncertainty),
    };
  }

  const label = (id: string) => a.scenario.surfaces.find((s) => s.id === id)?.label ?? id;
  return {
    mode: a.mode,
    scenarioId: a.scenario.id,
    presetLabel: preset.label,
    hour: a.hour,
    sunElevationDeg: a.current.sun.elevationDeg,
    priority: a.priority.slice(0, 200),
    userQuestion: a.userQuestion?.slice(0, 300),
    lastHumanAction: a.lastHumanAction?.slice(0, 300),
    metrics,
    treeRisks,
    point,
    warnings: a.current.warnings.slice(0, 10),
    design: {
      trees: a.design.trees.map(({ id, label, x, z, canopyDiameter, density }) => ({
        id,
        label,
        x,
        z,
        canopyDiameter,
        density,
      })),
      canopies: a.design.canopies.map(({ id, label, x, z, width, depth }) => ({
        id,
        label,
        x,
        z,
        width,
        depth,
      })),
      surfaces: a.design.surfaces.map((s) => ({ id: s.id, label: label(s.id), material: s.material })),
      buildings: resolveBuildings(a.scenario, a.design).map((b) => {
        const p = a.design.buildings.find((x) => x.id === b.id)!;
        return { id: b.id, label: b.label, height: p.height, setback: p.setback, editable: b.editable };
      }),
    },
    zones: a.scenario.zones.map((z) => ({ id: z.id, label: z.label, rect: z.rect })),
    sun: a.current.sun,
    nextIds: a.nextIds,
    initiative: a.initiative,
    protectedObjectIds: [...a.design.protectedIds],
    briefIntentions: a.brief
      .filter((b) => b.kind === 'intention' || b.protected)
      .map((b) => ({ id: b.id, text: b.text, protected: b.protected, evidenceId: `E:brief:${b.id}` })),
  };
}
