import { z } from 'zod';
import { DesignActionSchema } from './design';
import { RectSchema } from './scenario';

/* ---------------- Evidence ledger ---------------- */

export const SpatialReferenceSchema = z.union([
  z.object({ kind: z.literal('zone'), zoneId: z.string(), rect: RectSchema }),
  z.object({ kind: z.literal('point'), x: z.number(), z: z.number() }),
  z.object({ kind: z.literal('object'), objectId: z.string() }),
  z.object({ kind: z.literal('site'), rect: RectSchema }),
]);
export type SpatialReference = z.infer<typeof SpatialReferenceSchema>;

export const EvidenceRecordSchema = z.object({
  id: z.string(),
  claimType: z.enum(['observed', 'derived', 'interpretation', 'unsupported']),
  metricId: z.string().optional(),
  sourceType: z.enum([
    'builtin-proxy',
    'imported-reference',
    'user-priority',
    'design-rule',
    'ai-interpretation',
  ]),
  sourceId: z.string(),
  engineName: z.string().optional(),
  engineVersion: z.string().optional(),
  inputHash: z.string().optional(),
  scenarioVersion: z.string(),
  spatialExtent: SpatialReferenceSchema.optional(),
  timePreset: z.string().optional(),
  assumptions: z.array(z.string()),
  confidence: z.enum(['low', 'medium', 'high', 'not-applicable']),
  validityRange: z.string().optional(),
  value: z.union([z.number(), z.string()]).optional(),
  unitOrProxyLabel: z.string().optional(),
  createdAtSessionMs: z.number(),
  /** For imported data: retained provenance. */
  provenance: z.record(z.string(), z.string()).optional(),
});
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;

/* ---------------- AI initiative ---------------- */

export const INITIATIVE_LEVELS = [
  'off',
  'explain',
  'question-first',
  'suggest-on-request',
  'model-led-study',
] as const;
export const InitiativeLevelSchema = z.enum(INITIATIVE_LEVELS);
export type InitiativeLevel = z.infer<typeof InitiativeLevelSchema>;

/* ---------------- Stakeholders and deliberation ---------------- */

export const StakeholderPrioritySchema = z.object({
  stakeholderId: z.string().max(64),
  label: z.string().min(1).max(80),
  enteredBy: z.string().max(80),
  /** Declared weights in [-1, 1] keyed by metric kind (heat_stress, shade_cover, surface_temp, wind, tree_risk). */
  metricWeights: z.record(z.string(), z.number().min(-1).max(1)),
  /** Declared importance in [0, 1] keyed by zone id. */
  zoneWeights: z.record(z.string(), z.number().min(0).max(1)),
  notes: z.string().max(500).optional(),
  provenance: z.literal('user-entered'),
});
export type StakeholderPriority = z.infer<typeof StakeholderPrioritySchema>;

export const DeliberationRecordSchema = z.object({
  id: z.string(),
  relatedEvidenceIds: z.array(z.string()).max(20),
  stakeholderIds: z.array(z.string()).max(20),
  zoneId: z.string().optional(),
  status: z.enum(['agreement', 'unresolved', 'deferred']),
  note: z.string().max(1000),
  decidedBy: z.string().max(80),
  createdAtSessionMs: z.number(),
});
export type DeliberationRecord = z.infer<typeof DeliberationRecordSchema>;

/* ---------------- Design brief and constraints ---------------- */

export const BriefItemSchema = z.object({
  id: z.string(),
  kind: z.enum(['intention', 'numeric', 'rule']),
  text: z.string().min(1).max(400),
  protected: z.boolean(),
  sourceRef: z.string().max(300).optional(),
  sourceDate: z.string().max(40).optional(),
  sourceAuthor: z.string().max(80).optional(),
  zoneId: z.string().optional(),
  status: z.enum(['verified', 'user-entered', 'outdated', 'unresolved']),
  /** Only numeric items with explicit logic are machine-checkable. */
  check: z.object({ metricId: z.string(), op: z.enum(['<=', '>=']), value: z.number() }).optional(),
});
export type BriefItem = z.infer<typeof BriefItemSchema>;

/* ---------------- Imported reference data ---------------- */

export const ReferenceDatasetSchema = z.object({
  format: z.literal('feltform-reference-grid'),
  formatVersion: z.literal(1),
  metadata: z.object({
    filename: z.string().max(200),
    sourceTool: z.string().max(120),
    timestamp: z.string().max(60),
    units: z.string().max(60),
    spatialResolution: z.string().max(60),
    crsLabel: z.string().max(200),
    provenanceNotes: z.string().max(1000),
    /** True for the bundled format fixture. Its values mean nothing and validation scores are hidden. */
    syntheticExample: z.boolean().default(false),
    scenarioId: z.string(),
    presetId: z.string().optional(),
  }),
  grid: z.object({
    nx: z.number().int().min(2).max(512),
    nz: z.number().int().min(2).max(512),
    bounds: RectSchema,
  }),
  layers: z
    .array(
      z.object({
        id: z.string().max(60),
        label: z.string().max(120),
        unit: z.string().max(60),
        /** Which built-in proxy layer this reference is meant to be compared with, if any. */
        comparableProxyLayer: z
          .enum(['shade', 'solar', 'surfaceTemp', 'heatStress', 'wind', 'treeRisk'])
          .optional(),
        /** Row-major (z rows, x columns); null = missing. */
        values: z.array(z.number().nullable()),
      }),
    )
    .min(1)
    .max(12),
});
export type ReferenceDataset = z.infer<typeof ReferenceDatasetSchema>;

/* ---------------- Replay ---------------- */

export const ReplaySnapshotSchema = z.object({
  eventIndex: z.number().int(),
  designStateHash: z.string(),
  activeEvidenceIds: z.array(z.string()),
  initiativeLevel: InitiativeLevelSchema,
  visibleMode: z.string(),
});
export type ReplaySnapshot = z.infer<typeof ReplaySnapshotSchema>;

export const ModelLedWeightsSchema = z.record(z.string(), z.number().min(0).max(1));

export const PredictionSchema = z.object({
  id: z.string(),
  metricId: z.string(),
  expected: z.enum(['increase', 'decrease', 'no change']),
  confidence: z.number().int().min(1).max(5),
  createdAtSessionMs: z.number(),
  designId: z.string(),
  outcome: z.enum(['increase', 'decrease', 'no change']).nullable(),
});
export type Prediction = z.infer<typeof PredictionSchema>;

export { DesignActionSchema };
