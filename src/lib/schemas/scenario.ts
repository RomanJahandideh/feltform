import { z } from 'zod';

/** Local plan coordinates in metres: x grows east, z grows south, y is up. Origin = plaza centre. */
export const RectSchema = z
  .object({
    minX: z.number().finite(),
    minZ: z.number().finite(),
    maxX: z.number().finite(),
    maxZ: z.number().finite(),
  })
  .refine((r) => r.maxX > r.minX && r.maxZ > r.minZ, { message: 'Rectangle must have positive size' });
export type Rect = z.infer<typeof RectSchema>;

export const MATERIAL_IDS = [
  'dark_paving',
  'standard_concrete',
  'light_permeable',
  'planted_ground',
] as const;
export const MaterialIdSchema = z.enum(MATERIAL_IDS);
export type MaterialId = z.infer<typeof MaterialIdSchema>;

export const TreeSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  x: z.number().finite(),
  z: z.number().finite(),
  /** Generic crown diameter in metres. No species is implied. */
  canopyDiameter: z.number().finite(),
  /** 0..1 generic foliage density. */
  density: z.number().finite(),
  existing: z.boolean().default(false),
});
export type Tree = z.infer<typeof TreeSchema>;

export const CanopySchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  x: z.number().finite(),
  z: z.number().finite(),
  width: z.number().finite(),
  depth: z.number().finite(),
  rotationDeg: z.number().finite(),
  height: z.number().finite(),
  /** Fraction of direct sun passing through the fabric (0 = opaque). */
  transmittance: z.number().finite(),
});
export type Canopy = z.infer<typeof CanopySchema>;

export const SurfaceSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  rect: RectSchema,
  material: MaterialIdSchema,
});
export type Surface = z.infer<typeof SurfaceSchema>;

export const SetbackEdgeSchema = z.enum(['west', 'east', 'north', 'south']);

export const BuildingSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  /** Footprint at zero setback. */
  footprint: RectSchema,
  height: z.number().finite(),
  setback: z.number().finite().default(0),
  /** Which face moves inward when the setback grows. */
  setbackEdge: SetbackEdgeSchema,
  editable: z.boolean(),
});
export type Building = z.infer<typeof BuildingSchema>;

export const ZoneKindSchema = z.enum(['seating', 'path', 'exposed', 'wind_edge', 'plaza']);
export const ZoneSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  kind: ZoneKindSchema,
  rect: RectSchema,
});
export type Zone = z.infer<typeof ZoneSchema>;

export const PresetSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  description: z.string().max(400),
  dayOfYear: z.number().int().min(1).max(365),
  /** Local solar hour of the preset. */
  hour: z.number().min(0).max(24),
  hourRange: z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)]),
  /** 0..1 generic background heat level of the preset (not a temperature). */
  baseHeat: z.number().min(0).max(1),
  /** 0..1 multiplier on material heat storage. */
  heatLoad: z.number().min(0).max(1),
  /** Meteorological convention: direction the wind blows FROM, degrees clockwise from north. */
  windFromDeg: z.number().min(0).max(360),
  /** 0..1 normalized open-ground wind exposure (not a speed). */
  windStrength: z.number().min(0).max(1),
  /** Zones emphasised by this preset (used by the critic when reporting). */
  focusZoneIds: z.array(z.string()).default([]),
});
export type Preset = z.infer<typeof PresetSchema>;

const RangeSchema = z.tuple([z.number(), z.number()]).refine((r) => r[1] > r[0], 'Range max must exceed min');

export const ConstraintsSchema = z.object({
  tree: z.object({ canopyDiameter: RangeSchema, density: RangeSchema, max: z.number().int().positive() }),
  canopy: z.object({
    width: RangeSchema,
    depth: RangeSchema,
    height: RangeSchema,
    transmittance: RangeSchema,
    max: z.number().int().positive(),
  }),
  building: z.object({ height: RangeSchema, setback: RangeSchema }),
  /** Calibrated demonstration ranges. Values outside raise uncertainty. */
  calibrated: z.object({ buildingHeightMax: z.number(), sunElevationMin: z.number() }),
});
export type Constraints = z.infer<typeof ConstraintsSchema>;

export const ScenarioSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  /** Content version of the scenario, cited by every EvidenceRecord. */
  version: z.string().min(1),
  name: z.string().min(1),
  fictional: z.literal(true),
  disclaimer: z.string().min(1),
  coordinateSystem: z.string().min(1),
  latitudeDeg: z.number().min(-66).max(66),
  bounds: RectSchema,
  gridResolution: z.number().int().min(16).max(128),
  defaultPresetId: z.string().optional(),
  defaultMaterial: MaterialIdSchema,
  presets: z.array(PresetSchema).min(1),
  buildings: z.array(BuildingSchema),
  trees: z.array(TreeSchema),
  canopies: z.array(CanopySchema),
  surfaces: z.array(SurfaceSchema),
  zones: z.array(ZoneSchema).min(1),
  constraints: ConstraintsSchema,
  baselineDesignId: z.string().min(1),
});
export type Scenario = z.infer<typeof ScenarioSchema>;
