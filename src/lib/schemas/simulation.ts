import { z } from 'zod';
import { RectSchema } from './scenario';

export const LAYER_IDS = [
  'shade',
  'solar',
  'surfaceTemp',
  'heatStress',
  'wind',
  'treeRisk',
  'uncertainty',
] as const;
export const LayerIdSchema = z.enum(LAYER_IDS);
export type LayerId = z.infer<typeof LayerIdSchema>;

/**
 * The only unit labels FeltForm may attach to a value. There are deliberately no physical units
 * (no degrees Celsius, UTCI, PET or metres per second): the engine does not compute them.
 */
export const UNIT_LABELS = ['%', 'normalized proxy (0-1)', 'comparative index', 'illustrative risk'] as const;
export const UnitLabelSchema = z.enum(UNIT_LABELS);
export type UnitLabel = z.infer<typeof UnitLabelSchema>;

export const ConfidenceSchema = z.enum(['low', 'medium', 'high']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const RiskLevelSchema = z.enum(['low', 'medium', 'high']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const LayerInfo: Record<
  LayerId,
  { label: string; proxyLabel: string; unit: UnitLabel; higherIs: string }
> = {
  shade: {
    label: 'Shade coverage',
    proxyLabel: 'Shade fraction proxy',
    unit: 'normalized proxy (0-1)',
    higherIs: 'more shade',
  },
  solar: {
    label: 'Direct solar exposure',
    proxyLabel: 'Direct solar-exposure proxy',
    unit: 'normalized proxy (0-1)',
    higherIs: 'more direct sun',
  },
  surfaceTemp: {
    label: 'Surface temperature',
    proxyLabel: 'Surface-temperature proxy (not degrees)',
    unit: 'normalized proxy (0-1)',
    higherIs: 'warmer surface (relative)',
  },
  heatStress: {
    label: 'Human heat stress',
    proxyLabel: 'Human heat-stress proxy (not UTCI/PET)',
    unit: 'normalized proxy (0-1)',
    higherIs: 'more heat stress (relative)',
  },
  wind: {
    label: 'Wind exposure',
    proxyLabel: 'Wind-exposure heuristic (not CFD, not a speed)',
    unit: 'normalized proxy (0-1)',
    higherIs: 'more exposed',
  },
  treeRisk: {
    label: 'Tree heat-stress risk',
    proxyLabel: 'Tree heat-stress risk proxy (planting condition)',
    unit: 'normalized proxy (0-1)',
    higherIs: 'harsher for a tree',
  },
  uncertainty: {
    label: 'Uncertainty',
    proxyLabel: 'Model uncertainty heuristic',
    unit: 'normalized proxy (0-1)',
    higherIs: 'less trustworthy',
  },
};

export const MetricValueSchema = z.object({
  id: z.string(),
  label: z.string(),
  value: z.number(),
  unit: UnitLabelSchema,
  confidence: ConfidenceSchema,
  zoneId: z.string().optional(),
  /** For risk metrics, the low / medium / high illustrative band. */
  level: RiskLevelSchema.optional(),
  /** Which direction counts as a burden when this metric goes up. */
  increaseIs: z.enum(['gain', 'burden', 'neutral']),
});
export type MetricValue = z.infer<typeof MetricValueSchema>;

export const TreeRiskSchema = z.object({
  treeId: z.string(),
  label: z.string(),
  value: z.number(),
  level: RiskLevelSchema,
  confidence: ConfidenceSchema,
});
export type TreeRisk = z.infer<typeof TreeRiskSchema>;

export const SimResultSchema = z.object({
  inputHash: z.string(),
  engineVersion: z.string(),
  grid: z.object({ nx: z.number().int(), nz: z.number().int(), bounds: RectSchema, cellSize: z.number() }),
  sun: z.object({ azimuthDeg: z.number(), elevationDeg: z.number() }),
  windToDeg: z.number(),
  /** 1 = open ground, 0 = inside a building footprint (excluded from aggregates). */
  mask: z.array(z.number()),
  layers: z.record(LayerIdSchema, z.array(z.number())),
  metrics: z.array(MetricValueSchema),
  treeRisks: z.array(TreeRiskSchema),
  durationMs: z.number(),
  warnings: z.array(z.string()),
  unsupportedInterpretations: z.array(z.string()),
});
export type SimResult = z.infer<typeof SimResultSchema>;
