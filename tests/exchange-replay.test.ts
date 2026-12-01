import { describe, expect, it } from 'vitest';
import {
  fromFeltformJson,
  fromGeoJSON,
  toFeltformJson,
  toGeoJSON,
  zoneMetricsCsv,
} from '../src/lib/exchange';
import {
  analysisCsv,
  makeBundle,
  migrateSession,
  MigrationError,
  reconstruct,
  redactSession,
  summarize,
} from '../src/lib/replay';
import { csvField, eventsToCsv, trailToCsv } from '../src/lib/export';
import { applyAction } from '../src/lib/state/actions';
import { runSimulation } from '../src/lib/simulation/engine';
import { ENGINE_VERSION } from '../src/lib/simulation/config';
import { makeEvent } from '../src/lib/logging/eventLog';
import type { Design, SavedSession } from '../src/lib/schemas';
import { baseline } from './helpers';

function edited(): Design {
  const { design } = baseline();
  let d = applyAction(
    design,
    {
      type: 'add_tree',
      tree: { id: 'tree-1', label: 'New', x: 6, z: 18, canopyDiameter: 7, density: 0.7, existing: false },
    },
    'd1',
  );
  d = applyAction(
    d,
    {
      type: 'add_canopy',
      canopy: {
        id: 'canopy-1',
        label: 'C',
        x: 11,
        z: 10,
        width: 8,
        depth: 6,
        rotationDeg: 30,
        height: 3.5,
        transmittance: 0.15,
      },
    },
    'd2',
  );
  d = applyAction(
    d,
    { type: 'set_material', surfaceId: 'south-forecourt', material: 'planted_ground' },
    'd3',
  );
  d = applyAction(
    d,
    { type: 'update_building', id: 'studio-block', patch: { height: 20, setback: 3 } },
    'd4',
  );
  return { ...d, protectedIds: ['canopy-1'] };
}

const strip = (d: Design) => ({
  t: d.trees,
  c: d.canopies,
  s: d.surfaces,
  b: d.buildings,
  p: [...d.protectedIds].sort(),
});

describe('professional exchange', () => {
  it('.feltform.json round trip keeps stable IDs and parameters', () => {
    const { scenario } = baseline();
    const d = edited();
    const out = fromFeltformJson(JSON.stringify(toFeltformJson(scenario, d)), scenario);
    expect(out.report.errors).toEqual([]);
    expect(strip(out.design!)).toEqual(strip(d));
  });

  it('GeoJSON round trip keeps stable IDs, with local-CRS metadata', () => {
    const { scenario } = baseline();
    const d = edited();
    const gj = toGeoJSON(scenario, d);
    expect(gj.feltform.crsLabel).toMatch(/Local plan metres/);
    expect(gj.feltform.units).toBe('m');
    const out = fromGeoJSON(JSON.stringify(gj), scenario);
    expect(out.report.errors).toEqual([]);
    expect(strip(out.design!)).toEqual(strip(d));
  });

  it('gives human-readable errors for unsupported geometry and missing IDs', () => {
    const { scenario } = baseline();
    const bad = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [1, 1],
            ],
          },
          properties: { feltformId: 't9', kind: 'tree' },
        },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { kind: 'tree' } },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [0, 0] },
          properties: { feltformId: 'x', kind: 'bench' },
        },
      ],
    };
    const out = fromGeoJSON(JSON.stringify(bad), scenario);
    expect(out.design).toBeNull();
    expect(out.report.errors.join('\n')).toMatch(/LineString geometry is not supported for trees; use Point/);
    expect(out.report.errors.join('\n')).toMatch(/missing "feltformId"/);
    expect(out.report.errors.join('\n')).toMatch(/unsupported kind "bench"/);
  });

  it('constraint violations in imported files are reported, not silently applied', () => {
    const { scenario } = baseline();
    const doc = toFeltformJson(scenario, edited());
    doc.objects.trees[0]!.canopyDiameter = 50;
    const out = fromFeltformJson(JSON.stringify(doc), scenario);
    expect(out.design).toBeNull();
    expect(out.report.errors.join(' ')).toMatch(/Canopy diameter out of range/);
  });

  it('zone metric CSV carries provenance columns', () => {
    const { scenario, design } = baseline();
    const r = runSimulation({ scenario, design, presetId: 'summer-afternoon', hour: 15 });
    const csv = zoneMetricsCsv(scenario, r, 'Summer Afternoon');
    expect(csv.split('\n')[0]).toBe(
      'scenario,scenario_version,preset,engine_version,input_hash,metric_id,label,zone,value,unit,confidence',
    );
    expect(csv).toMatch(/normalized proxy \(0-1\)/);
  });
});

function v2Session(): SavedSession {
  const { scenario, design } = baseline();
  const e = (seq: number, type: Parameters<typeof makeEvent>[3], data = {}) =>
    makeEvent(seq, seq * 1000, 's-test', type, data);
  return {
    version: 2,
    scenarioId: scenario.id,
    sessionId: 's-test',
    design,
    comparison: design,
    undo: [],
    redo: [],
    trail: [
      {
        id: 'tr-1',
        t: 1000,
        actor: 'Human',
        summary: 'Answer: my private thoughts',
        evidence: [],
        decision: 'answered',
        deltas: [],
        uncertainty: '',
        objectIds: [],
      },
    ],
    events: [
      e(0, 'session_start'),
      e(1, 'critic_answer', { length: 19 }),
      e(2, 'undo'),
      e(3, 'suggestion_reject'),
    ],
    presetId: 'summer-afternoon',
    hour: 15,
    priority: 'my secret priority',
    designCounter: 0,
    initiative: 'question-first',
    stakeholders: [],
    deliberations: [
      {
        id: 'dl-1',
        relatedEvidenceIds: [],
        stakeholderIds: [],
        status: 'unresolved',
        note: 'private note',
        decidedBy: 'Alex',
        createdAtSessionMs: 5,
      },
    ],
    brief: [
      { id: 'brief-1', kind: 'intention', text: 'secret intent', protected: true, status: 'user-entered' },
    ],
    predictions: [],
    studyCondition: null,
  };
}

describe('session migration, replay and analysis', () => {
  it('migrates version 1 sessions explicitly and rejects unknown versions', () => {
    const s = v2Session();
    const {
      initiative: _i,
      stakeholders: _s,
      deliberations: _d,
      brief: _b,
      predictions: _p,
      studyCondition: _c,
      ...v1rest
    } = s;
    const v1 = { ...v1rest, version: 1 };
    const m = migrateSession(v1);
    expect(m.migratedFrom).toBe(1);
    expect(m.session.version).toBe(2);
    expect(m.session.initiative).toBe('question-first');
    expect(m.session.design).toEqual(s.design);
    expect(() => migrateSession({ ...s, version: 99 })).toThrow(MigrationError);
    expect(() => migrateSession({ ...s, version: 99 })).toThrow(/Unsupported session version/);
    expect(() => migrateSession('nope')).toThrow(/expected a JSON object/);
    expect(() => migrateSession({ ...s, events: 'broken' })).toThrow(/failed validation/);
  });

  it('accepts export bundles', () => {
    const { scenario } = baseline();
    const b = makeBundle(v2Session(), scenario, ENGINE_VERSION, 10, false);
    expect(migrateSession(JSON.parse(JSON.stringify(b))).session.sessionId).toBe('s-test');
  });

  it('summaries never change the raw log', () => {
    const s = v2Session();
    const deepFreeze = <T>(o: T): T => {
      Object.freeze(o);
      for (const v of Object.values(o as object))
        if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
      return o;
    };
    const events = deepFreeze(structuredClone(s.events));
    const before = JSON.stringify(events);
    const sum = summarize(events);
    expect(JSON.stringify(events)).toBe(before);
    expect(sum.suggestions.rejected).toBe(1);
    expect(sum.undos).toBe(1);
    const { scenario } = baseline();
    const csv = analysisCsv(reconstruct(scenario, events).frames);
    expect(csv.split('\n')[0]).toMatch(/^event_index,seq,t_ms,type,actor/);
    expect(JSON.stringify(events)).toBe(before);
  });

  it('replay flags integrity problems instead of hiding them', () => {
    const { scenario } = baseline();
    const s = v2Session();
    const events = [
      ...s.events,
      makeEvent(9, 500, 's-test', 'object_add', {
        actionJson: '{"type":"add_tree"}',
        designHash: 'ffffffff',
      }),
    ];
    const { warnings } = reconstruct(scenario, events);
    expect(warnings.join('\n')).toMatch(/Sequence gap/);
    expect(warnings.join('\n')).toMatch(/Time goes backwards/);
    expect(warnings.join('\n')).toMatch(/no replayable action/);
    expect(warnings.join('\n')).toMatch(/differs from recorded/);
  });

  it('redaction removes typed free text but keeps structure', () => {
    const r = redactSession(v2Session());
    const text = JSON.stringify(r);
    for (const secret of [
      'my private thoughts',
      'my secret priority',
      'private note',
      'secret intent',
      'Alex',
    ])
      expect(text).not.toContain(secret);
    expect(r.events).toHaveLength(4);
    expect(r.trail[0]!.decision).toBe('answered');
  });
});

describe('CSV export', () => {
  it('quotes fields and neutralises spreadsheet formulas', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField(-3)).toBe('-3');
    const s = v2Session();
    expect(eventsToCsv(s.events).split('\n')[0]).toBe('seq,t_ms,session_id,type,data.length');
    expect(trailToCsv(s.trail)).toMatch(/Human,answered/);
  });
});
