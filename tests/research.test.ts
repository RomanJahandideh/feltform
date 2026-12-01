import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runSimulation } from '../src/lib/simulation/engine';
import { inspectPoint, minimalCounterfactual, sensitivity } from '../src/lib/simulation/inspector';
import {
  compareProxyToReference,
  hotspotOverlap,
  kendallTau,
  pearson,
} from '../src/lib/simulation/validation';
import {
  FastProxyAdapter,
  ImportedReferenceAdapter,
  parseReferenceDataset,
} from '../src/lib/simulation/adapters';
import { conflictZones, exampleStakeholders, lensMatrix, NO_FAIRNESS_NOTE } from '../src/lib/stakeholders';
import { assign, CONDITIONS } from '../src/lib/study/conditions';
import { generateAlternatives } from '../src/lib/critic/modelLed';
import { LEVEL_INFO } from '../src/lib/critic/initiative';
import { metricEvidenceId } from '../src/lib/evidence/ledger';
import { checkBriefItem } from '../src/lib/brief';
import { validateAction } from '../src/lib/state/actions';
import type { ReferenceDataset } from '../src/lib/schemas';
import { baseline } from './helpers';

const fixtureText = readFileSync(
  resolve(__dirname, '../public/examples/reference/synthetic-import-format-example.json'),
  'utf8',
);

describe('causal evidence inspector', () => {
  it('factor decomposition is the exact proxy equation (sums to the value when unclamped)', () => {
    const { scenario, design } = baseline();
    for (const layer of ['heatStress', 'surfaceTemp', 'wind'] as const) {
      const i = inspectPoint(scenario, design, design, 'summer-afternoon', 15, 11, 10, layer);
      if (!i.clamped) expect(i.factors.reduce((a, f) => a + f.value, 0)).toBeCloseTo(i.value, 9);
      expect(i.baselineValue).toBeCloseTo(i.value, 12);
    }
  });

  it('sensitivity re-runs the engine and offers a valid minimal counterfactual', () => {
    const { scenario, design } = baseline();
    const s = sensitivity(scenario, design, 'summer-afternoon', 15, 11, 10, 'heatStress', {
      tree: 'tree-9',
      canopy: 'canopy-9',
    });
    const canopy = s.find((x) => x.id === 'canopy')!;
    expect(canopy.delta).toBeLessThan(0);
    expect(s.some((x) => x.kind === 'time')).toBe(true);
    const cf = minimalCounterfactual(s, 'heatStress')!;
    expect(cf.delta).toBeLessThan(0);
    expect(validateAction(scenario, design, cf.action).ok).toBe(true);
  });
});

describe('simulation adapters and validation harness', () => {
  it('proxy and imported reference results are never the same kind', async () => {
    const { scenario, design } = baseline();
    const fast = new FastProxyAdapter();
    const r = await fast.run({ scenario, design, presetId: 'summer-afternoon', hour: 15 });
    expect(r.fidelity).toBe('illustrative-proxy');
    const parsed = parseReferenceDataset(fixtureText, scenario);
    expect(parsed.dataset).not.toBeNull();
    const imp = new ImportedReferenceAdapter(parsed.dataset!);
    const ri = await imp.run();
    expect(ri.fidelity).toBe('imported-reference');
    expect((await imp.explain()).available).toBe(false);
    expect(imp.label).toMatch(/^Imported reference/);
  });

  it('the bundled fixture is clearly marked synthetic and reports missing data', () => {
    const { scenario } = baseline();
    const p = parseReferenceDataset(fixtureText, scenario);
    expect(p.dataset!.metadata.syntheticExample).toBe(true);
    expect(p.report.warnings.join(' ')).toMatch(/synthetic-import-format-example/);
    expect(p.report.warnings.join(' ')).toMatch(/missing/);
    expect(p.report.warnings.join(' ')).toMatch(/Resolution differs/);
  });

  it('rejects malformed reference files with readable issues', () => {
    const { scenario } = baseline();
    expect(parseReferenceDataset('not json', scenario).report.issues[0]).toMatch(/not valid JSON/);
    const d = JSON.parse(fixtureText) as ReferenceDataset;
    d.layers[0]!.values = [1, 2, 3];
    expect(parseReferenceDataset(JSON.stringify(d), scenario).report.issues.join(' ')).toMatch(
      /expected 256/,
    );
  });

  it('statistics behave on known inputs', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1);
    expect(kendallTau([1, 2, 3], [1, 2, 3])).toBe(1);
    expect(kendallTau([1, 2, 3], [3, 2, 1])).toBe(-1);
    expect(hotspotOverlap([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(1);
  });

  it('comparing the proxy with a reference copy of itself gives perfect agreement', () => {
    const { scenario, design } = baseline();
    const r = runSimulation({ scenario, design, presetId: 'summer-afternoon', hour: 15 });
    const d: ReferenceDataset = {
      ...(JSON.parse(fixtureText) as ReferenceDataset),
      grid: { nx: 64, nz: 64, bounds: scenario.bounds },
      layers: [
        {
          id: 'self',
          label: 'self',
          unit: 'normalized proxy (0-1)',
          comparableProxyLayer: 'heatStress',
          values: r.layers.heatStress!.map((v, k) => (r.mask[k] ? v : null)),
        },
      ],
    };
    const c = compareProxyToReference(r, 'heatStress', d, 'self');
    expect(c.pearson).toBeCloseTo(1, 6);
    expect(c.mae).toBeCloseTo(0, 9);
    expect(c.hotspotOverlap).toBe(1);
  });
});

describe('stakeholder lenses', () => {
  it('weights stay user-entered and no fairness value exists anywhere', () => {
    const { scenario, design } = baseline();
    const b = runSimulation({ scenario, design, presetId: 'summer-afternoon', hour: 15 });
    const d2 = {
      ...design,
      surfaces: design.surfaces.map((s) =>
        s.id === 'south-forecourt' ? { ...s, material: 'planted_ground' as const } : s,
      ),
    };
    const c = runSimulation({ scenario, design: d2, presetId: 'summer-afternoon', hour: 15 });
    const metrics = c.metrics.map((m) => {
      const bv = b.metrics.find((x) => x.id === m.id)!.value;
      return {
        ...m,
        baseline: bv,
        current: m.value,
        delta: m.value - bv,
        baselineEvidenceId: metricEvidenceId(b.inputHash, m.id),
        currentEvidenceId: metricEvidenceId(c.inputHash, m.id),
      };
    });
    const roles = exampleStakeholders();
    expect(roles.every((r) => r.provenance === 'user-entered')).toBe(true);
    const cells = lensMatrix(roles, { metrics, zones: scenario.zones });
    expect(cells.length).toBeGreaterThan(0);
    const text = JSON.stringify({ cells, conflicts: conflictZones(cells) }).toLowerCase();
    expect(text).not.toMatch(/fair|equity|justice|overall|total/);
    expect(cells.every((x) => x.evidenceIds.length > 0)).toBe(true);
    expect(NO_FAIRNESS_NOTE).toBe('This view exposes trade-offs; it does not calculate fairness.');
  });

  it('detects a zone where one declared role gains and another is burdened', () => {
    const { scenario } = baseline();
    const metrics = [
      {
        id: 'shade_cover.seating',
        label: '',
        unit: '%' as const,
        confidence: 'high' as const,
        baseline: 0,
        current: 50,
        delta: 50,
        increaseIs: 'gain' as const,
        baselineEvidenceId: 'a',
        currentEvidenceId: 'b',
      },
    ];
    const roles = [
      { ...exampleStakeholders()[1]!, metricWeights: { shade_cover: 1 }, zoneWeights: { seating: 1 } },
      { ...exampleStakeholders()[2]!, metricWeights: { shade_cover: -1 }, zoneWeights: { seating: 1 } },
    ];
    expect(conflictZones(lensMatrix(roles, { metrics, zones: scenario.zones }))).toEqual([
      { zoneId: 'seating', gainers: ['visitor'], burdened: ['event'] },
    ]);
  });
});

describe('study conditions', () => {
  it('each condition exposes only its intended features', () => {
    expect(CONDITIONS.A).toMatchObject({ experience: false, initiativeLevels: ['off'], modelLed: false });
    expect(CONDITIONS.B).toMatchObject({ experience: true, initiativeLevels: ['off'], modelLed: false });
    expect(CONDITIONS.C).toMatchObject({
      experience: true,
      initiativeLevels: ['model-led-study'],
      modelLed: true,
    });
    expect(CONDITIONS.D).toMatchObject({
      experience: true,
      initiativeLevels: ['question-first', 'suggest-on-request'],
      modelLed: false,
    });
    expect(LEVEL_INFO[CONDITIONS.D.initiativeLevels[0]!].suggestions).toBe(false); // D begins question-first
  });

  it('C and D share the same engine and human action vocabulary', () => {
    expect(CONDITIONS.C.engineId).toBe(CONDITIONS.D.engineId);
    expect([...CONDITIONS.C.humanActions]).toEqual([...CONDITIONS.D.humanActions]);
    expect([...CONDITIONS.A.humanActions]).toEqual([...CONDITIONS.D.humanActions]);
  });

  it('balanced rotation: every block of four participants covers all conditions, both task orders occur', () => {
    for (let block = 0; block < 4; block++) {
      const cs = [1, 2, 3, 4].map((k) => assign(block * 4 + k).condition).sort();
      expect(cs).toEqual(['A', 'B', 'C', 'D']);
    }
    expect(new Set([1, 5].map((i) => assign(i).taskOrder.join()))).toEqual(new Set(['T1,T2', 'T2,T1']));
  });
});

describe('model-led baseline (condition C)', () => {
  it('scores at most three alternatives, recommends the highest, never applies or touches protected objects', async () => {
    const { scenario, design } = baseline();
    const d = { ...design, protectedIds: ['seating-terrace'] };
    const cur = runSimulation({ scenario, design: d, presetId: 'summer-afternoon', hour: 15 });
    const snap = JSON.stringify(d);
    const out = await generateAlternatives(
      scenario,
      d,
      'summer-afternoon',
      15,
      cur,
      { 'heat_stress.seating': 1 },
      async (i) => runSimulation(i),
      { tree: 'tree-1', canopy: 'canopy-1' },
    );
    expect(JSON.stringify(d)).toBe(snap);
    expect(out.alternatives.length).toBeGreaterThan(0);
    expect(out.alternatives.length).toBeLessThanOrEqual(3);
    expect(out.recommendedId).toBe(out.alternatives[0]!.id);
    for (let i = 1; i < out.alternatives.length; i++)
      expect(out.alternatives[i - 1]!.score).toBeGreaterThanOrEqual(out.alternatives[i]!.score);
    expect(
      out.alternatives.some(
        (a) => a.action.type === 'set_material' && a.action.surfaceId === 'seating-terrace',
      ),
    ).toBe(false);
    expect(out.unsupported.length).toBeGreaterThan(0);
  });
});

describe('design brief', () => {
  it('only numeric items with logic are checked', () => {
    const { scenario, design } = baseline();
    const r = runSimulation({ scenario, design, presetId: 'summer-afternoon', hour: 15 });
    expect(
      checkBriefItem(
        { id: 'b', kind: 'intention', text: 'Keep it calm', protected: true, status: 'user-entered' },
        r,
      ).status,
    ).toBe('not-verifiable');
    const num = {
      id: 'n',
      kind: 'numeric' as const,
      text: 'x',
      protected: false,
      status: 'user-entered' as const,
      check: { metricId: 'shade_cover.seating', op: '>=' as const, value: 30 },
    };
    expect(checkBriefItem(num, r).status).toBe('fail');
  });
});
