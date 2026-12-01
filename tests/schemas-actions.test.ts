import { describe, expect, it } from 'vitest';
import { DesignActionSchema, ScenarioSchema } from '../src/lib/schemas';
import { applyAction, validateAction } from '../src/lib/state/actions';
import { mirrorScenario, parseScenario } from '../src/lib/scenarios';
import { runSimulation } from '../src/lib/simulation/engine';
import { baseline, loadTestScenario } from './helpers';

describe('schemas', () => {
  it('the shipped scenario validates and is labelled fictional', () => {
    const s = loadTestScenario();
    expect(s.fictional).toBe(true);
    expect(s.disclaimer).toMatch(/fictional/i);
    expect(s.presets.map((p) => p.id)).toEqual(['summer-morning', 'summer-afternoon', 'warm-evening']);
  });

  it('rejects malformed scenarios with a readable message', () => {
    const s = loadTestScenario();
    expect(() => parseScenario({ ...s, fictional: false })).toThrow(/invalid/);
    expect(() => parseScenario({ ...s, bounds: { minX: 5, maxX: 1, minZ: 0, maxZ: 1 } })).toThrow();
    expect(ScenarioSchema.safeParse(null).success).toBe(false);
  });

  it('actions are strict: unknown fields and types are rejected', () => {
    expect(
      DesignActionSchema.safeParse({
        type: 'set_material',
        surfaceId: 'x',
        material: 'dark_paving',
        extra: 1,
      }).success,
    ).toBe(false);
    expect(DesignActionSchema.safeParse({ type: 'delete_everything' }).success).toBe(false);
    expect(
      DesignActionSchema.safeParse({ type: 'update_tree', id: 't', patch: { label: 'hack' } }).success,
    ).toBe(false);
  });
});

describe('action validation', () => {
  it('enforces constraints and placement', () => {
    const { scenario, design } = baseline();
    const tree = { id: 'tx', label: 'T', x: 10, z: 10, canopyDiameter: 6, density: 0.7, existing: false };
    expect(validateAction(scenario, design, { type: 'add_tree', tree }).ok).toBe(true);
    expect(
      validateAction(scenario, design, { type: 'add_tree', tree: { ...tree, canopyDiameter: 40 } }).ok,
    ).toBe(false);
    expect(validateAction(scenario, design, { type: 'add_tree', tree: { ...tree, x: -30, z: -20 } }).ok).toBe(
      false,
    ); // inside the library
    expect(validateAction(scenario, design, { type: 'add_tree', tree: { ...tree, x: 60 } }).ok).toBe(false);
    expect(
      validateAction(scenario, design, { type: 'add_tree', tree: { ...tree, id: 'tree-west-1' } }).ok,
    ).toBe(false);
    expect(
      validateAction(scenario, design, {
        type: 'update_building',
        id: 'library-block',
        patch: { height: 20 },
      }).ok,
    ).toBe(false);
    expect(
      validateAction(scenario, design, { type: 'update_building', id: 'studio-block', patch: { height: 99 } })
        .ok,
    ).toBe(false);
    expect(
      validateAction(scenario, design, { type: 'update_building', id: 'studio-block', patch: { setback: 4 } })
        .ok,
    ).toBe(true);
  });

  it('applyAction is pure and serialisable', () => {
    const { scenario, design } = baseline();
    const snapshot = JSON.stringify(design);
    const next = applyAction(
      design,
      { type: 'set_material', surfaceId: 'seating-terrace', material: 'planted_ground' },
      'd-1',
    );
    expect(JSON.stringify(design)).toBe(snapshot);
    expect(next.surfaces.find((s) => s.id === 'seating-terrace')!.material).toBe('planted_ground');
    expect(JSON.parse(JSON.stringify(next))).toEqual(next);
    void scenario;
  });

  it('the mirrored transfer scenario is valid and genuinely different', () => {
    const s = loadTestScenario();
    const m = mirrorScenario(s);
    expect(ScenarioSchema.safeParse(m).success).toBe(true);
    const a = runSimulation({
      scenario: s,
      design: baseline().design,
      presetId: 'summer-afternoon',
      hour: 15,
    });
    const md = { ...baseline().design, trees: m.trees };
    const b = runSimulation({ scenario: m, design: md, presetId: 'summer-afternoon', hour: 15 });
    expect(a.metrics.find((x) => x.id === 'shade_cover.seating')!.value).not.toBe(
      b.metrics.find((x) => x.id === 'shade_cover.seating')!.value,
    );
  });
});
