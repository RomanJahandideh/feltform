/**
 * Simulation adapters. FeltForm has exactly two kinds of analysis source and never mixes them:
 *  - FastProxyAdapter: the built-in deterministic proxy engine (illustrative, comparative).
 *  - ImportedReferenceAdapter: precomputed grids supplied by a user from another workflow.
 *    FeltForm does not compute these values and does not vouch for them; it keeps their provenance.
 */
import type { LayerId, ReferenceDataset, Scenario, SimResult } from '../schemas';
import { ReferenceDatasetSchema } from '../schemas';
import { SimulationClient } from './client';
import { ENGINE_VERSION } from './config';
import { buildContext, computeCell, type SimInput } from './engine';
import { factorDecomposition, type Factor } from './inspector';

export type Fidelity = 'illustrative-proxy' | 'imported-reference';

export interface ValidationResult {
  ok: boolean;
  issues: string[];
  warnings: string[];
}

export interface SimulationLimitation {
  id: string;
  text: string;
}

export interface ExplanationRequest {
  input: SimInput;
  x: number;
  z: number;
  layer: LayerId;
}

export interface FactorExplanation {
  available: boolean;
  factors: Factor[];
  note: string;
}

export type SimulationResult =
  | { fidelity: 'illustrative-proxy'; adapterId: string; result: SimResult }
  | { fidelity: 'imported-reference'; adapterId: string; dataset: ReferenceDataset };

export interface SimulationAdapter {
  id: string;
  label: string;
  version: string;
  fidelity: Fidelity;
  validateScenario(input: Scenario): ValidationResult;
  run(input: SimInput, signal?: AbortSignal): Promise<SimulationResult>;
  explain(request: ExplanationRequest): Promise<FactorExplanation>;
  describeLimitations(): SimulationLimitation[];
}

export const PROXY_LIMITATIONS: SimulationLimitation[] = [
  {
    id: 'not-physical',
    text: 'Outputs are normalized proxies and grid percentages, never temperatures, wind speeds or comfort indices.',
  },
  {
    id: 'uncalibrated',
    text: 'Coefficients are illustrative and uncalibrated; only the direction of change is designed to be plausible.',
  },
  {
    id: 'sun',
    text: 'Simplified sun position (declination + hour angle, solar time), one ray per cell, no diffuse or reflected light.',
  },
  {
    id: 'wind',
    text: 'Wind is a wake/corner heuristic: no turbulence, channelling, gusts or vertical profile. Not CFD.',
  },
  { id: 'trees', text: 'Generic spherical crowns; no species, seasons, growth or transpiration physiology.' },
  {
    id: 'site',
    text: 'One fictional site; context outside the boundary is missing (uncertainty raised near edges).',
  },
];

export class FastProxyAdapter implements SimulationAdapter {
  id = 'fast-proxy';
  label = 'FeltForm fast proxy (built-in)';
  version = ENGINE_VERSION;
  fidelity = 'illustrative-proxy' as const;
  constructor(private client: SimulationClient = new SimulationClient()) {}

  validateScenario(s: Scenario): ValidationResult {
    const issues: string[] = [];
    const warnings: string[] = [];
    if (s.bounds.maxX - s.bounds.minX !== s.bounds.maxZ - s.bounds.minZ)
      issues.push('The proxy grid expects a square site.');
    if (s.gridResolution > 96) warnings.push('Grid above 96 x 96 may exceed the 800 ms target.');
    if (!s.fictional) issues.push('Only fictional demonstration scenarios are supported.');
    return { ok: issues.length === 0, issues, warnings };
  }

  async run(input: SimInput, signal?: AbortSignal): Promise<SimulationResult> {
    const onAbort = () => this.client.cancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const result = await this.client.run(input);
      return { fidelity: 'illustrative-proxy', adapterId: this.id, result };
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  cancel(): void {
    this.client.cancel();
  }

  async explain(req: ExplanationRequest): Promise<FactorExplanation> {
    const ctx = buildContext(req.input);
    const c = computeCell(ctx, req.x, req.z);
    return {
      available: true,
      factors: factorDecomposition(c, req.layer, ctx.irradiance, ctx.preset.windStrength),
      note: 'Terms of the documented proxy equation at this point: contributed within this proxy model.',
    };
  }

  describeLimitations(): SimulationLimitation[] {
    return PROXY_LIMITATIONS;
  }
}

export interface ParsedReference {
  dataset: ReferenceDataset | null;
  report: ValidationResult;
}

/** Validate an uploaded reference file and produce a human-readable report before import. */
export function parseReferenceDataset(text: string, scenario: Scenario): ParsedReference {
  const issues: string[] = [];
  const warnings: string[] = [];
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { dataset: null, report: { ok: false, issues: ['The file is not valid JSON.'], warnings } };
  }
  const parsed = ReferenceDatasetSchema.safeParse(json);
  if (!parsed.success) {
    for (const i of parsed.error.issues.slice(0, 6))
      issues.push(`${i.path.join('.') || '(root)'}: ${i.message}`);
    return { dataset: null, report: { ok: false, issues, warnings } };
  }
  const d = parsed.data;
  if (d.metadata.scenarioId !== scenario.id)
    issues.push(`File is for scenario "${d.metadata.scenarioId}", not "${scenario.id}".`);
  const b = d.grid.bounds;
  const sb = scenario.bounds;
  if (b.minX !== sb.minX || b.maxX !== sb.maxX || b.minZ !== sb.minZ || b.maxZ !== sb.maxZ)
    issues.push('Grid bounds do not match the scenario bounds; re-export in the scenario coordinate system.');
  for (const l of d.layers) {
    if (l.values.length !== d.grid.nx * d.grid.nz)
      issues.push(`Layer "${l.id}" has ${l.values.length} values; expected ${d.grid.nx * d.grid.nz}.`);
    const missing = l.values.filter((v) => v === null).length;
    if (missing)
      warnings.push(
        `Layer "${l.id}": ${((100 * missing) / l.values.length).toFixed(1)}% of cells are missing.`,
      );
  }
  if (d.grid.nx !== scenario.gridResolution || d.grid.nz !== scenario.gridResolution)
    warnings.push(
      `Resolution differs from the proxy grid (${d.grid.nx} x ${d.grid.nz} vs ${scenario.gridResolution} x ${scenario.gridResolution}); comparisons resample the proxy to the reference grid.`,
    );
  if (d.metadata.syntheticExample)
    warnings.push(
      'This file is marked synthetic-import-format-example: it only demonstrates the format and its values mean nothing.',
    );
  return { dataset: issues.length ? null : d, report: { ok: issues.length === 0, issues, warnings } };
}

export class ImportedReferenceAdapter implements SimulationAdapter {
  id: string;
  label: string;
  version: string;
  fidelity = 'imported-reference' as const;
  constructor(public dataset: ReferenceDataset) {
    this.id = `imported:${dataset.metadata.filename}`;
    this.label = `Imported reference: ${dataset.metadata.sourceTool}`;
    this.version = dataset.metadata.timestamp;
  }
  validateScenario(s: Scenario): ValidationResult {
    const r = parseReferenceDataset(JSON.stringify(this.dataset), s);
    return r.report;
  }
  async run(): Promise<SimulationResult> {
    // Imported data is returned as supplied; FeltForm does not recompute or adjust it.
    return { fidelity: 'imported-reference', adapterId: this.id, dataset: this.dataset };
  }
  async explain(): Promise<FactorExplanation> {
    return {
      available: false,
      factors: [],
      note: 'Imported reference data carries no factor decomposition. Consult the source workflow for explanations.',
    };
  }
  describeLimitations(): SimulationLimitation[] {
    return [
      {
        id: 'provenance',
        text: `Produced outside FeltForm by ${this.dataset.metadata.sourceTool}; FeltForm has not verified it.`,
      },
      { id: 'static', text: 'A fixed precomputed grid: it does not update when the design changes.' },
      { id: 'notes', text: this.dataset.metadata.provenanceNotes || 'No provenance notes supplied.' },
    ];
  }
}

/** Value of a reference layer at a plan point, or null when outside/missing. */
export function sampleReference(d: ReferenceDataset, layerId: string, x: number, z: number): number | null {
  const l = d.layers.find((v) => v.id === layerId);
  if (!l) return null;
  const { nx, nz, bounds } = d.grid;
  const i = Math.floor(((x - bounds.minX) / (bounds.maxX - bounds.minX)) * nx);
  const j = Math.floor(((z - bounds.minZ) / (bounds.maxZ - bounds.minZ)) * nz);
  if (i < 0 || j < 0 || i >= nx || j >= nz) return null;
  return l.values[j * nx + i] ?? null;
}
