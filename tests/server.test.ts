import { describe, expect, it } from 'vitest';
import { extractJson, handleCriticRequest, rateLimited } from '../server/critic-handler';
import { buildCriticContext } from '../src/lib/critic/context';
import { localCritic } from '../src/lib/critic/local';
import { runSimulation } from '../src/lib/simulation/engine';
import { baseline } from './helpers';

function ctxJson() {
  const { scenario, design } = baseline();
  const r = runSimulation({ scenario, design, presetId: 'summer-afternoon', hour: 15 });
  return buildCriticContext({
    mode: 'compare',
    scenario,
    design,
    presetId: 'summer-afternoon',
    hour: 15,
    baseline: r,
    current: r,
    priority: '',
    nextIds: { tree: 'tree-1', canopy: 'canopy-1' },
    initiative: 'question-first',
    brief: [],
  });
}

describe('optional external critic route', () => {
  it('reports unavailable without a key and never calls the model', async () => {
    let called = false;
    const model = async () => {
      called = true;
      return {};
    };
    const health = await handleCriticRequest(
      { method: 'GET', path: '/health', body: '', clientKey: 'a' },
      {},
      model,
    );
    expect(health.json).toEqual({ available: false });
    const post = await handleCriticRequest(
      { method: 'POST', path: '/', body: JSON.stringify(ctxJson()), clientKey: 'a' },
      {},
      model,
    );
    expect(post.status).toBe(503);
    expect(called).toBe(false);
  });

  it('validates the request and the model output', async () => {
    const env = { ANTHROPIC_API_KEY: 'test-key' };
    const bad = await handleCriticRequest(
      { method: 'POST', path: '/', body: '{"mode":"x"}', clientKey: 'b' },
      env,
      async () => ({}),
    );
    expect(bad.status).toBe(400);
    const junk = await handleCriticRequest(
      { method: 'POST', path: '/', body: JSON.stringify(ctxJson()), clientKey: 'c' },
      env,
      async () => ({ hello: 'world' }),
    );
    expect(junk.status).toBe(502);
    const ok = await handleCriticRequest(
      { method: 'POST', path: '/', body: JSON.stringify(ctxJson()), clientKey: 'd' },
      env,
      async (c) => localCritic(c),
    );
    expect(ok.status).toBe(200);
  });

  it('rate-limits per client and caps body size', async () => {
    const t = 1_000_000;
    for (let i = 0; i < 12; i++) expect(rateLimited('rl', t + i)).toBe(false);
    expect(rateLimited('rl', t + 20)).toBe(true);
    expect(rateLimited('rl', t + 61_000)).toBe(false);
    const big = await handleCriticRequest(
      { method: 'POST', path: '/', body: 'x'.repeat(70_000), clientKey: 'e' },
      { ANTHROPIC_API_KEY: 'k' },
    );
    expect(big.status).toBe(413);
  });

  it('extracts JSON from model text robustly', () => {
    expect(extractJson('Sure:\n{"a":1}\nThanks')).toEqual({ a: 1 });
    expect(() => extractJson('no json here')).toThrow();
  });
});
