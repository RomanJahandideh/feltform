import type { BriefItem, EvidenceRecord, Scenario, SimResult, StakeholderPriority } from '../schemas';
import { ENGINE_VERSION } from '../simulation/config';

export const PROXY_ENGINE_NAME = 'FeltForm fast proxy (built-in)';

const KIND_ASSUMPTIONS: Record<string, string[]> = {
  shade_cover: [
    'Shade = share of direct sun blocked along one ray per grid cell toward a simplified sun position.',
    'Crowns are spheres with Beer-Lambert-like attenuation; canopies are flat fabric rectangles.',
    'A cell counts as shaded at a shade fraction of 0.5 or more.',
  ],
  heat_stress: [
    'Additive proxy: weather background + direct sun + surface proxy - air movement, clamped to 0-1.',
    'Not UTCI, PET or any validated thermal-comfort index; not a temperature.',
  ],
  surface_temp: [
    'Proxy from absorbed sun (albedo), stored heat (heat-storage coefficient x preset heat load), evaporation and canopy cooling.',
    'Not a temperature in degrees.',
  ],
  wind: [
    'Heuristic: open-ground exposure reduced in obstacle wakes and raised beside building corners.',
    'Not CFD and not a wind speed; cannot assess pedestrian wind safety.',
  ],
  tree_risk: [
    'Planting-condition proxy from crown sun exposure, surrounding heat storage and soil permeability.',
    'Not a horticultural assessment; no species are modelled.',
  ],
};

export function validityRange(s: Scenario): string {
  const c = s.constraints.calibrated;
  return `Calibrated demonstration range: buildings up to ${c.buildingHeightMax} m, sun elevation at least ${c.sunElevationMin} degrees, fictional site only. Outside it confidence is lowered.`;
}

export const metricEvidenceId = (inputHash: string, metricId: string) => `E:${inputHash}:${metricId}`;
export const pointEvidenceId = (inputHash: string, x: number, z: number, layer: string) =>
  `E:${inputHash}:pt(${x.toFixed(1)},${z.toFixed(1)}):${layer}`;

/** One EvidenceRecord per metric, tree risk, warning and unsupported interpretation of a result. */
export function recordsForResult(
  result: SimResult,
  scenario: Scenario,
  timePreset: string,
  t: number,
): EvidenceRecord[] {
  const base = {
    timePreset,
    sourceType: 'builtin-proxy' as const,
    sourceId: 'fast-proxy',
    engineName: PROXY_ENGINE_NAME,
    engineVersion: result.engineVersion,
    inputHash: result.inputHash,
    scenarioVersion: scenario.version,
    validityRange: validityRange(scenario),
    createdAtSessionMs: Math.round(t),
  };
  const out: EvidenceRecord[] = [];
  for (const m of result.metrics) {
    const kind = m.id.split('.')[0]!;
    const zone = scenario.zones.find((z) => z.id === m.zoneId);
    out.push({
      ...base,
      id: metricEvidenceId(result.inputHash, m.id),
      claimType: 'derived',
      metricId: m.id,
      spatialExtent: zone
        ? { kind: 'zone', zoneId: zone.id, rect: zone.rect }
        : { kind: 'site', rect: scenario.bounds },
      assumptions: KIND_ASSUMPTIONS[kind] ?? [],
      confidence: m.confidence,
      value: Math.round(m.value * 1000) / 1000,
      unitOrProxyLabel: m.unit,
    });
  }
  for (const r of result.treeRisks) {
    out.push({
      ...base,
      id: metricEvidenceId(result.inputHash, `tree_risk.${r.treeId}`),
      claimType: 'derived',
      metricId: `tree_risk.${r.treeId}`,
      spatialExtent: { kind: 'object', objectId: r.treeId },
      assumptions: KIND_ASSUMPTIONS.tree_risk!,
      confidence: r.confidence,
      value: r.level,
      unitOrProxyLabel: 'illustrative risk',
    });
  }
  result.warnings.forEach((w, i) =>
    out.push({
      ...base,
      id: metricEvidenceId(result.inputHash, `warning.${i}`),
      claimType: 'derived',
      assumptions: [w],
      confidence: 'not-applicable',
      value: w,
    }),
  );
  result.unsupportedInterpretations.forEach((u, i) =>
    out.push({
      ...base,
      id: `E:unsupported:${i}`,
      claimType: 'unsupported',
      sourceId: 'model-limits',
      assumptions: [u],
      confidence: 'not-applicable',
      value: u,
    }),
  );
  return out;
}

export function pointRecord(
  result: SimResult,
  scenario: Scenario,
  x: number,
  z: number,
  layer: string,
  value: number,
  confidence: 'low' | 'medium' | 'high',
  reasons: string[],
  t: number,
): EvidenceRecord {
  return {
    id: pointEvidenceId(result.inputHash, x, z, layer),
    claimType: 'observed',
    metricId: `point.${layer}`,
    sourceType: 'builtin-proxy',
    sourceId: 'fast-proxy',
    engineName: PROXY_ENGINE_NAME,
    engineVersion: ENGINE_VERSION,
    inputHash: result.inputHash,
    scenarioVersion: scenario.version,
    spatialExtent: { kind: 'point', x, z },
    assumptions: reasons.length ? reasons : ['Single-cell value of the proxy grid (1.25 m cells).'],
    confidence,
    validityRange: validityRange(scenario),
    value: Math.round(value * 1000) / 1000,
    unitOrProxyLabel: 'normalized proxy (0-1)',
    createdAtSessionMs: Math.round(t),
  };
}

export function priorityRecord(text: string, scenario: Scenario, t: number): EvidenceRecord {
  return {
    id: `E:priority:${hashText(text)}`,
    claimType: 'observed',
    sourceType: 'user-priority',
    sourceId: 'designer',
    scenarioVersion: scenario.version,
    assumptions: ['Stated by the designer in this session; not inferred.'],
    confidence: 'not-applicable',
    value: text,
    createdAtSessionMs: Math.round(t),
  };
}

export function briefRecord(item: BriefItem, scenario: Scenario, t: number): EvidenceRecord {
  return {
    id: `E:brief:${item.id}`,
    claimType: 'observed',
    sourceType: 'design-rule',
    sourceId: item.sourceRef || 'user-entered',
    scenarioVersion: scenario.version,
    spatialExtent: item.zoneId
      ? {
          kind: 'zone',
          zoneId: item.zoneId,
          rect: scenario.zones.find((z) => z.id === item.zoneId)?.rect ?? scenario.bounds,
        }
      : undefined,
    assumptions: [
      item.check ? 'Machine-checkable numeric rule.' : 'Not machine-verifiable; recorded as stated.',
      `Status: ${item.status}.`,
    ],
    confidence: 'not-applicable',
    value: item.text,
    createdAtSessionMs: Math.round(t),
  };
}

export function stakeholderRecord(p: StakeholderPriority, scenario: Scenario, t: number): EvidenceRecord {
  return {
    id: `E:stakeholder:${p.stakeholderId}:${hashText(JSON.stringify(p.metricWeights) + JSON.stringify(p.zoneWeights))}`,
    claimType: 'observed',
    sourceType: 'user-priority',
    sourceId: p.enteredBy || 'unspecified',
    scenarioVersion: scenario.version,
    assumptions: ['Declared priorities entered by a user; they may not represent real communities.'],
    confidence: 'not-applicable',
    value: p.label,
    createdAtSessionMs: Math.round(t),
  };
}

export function aiInterpretationRecord(
  entryId: string,
  text: string,
  actor: string,
  scenario: Scenario,
  t: number,
): EvidenceRecord {
  return {
    id: `E:ai:${entryId}`,
    claimType: 'interpretation',
    sourceType: 'ai-interpretation',
    sourceId: actor,
    scenarioVersion: scenario.version,
    assumptions: ['Interpretation produced by the critic from cited evidence; not an observation.'],
    confidence: 'not-applicable',
    value: text.slice(0, 800),
    createdAtSessionMs: Math.round(t),
  };
}

export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const MAX_LEDGER = 6000;

/** Merge records, newest wins, bounded in insertion order. */
export function mergeLedger(
  ledger: Record<string, EvidenceRecord>,
  records: EvidenceRecord[],
): Record<string, EvidenceRecord> {
  const next: Record<string, EvidenceRecord> = { ...ledger };
  for (const r of records) {
    if (next[r.id]) delete next[r.id];
    next[r.id] = r;
  }
  const keys = Object.keys(next);
  if (keys.length > MAX_LEDGER) for (const k of keys.slice(0, keys.length - MAX_LEDGER)) delete next[k];
  return next;
}
