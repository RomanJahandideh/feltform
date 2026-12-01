import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fromFeltformJson, fromGeoJSON, toFeltformJson, toGeoJSON } from '../src/lib/exchange';
import { applyAction } from '../src/lib/state/actions';
import { baseline } from './helpers';

/**
 * The files in examples/professional-exchange are generated from code. Regenerate with
 *   UPDATE_EXAMPLES=1 npx vitest run tests/examples.test.ts
 * They describe the FICTIONAL scenario with a synthetic intervention, not real project data.
 */
const DIR = resolve(__dirname, '../examples/professional-exchange');

function exampleDesign() {
  const { design } = baseline();
  let d = applyAction(
    design,
    {
      type: 'add_canopy',
      canopy: {
        id: 'canopy-1',
        label: 'Example seating canopy',
        x: 7.8,
        z: 11.2,
        width: 8,
        depth: 6,
        rotationDeg: 0,
        height: 3.5,
        transmittance: 0.15,
      },
    },
    'ex-1',
  );
  d = applyAction(
    d,
    { type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' },
    'ex-2',
  );
  d = applyAction(
    d,
    {
      type: 'add_tree',
      tree: {
        id: 'tree-1',
        label: 'Example new tree',
        x: 2,
        z: 18,
        canopyDiameter: 7,
        density: 0.7,
        existing: false,
      },
    },
    'ex-3',
  );
  return { ...d, protectedIds: ['tree-west-1'] };
}

describe('professional exchange examples', () => {
  it('committed examples match the generator and import cleanly', () => {
    const { scenario } = baseline();
    const d = exampleDesign();
    const files = {
      'north-campus-commons.example.feltform.json':
        JSON.stringify(toFeltformJson(scenario, d), null, 2) + '\n',
      'north-campus-commons.example.geojson': JSON.stringify(toGeoJSON(scenario, d), null, 2) + '\n',
    };
    if (process.env.UPDATE_EXAMPLES) {
      mkdirSync(DIR, { recursive: true });
      for (const [f, t] of Object.entries(files)) writeFileSync(resolve(DIR, f), t);
    }
    for (const [f, t] of Object.entries(files)) {
      const p = resolve(DIR, f);
      expect(existsSync(p), `${f} missing; run with UPDATE_EXAMPLES=1`).toBe(true);
      expect(readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).toBe(t);
    }
    expect(
      fromFeltformJson(files['north-campus-commons.example.feltform.json'], scenario).report.errors,
    ).toEqual([]);
    expect(fromGeoJSON(files['north-campus-commons.example.geojson'], scenario).report.errors).toEqual([]);
  });
});
