import { beforeEach, describe, expect, it } from 'vitest';
import { useStore, DEFAULT_FEATURES, resetStoreForTests } from '../src/lib/state/store';
import { designStateHash, reconstruct } from '../src/lib/replay';
import { loadTestScenario } from './helpers';

const st = () => useStore.getState();
async function settle() {
  await st().runAnalysis();
}

beforeEach(async () => {
  resetStoreForTests();
  st().init(loadTestScenario(), { features: { ...DEFAULT_FEATURES, persist: false } });
  await settle();
});

describe('undo / redo', () => {
  it('every edit is undoable and redoable exactly', async () => {
    const d0 = st().design!;
    expect(
      st().dispatch({ type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' }).ok,
    ).toBe(true);
    const d1 = st().design!;
    st().dispatch({ type: 'update_building', id: 'studio-block', patch: { height: 20 } });
    const d2 = st().design!;
    st().undoStep();
    expect(designStateHash(st().design!)).toBe(designStateHash(d1));
    st().undoStep();
    expect(designStateHash(st().design!)).toBe(designStateHash(d0));
    st().redoStep();
    st().redoStep();
    expect(designStateHash(st().design!)).toBe(designStateHash(d2));
  });

  it('invalid edits change nothing and report a reason', () => {
    const before = st().design;
    const r = st().dispatch({ type: 'update_tree', id: 'nope', patch: { x: 1 } });
    expect(r.ok).toBe(false);
    expect(st().design).toBe(before);
    expect(st().undo.length).toBe(0);
  });

  it('reset to baseline is itself undoable', () => {
    st().dispatch({ type: 'remove_tree', id: 'tree-route-1' });
    st().resetToBaseline();
    expect(st().design!.trees.some((t) => t.id === 'tree-route-1')).toBe(true);
    st().undoStep();
    expect(st().design!.trees.some((t) => t.id === 'tree-route-1')).toBe(false);
  });

  it('records consequences in the decision trail after recalculation', async () => {
    st().dispatch({ type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' });
    expect(st().trail.at(-1)!.deltas).toBeNull();
    await settle();
    const e = st().trail.find((x) => x.summary.includes('Seating terrace'))!;
    expect(e.deltas!.length).toBeGreaterThan(0);
    expect(e.deltas!.some((d) => d.metricId === 'surface_temp.seating' && d.delta < 0)).toBe(true);
  });
});

describe('AI initiative enforcement', () => {
  it('defaults to question-first outside study mode and asks after an edit', async () => {
    expect(st().initiative).toBe('question-first');
    st().dispatch({ type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' });
    await settle();
    await new Promise((r) => setTimeout(r, 0));
    await waitFor(() => !!st().critic.last);
    expect(st().critic.last!.reason).toMatch(/after each recalculated edit/);
    expect(st().critic.last!.response.suggestions).toHaveLength(0);
  });

  it('cannot suggest outside the selected level', async () => {
    await st().requestCritic('suggest');
    expect(st().critic.last).toBeNull();
    expect(st().notice).toMatch(/does not permit/);
    st().setInitiative('off');
    await st().requestCritic('question');
    expect(st().critic.last).toBeNull();
  });

  it('suggest-on-request offers previewable, validated suggestions that need explicit acceptance', async () => {
    st().setInitiative('suggest-on-request');
    await st().requestCritic('suggest');
    const r = st().critic.last!.response;
    expect(r.suggestions.length).toBeGreaterThan(0);
    expect(r.suggestions.length).toBeLessThanOrEqual(3);
    const before = st().design;
    st().previewSuggestion(r.suggestions[0]!);
    expect(st().preview).not.toBeNull();
    expect(st().design).toBe(before); // preview applies nothing
    st().acceptPreview();
    expect(st().design).not.toBe(before);
    expect(st().trail.some((e) => e.decision === 'accepted')).toBe(true);
    st().undoStep(); // accepted suggestions are undoable
    expect(designStateHash(st().design!)).toBe(designStateHash(before!));
  });

  it('protected objects are never targeted by AI suggestions', async () => {
    st().toggleProtected('seating-terrace');
    st().setInitiative('suggest-on-request');
    await st().requestCritic('suggest');
    const r = st().critic.last!.response;
    expect(
      r.suggestions.some((s) => s.action.type === 'set_material' && s.action.surfaceId === 'seating-terrace'),
    ).toBe(false);
    // Even a hand-built preview of a protected target is refused.
    st().previewSuggestion({
      id: 'x',
      label: 'x',
      rationale: 'x',
      action: { type: 'set_material', surfaceId: 'seating-terrace', material: 'planted_ground' },
      expectedDirection: [],
      requiresSimulation: true,
    });
    expect(st().preview).toBeNull();
  });

  it('every initiative change is logged', () => {
    st().setInitiative('explain');
    st().setInitiative('suggest-on-request');
    const ev = st().events.filter((e) => e.type === 'initiative_change');
    expect(ev.map((e) => e.data.level)).toEqual(['question-first', 'explain', 'suggest-on-request']);
  });

  it('works with the external AI selected but unavailable (falls back, says so)', async () => {
    st().setProvider('external');
    st().setInitiative('explain');
    await st().requestCritic('compare');
    expect(st().critic.last!.actor).toBe('Local Critic');
    expect(st().critic.last!.notes.join(' ')).toMatch(/External AI unavailable/);
  });
});

describe('replay of a live session', () => {
  it('reconstructs every recorded design-state hash', async () => {
    st().dispatch({
      type: 'add_canopy',
      canopy: {
        id: 'canopy-1',
        label: 'C',
        x: 11,
        z: 10,
        width: 6,
        depth: 6,
        rotationDeg: 0,
        height: 3.5,
        transmittance: 0.2,
      },
    });
    st().dispatch({ type: 'update_canopy', id: 'canopy-1', patch: { x: 12 } });
    st().toggleProtected('canopy-1');
    st().undoStep();
    st().redoStep();
    st().resetToBaseline();
    st().undoStep();
    st().dispatch({ type: 'set_material', surfaceId: 'south-forecourt', material: 'light_permeable' });
    const { frames, warnings } = reconstruct(st().scenario!, st().events);
    expect(warnings).toEqual([]);
    const checked = frames.filter((f) => f.recordedHash !== null);
    expect(checked.length).toBeGreaterThanOrEqual(8);
    expect(checked.every((f) => f.hashMatches)).toBe(true);
    expect(frames.at(-1)!.designStateHash).toBe(designStateHash(st().design!));
  });
});

async function waitFor(cond: () => boolean, ms = 3000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
}
