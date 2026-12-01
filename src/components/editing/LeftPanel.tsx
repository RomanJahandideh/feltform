import { useState } from 'react';
import { useStore } from '../../lib/state/store';
import type { DesignAction, MaterialId } from '../../lib/schemas';
import { MATERIAL_IDS } from '../../lib/schemas';
import { canopyClass, materialLabel, validateAction } from '../../lib/state/actions';
import PropertiesPanel from './PropertiesPanel';
import BriefPanel from './BriefPanel';
import PredictionPanel from './PredictionPanel';

const TREE_SIZES = [
  { label: 'Small', d: 3 },
  { label: 'Medium', d: 6 },
  { label: 'Large', d: 9 },
];

/** First valid spot from a fixed list, so keyboard users can add objects without the 3D view. */
// First spot sits just sun-side (south-west) of the seating zone so a new canopy shades the seats.
const SPOTS: Array<[number, number]> = [
  [8, 11],
  [10, -2],
  [2, 18],
  [-10, 12],
  [14, 26],
  [-14, -12],
  [8, -32],
  [-4, 28],
  [16, 0],
];

export default function LeftPanel() {
  const scenario = useStore((s) => s.scenario)!;
  const design = useStore((s) => s.design)!;
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  const dispatch = useStore((s) => s.dispatch);
  const setNotice = useStore((s) => s.setNotice);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const undoStep = useStore((s) => s.undoStep);
  const redoStep = useStore((s) => s.redoStep);
  const reset = useStore((s) => s.resetToBaseline);
  const nextId = useStore((s) => s.nextObjectId);
  const mode = useStore((s) => s.mode);
  const prot = new Set(design.protectedIds);
  const [showBrief, setShowBrief] = useState(true);

  const add = (make: (x: number, z: number) => DesignAction) => {
    for (const [x, z] of SPOTS) {
      const a = make(x, z);
      if (validateAction(scenario, design, a).ok) {
        const r = dispatch(a);
        if (!r.ok) setNotice(r.reason);
        return;
      }
    }
    setNotice('No free default location: move or remove an object first.');
  };

  const item = (id: string, label: string, kind: string) => (
    <li key={id}>
      <button aria-current={selectedId === id} onClick={() => select(id)}>
        <span>
          {prot.has(id) && (
            <span aria-label="protected, human-only" title="Protected: AI may not change this" role="img">
              🔒{' '}
            </span>
          )}
          {label}
        </span>
        <span className="kind">{kind}</span>
      </button>
    </li>
  );

  return (
    <>
      <section className="section" aria-labelledby="lib-h">
        <h2 id="lib-h">Add</h2>
        <div className="inline">
          {TREE_SIZES.map((t) => (
            <button
              key={t.label}
              className="btn small"
              disabled={mode === 'experience'}
              onClick={() =>
                add((x, z) => ({
                  type: 'add_tree',
                  tree: {
                    id: nextId('tree'),
                    label: `New tree (${t.label.toLowerCase()} canopy)`,
                    x,
                    z,
                    canopyDiameter: t.d,
                    density: 0.7,
                    existing: false,
                  },
                }))
              }
            >
              + {t.label} canopy tree
            </button>
          ))}
          <button
            className="btn small"
            disabled={mode === 'experience'}
            onClick={() =>
              add((x, z) => ({
                type: 'add_canopy',
                canopy: {
                  id: nextId('canopy'),
                  label: 'Shade canopy',
                  x,
                  z,
                  width: 6,
                  depth: 6,
                  rotationDeg: 0,
                  height: 3.5,
                  transmittance: 0.2,
                },
              }))
            }
          >
            + Shade canopy
          </button>
        </div>
        <p className="field-hint">
          Objects appear at the first free spot; drag them in the 3D view or type coordinates below.
        </p>
      </section>

      <section className="section" aria-labelledby="hist-h">
        <h2 id="hist-h">History</h2>
        <div className="inline">
          <button
            className="btn small"
            onClick={undoStep}
            disabled={!undo.length}
            aria-keyshortcuts="Control+Z"
          >
            Undo
          </button>
          <button
            className="btn small"
            onClick={redoStep}
            disabled={!redo.length}
            aria-keyshortcuts="Control+Y"
          >
            Redo
          </button>
          <button
            className="btn small danger"
            onClick={() =>
              window.confirm('Reset the design to the baseline? (You can undo this.)') && reset()
            }
          >
            Reset to baseline
          </button>
        </div>
        <p className="field-hint">
          {undo.length ? `Last change: ${undo.at(-1)!.label}` : 'Baseline design (no edits yet).'}
        </p>
      </section>

      <PredictionPanel />

      <section className="section" aria-labelledby="obj-h">
        <h2 id="obj-h">Objects</h2>
        <ul className="object-list" aria-label="Design objects">
          {design.trees.map((t) => item(t.id, t.label, `tree · ${canopyClass(t.canopyDiameter)}`))}
          {design.canopies.map((c) => item(c.id, c.label, 'canopy'))}
          {scenario.surfaces.map((s) =>
            item(
              s.id,
              s.label,
              materialLabel(design.surfaces.find((x) => x.id === s.id)?.material ?? s.material),
            ),
          )}
          {scenario.buildings.map((b) => item(b.id, b.label, b.editable ? 'massing' : 'fixed'))}
        </ul>
      </section>

      <PropertiesPanel />

      <section className="section">
        <button className="btn small" aria-expanded={showBrief} onClick={() => setShowBrief((v) => !v)}>
          {showBrief ? '▾' : '▸'} Design brief and constraints
        </button>
        {showBrief && <BriefPanel />}
      </section>
    </>
  );
}

export const MATERIAL_OPTIONS: MaterialId[] = [...MATERIAL_IDS];
