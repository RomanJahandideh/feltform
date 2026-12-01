import { describe, expect, it } from 'vitest';
import { buildCriticContext, CriticContextSchema } from '../src/lib/critic/context';
import { localCritic, unsupportedTopics } from '../src/lib/critic/local';
import { isRejected, sanitizeCriticResponse } from '../src/lib/critic/sanitize';
import { checkAiAction, LEVEL_INFO, modeAllowed, policyFor } from '../src/lib/critic/initiative';
import { runCritic } from '../src/lib/critic/provider';
import { recordsForResult, pointRecord } from '../src/lib/evidence/ledger';
import { runSimulation } from '../src/lib/simulation/engine';
import { applyAction } from '../src/lib/state/actions';
import type { CriticMode, Design, InitiativeLevel, Scenario } from '../src/lib/schemas';
import { INITIATIVE_LEVELS } from '../src/lib/schemas';
import { baseline } from './helpers';

function setup(
  mode: CriticMode,
  opts: {
    initiative?: InitiativeLevel;
    edit?: boolean;
    presetId?: string;
    hour?: number;
    protectedIds?: string[];
  } = {},
) {
  const { scenario, design: base } = baseline();
  const presetId = opts.presetId ?? 'summer-afternoon';
  const hour = opts.hour ?? 15;
  let design: Design = { ...base, protectedIds: opts.protectedIds ?? [] };
  if (opts.edit)
    design = applyAction(
      design,
      { type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' },
      'd-1',
    );
  const b = runSimulation({ scenario, design: base, presetId, hour });
  const c = runSimulation({ scenario, design, presetId, hour });
  const ledger = [
    ...recordsForResult(b, scenario, presetId, 0),
    ...recordsForResult(c, scenario, presetId, 0),
  ];
  const point = mode === 'explain' ? { x: 11, z: 10 } : undefined;
  if (point) ledger.push(pointRecord(c, scenario, 11, 10, 'heatStress', 0, 'high', [], 0));
  const ctx = buildCriticContext({
    mode,
    scenario,
    design,
    presetId,
    hour,
    baseline: b,
    current: c,
    priority: '',
    point,
    nextIds: { tree: 'tree-1', canopy: 'canopy-1' },
    initiative: opts.initiative ?? 'suggest-on-request',
    brief: [],
  });
  return { scenario, design, ctx, known: new Set(ledger.map((r) => r.id)) };
}

describe('local critic grounding', () => {
  it('every evidence number equals the engine metric and cites valid evidence IDs', () => {
    const { ctx, known } = setup('compare', { edit: true });
    const r = localCritic(ctx);
    expect(r.observedEvidence.length).toBeGreaterThan(0);
    for (const e of r.observedEvidence) {
      expect(e.evidenceIds.length).toBeGreaterThan(0);
      for (const id of e.evidenceIds) expect(known.has(id)).toBe(true);
      const m = ctx.metrics.find((x) => x.id === e.metricId);
      if (m) {
        expect(Math.abs((e.after as number) - m.current)).toBeLessThan(0.006 + (m.unit === '%' ? 0.1 : 0));
        expect(Math.abs((e.before as number) - m.baseline)).toBeLessThan(0.006 + (m.unit === '%' ? 0.1 : 0));
      }
    }
    expect(r.question.trim().endsWith('?')).toBe(true);
    expect(r.question.split('?').filter((x) => x.trim()).length).toBe(1);
  });

  it('names the trade-off and never calls a design best, safe or fair', () => {
    const { ctx } = setup('compare', { edit: true });
    const r = localCritic(ctx);
    const text = JSON.stringify(r).toLowerCase();
    expect(text).not.toMatch(/\bbest design\b|\boptimal\b|\bis safe\b|\bfair\b/);
    expect(r.uncertainty).toMatch(/proxies/);
  });

  it('declines questions the proxy model cannot answer', () => {
    const { ctx } = setup('compare');
    const r = localCritic({
      ...ctx,
      userQuestion: 'What is the temperature in degrees Celsius and is it safe?',
    });
    expect(r.interpretation).toMatch(/cannot be answered/);
    expect(r.unsupportedClaims!.join(' ')).toMatch(/temperatures/);
    expect(unsupportedTopics('is this fair?')).toContain('fairness or equity');
  });

  it('explain mode decomposes the actual proxy terms at the point', () => {
    const { ctx } = setup('explain');
    const r = localCritic(ctx);
    expect(r.observedEvidence[0]!.metricId).toBe('point.heatStress');
    expect(r.interpretation).toMatch(/direct sun/);
  });

  it('uncertainty warnings propagate into the AI response', () => {
    const { ctx } = setup('compare', { presetId: 'warm-evening', hour: 18, edit: true });
    expect(localCritic(ctx).uncertainty).toMatch(/Low sun/);
  });

  it('the context sent to any provider holds no identifiers', () => {
    const { ctx } = setup('compare');
    const s = JSON.stringify(CriticContextSchema.parse(ctx));
    expect(s).not.toMatch(/sessionId|participant|heartRate|hrv/i);
  });
});

describe('sanitizer: untrusted AI output', () => {
  it('rejects responses with missing, unknown or unrelated evidence IDs', () => {
    const { ctx, known, scenario, design } = setup('compare', { edit: true });
    const good = localCritic(ctx);
    expect(isRejected(sanitizeCriticResponse(good, ctx, scenario, design, known))).toBe(false);
    const missing = {
      ...good,
      observedEvidence: good.observedEvidence.map((e) => ({ ...e, evidenceIds: [] })),
    };
    expect(isRejected(sanitizeCriticResponse(missing, ctx, scenario, design, known))).toBe(true);
    const unknown = {
      ...good,
      observedEvidence: good.observedEvidence.map((e) => ({
        ...e,
        evidenceIds: ['E:deadbeef:heat_stress.seating'],
      })),
    };
    expect(isRejected(sanitizeCriticResponse(unknown, ctx, scenario, design, known))).toBe(true);
    const e0 = good.observedEvidence[0]!;
    const other = ctx.metrics.find((m) => m.id !== e0.metricId)!;
    const unrelated = { ...good, observedEvidence: [{ ...e0, evidenceIds: [other.currentEvidenceId] }] };
    expect(isRejected(sanitizeCriticResponse(unrelated, ctx, scenario, design, known))).toBe(true);
  });

  it('rejects invented numbers and physical units', () => {
    const { ctx, known, scenario, design } = setup('compare', { edit: true });
    const good = localCritic(ctx);
    const wrong = { ...good, observedEvidence: [{ ...good.observedEvidence[0]!, after: 0.001 }] };
    expect(isRejected(sanitizeCriticResponse(wrong, ctx, scenario, design, known))).toBe(true);
    expect(
      isRejected(
        sanitizeCriticResponse(
          { ...good, interpretation: 'The seats will be 31 °C.' },
          ctx,
          scenario,
          design,
          known,
        ),
      ),
    ).toBe(true);
    expect(
      isRejected(
        sanitizeCriticResponse({ ...good, uncertainty: 'UTCI drops by 2.' }, ctx, scenario, design, known),
      ),
    ).toBe(true);
    expect(isRejected(sanitizeCriticResponse({ foo: 'bar' }, ctx, scenario, design, known))).toBe(true);
  });

  it('removes impossible or out-of-policy suggestions visibly', () => {
    const { ctx, known, scenario, design } = setup('suggest');
    const good = localCritic(ctx);
    expect(good.suggestions.length).toBeGreaterThan(0);
    const bad = {
      ...good,
      suggestions: [
        ...good.suggestions.slice(0, 1),
        {
          ...good.suggestions[0]!,
          id: 'bad',
          action: {
            type: 'add_tree',
            tree: {
              id: 'tree-1',
              label: 'x',
              x: -30,
              z: -20,
              canopyDiameter: 6,
              density: 0.5,
              existing: false,
            },
          },
        },
      ],
    };
    const out = sanitizeCriticResponse(bad, ctx, scenario, design, known);
    if (isRejected(out)) throw new Error(out.reason);
    expect(out.response.suggestions).toHaveLength(1);
    expect(out.dropped.join(' ')).toMatch(/inside/);
    const qf = { ...ctx, initiative: 'question-first' as const };
    const out2 = sanitizeCriticResponse(good, qf, scenario, design, known);
    if (isRejected(out2)) throw new Error(out2.reason);
    expect(out2.response.suggestions).toHaveLength(0);
    expect(out2.dropped.join(' ')).toMatch(/does not permit suggestions/);
  });

  it('protected objects can never be targeted', () => {
    const { ctx, known, scenario, design } = setup('suggest', { protectedIds: ['seating-terrace'] });
    const r = localCritic(ctx);
    expect(
      r.suggestions.some((s) => s.action.type === 'set_material' && s.action.surfaceId === 'seating-terrace'),
    ).toBe(false);
    const forced = {
      ...r,
      suggestions: [
        {
          ...r.suggestions[0]!,
          id: 'f',
          action: { type: 'set_material', surfaceId: 'seating-terrace', material: 'planted_ground' },
        },
      ],
    };
    const out = sanitizeCriticResponse(forced, ctx, scenario, design, known);
    if (isRejected(out)) throw new Error(out.reason);
    expect(out.response.suggestions).toHaveLength(0);
    expect(out.dropped.join(' ')).toMatch(/protected/);
  });
});

describe('initiative policy', () => {
  it('matches the documented level permissions', () => {
    expect(LEVEL_INFO.off.modes).toEqual([]);
    expect(modeAllowed('explain', 'question')).toBe(false);
    expect(modeAllowed('question-first', 'suggest')).toBe(false);
    expect(modeAllowed('suggest-on-request', 'suggest')).toBe(true);
    expect(LEVEL_INFO['model-led-study'].studyOnly).toBe(true);
    for (const l of INITIATIVE_LEVELS) {
      const p = policyFor(l, ['x']);
      const can = LEVEL_INFO[l].suggestions || LEVEL_INFO[l].modelLed;
      expect(checkAiAction(p, { type: 'set_material', surfaceId: 'route', material: 'dark_paving' }).ok).toBe(
        can,
      );
      expect(checkAiAction(p, { type: 'remove_tree', id: 'x' }).ok).toBe(false);
    }
  });
});

describe('provider fallback', () => {
  it('external output with bad evidence falls back to the local critic and says why', async () => {
    const { ctx, known, scenario, design } = setup('compare', { edit: true });
    const bogus = {
      ...localCritic(ctx),
      observedEvidence: [{ ...localCritic(ctx).observedEvidence[0]!, evidenceIds: ['E:fake:x'] }],
    };
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ ok: true, response: bogus }), { status: 200 })) as typeof fetch;
    const out = await runCritic('external', ctx, scenario as Scenario, design, known, fakeFetch);
    expect(out.actor).toBe('Local Critic');
    expect(out.notes[0]).toMatch(/rejected/);
  });

  it('grounded external output is accepted and labelled External AI', async () => {
    const { ctx, known, scenario, design } = setup('compare', { edit: true });
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ ok: true, response: localCritic(ctx) }), {
        status: 200,
      })) as typeof fetch;
    const out = await runCritic('external', ctx, scenario, design, known, fakeFetch);
    expect(out.actor).toBe('External AI');
  });
});
