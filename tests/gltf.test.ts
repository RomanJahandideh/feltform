// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildExportScene, exportGltf } from '../src/lib/exchange/gltf';
import { applyAction } from '../src/lib/state/actions';
import { baseline } from './helpers';

describe('glTF export (browser environment)', () => {
  it('exports geometry with FeltForm IDs as node names', async () => {
    const { scenario, design } = baseline();
    const d = applyAction(
      design,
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
      'd1',
    );
    const scene = buildExportScene(scenario, d);
    expect(scene.children.map((c) => c.name)).toEqual(
      expect.arrayContaining(['studio-block', 'tree-west-1', 'canopy-1']),
    );
    const gltf = JSON.parse(await exportGltf(scenario, d)) as {
      asset: { version: string };
      nodes: Array<{ name: string }>;
    };
    expect(gltf.asset.version).toBe('2.0');
    expect(gltf.nodes.map((n) => n.name)).toContain('canopy-1');
  });
});
