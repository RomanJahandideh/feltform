import { useEffect, useState } from 'react';
import { useStore } from '../../lib/state/store';
import type { DesignAction, MaterialId } from '../../lib/schemas';
import { MATERIAL_IDS } from '../../lib/schemas';
import { canopyClass, materialLabel } from '../../lib/state/actions';

interface NumFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onCommit: (v: number) => void;
}

/** Slider + number box; commits on release / blur / Enter so each adjustment is one undo step. */
export function NumField({ label, value, min, max, step, unit, onCommit }: NumFieldProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (v: number) => {
    const c = Math.min(max, Math.max(min, Math.round(v / step) * step));
    const r = Math.round(c * 1000) / 1000;
    setDraft(r);
    if (r !== value) onCommit(r);
  };
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <label className="field" htmlFor={id}>
      <span>
        {label} {unit && <span className="unit">({unit})</span>}
      </span>
      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => setDraft(Number(e.target.value))}
        onBlur={() => commit(draft)}
        onKeyDown={(e) => e.key === 'Enter' && commit(draft)}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={draft}
        aria-label={`${label} slider`}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={() => commit(draft)}
        onKeyUp={(e) =>
          ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(
            e.key,
          ) && commit(draft)
        }
      />
    </label>
  );
}

export default function PropertiesPanel() {
  const scenario = useStore((s) => s.scenario)!;
  const design = useStore((s) => s.design)!;
  const selectedId = useStore((s) => s.selectedId);
  const dispatch = useStore((s) => s.dispatch);
  const setNotice = useStore((s) => s.setNotice);
  const toggleProtected = useStore((s) => s.toggleProtected);
  const nextId = useStore((s) => s.nextObjectId);
  const select = useStore((s) => s.select);
  const c = scenario.constraints;
  const run = (a: DesignAction) => {
    const r = dispatch(a);
    if (!r.ok) setNotice(r.reason);
  };
  if (!selectedId)
    return (
      <section className="section" aria-labelledby="prop-h">
        <h2 id="prop-h">Properties</h2>
        <p className="field-hint">Select an object in the list or the 3D view.</p>
      </section>
    );

  const isProt = design.protectedIds.includes(selectedId);
  const lock = (
    <label className="inline" style={{ margin: '8px 0' }}>
      <input
        type="checkbox"
        checked={isProt}
        onChange={() => toggleProtected(selectedId)}
        data-testid="protect-toggle"
      />
      <span>🔒 Protected (human-only): AI may never change it</span>
    </label>
  );

  const tree = design.trees.find((t) => t.id === selectedId);
  const canopy = design.canopies.find((x) => x.id === selectedId);
  const surface = scenario.surfaces.find((x) => x.id === selectedId);
  const building = scenario.buildings.find((x) => x.id === selectedId);

  return (
    <section className="section card" aria-labelledby="prop-h">
      <h2 id="prop-h">Properties</h2>
      {tree && (
        <>
          <p>
            <strong>{tree.label}</strong>{' '}
            <span className="unit">{canopyClass(tree.canopyDiameter)} (generic, no species)</span>
          </p>
          <NumField
            label="X (east)"
            unit="m"
            value={tree.x}
            min={-39}
            max={39}
            step={0.5}
            onCommit={(v) => run({ type: 'update_tree', id: tree.id, patch: { x: v } })}
          />
          <NumField
            label="Z (south)"
            unit="m"
            value={tree.z}
            min={-39}
            max={39}
            step={0.5}
            onCommit={(v) => run({ type: 'update_tree', id: tree.id, patch: { z: v } })}
          />
          <NumField
            label="Canopy diameter"
            unit="m"
            value={tree.canopyDiameter}
            min={c.tree.canopyDiameter[0]}
            max={c.tree.canopyDiameter[1]}
            step={0.5}
            onCommit={(v) => run({ type: 'update_tree', id: tree.id, patch: { canopyDiameter: v } })}
          />
          <NumField
            label="Canopy density"
            value={tree.density}
            min={c.tree.density[0]}
            max={c.tree.density[1]}
            step={0.05}
            onCommit={(v) => run({ type: 'update_tree', id: tree.id, patch: { density: v } })}
          />
          {lock}
          <div className="inline">
            <button
              className="btn small"
              onClick={() =>
                run({
                  type: 'add_tree',
                  tree: {
                    ...tree,
                    id: nextId('tree'),
                    label: `${tree.label} (copy)`,
                    x: Math.min(38, tree.x + 4),
                    existing: false,
                  },
                })
              }
            >
              Duplicate
            </button>
            <button className="btn small danger" onClick={() => run({ type: 'remove_tree', id: tree.id })}>
              Delete (undoable)
            </button>
          </div>
        </>
      )}
      {canopy && (
        <>
          <p>
            <strong>{canopy.label}</strong>
          </p>
          <NumField
            label="X (east)"
            unit="m"
            value={canopy.x}
            min={-39}
            max={39}
            step={0.5}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { x: v } })}
          />
          <NumField
            label="Z (south)"
            unit="m"
            value={canopy.z}
            min={-39}
            max={39}
            step={0.5}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { z: v } })}
          />
          <NumField
            label="Width"
            unit="m"
            value={canopy.width}
            min={c.canopy.width[0]}
            max={c.canopy.width[1]}
            step={0.5}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { width: v } })}
          />
          <NumField
            label="Depth"
            unit="m"
            value={canopy.depth}
            min={c.canopy.depth[0]}
            max={c.canopy.depth[1]}
            step={0.5}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { depth: v } })}
          />
          <NumField
            label="Rotation"
            unit="deg"
            value={canopy.rotationDeg}
            min={-180}
            max={180}
            step={5}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { rotationDeg: v } })}
          />
          <NumField
            label="Height"
            unit="m"
            value={canopy.height}
            min={c.canopy.height[0]}
            max={c.canopy.height[1]}
            step={0.25}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { height: v } })}
          />
          <NumField
            label="Sun transmittance"
            value={canopy.transmittance}
            min={c.canopy.transmittance[0]}
            max={c.canopy.transmittance[1]}
            step={0.05}
            onCommit={(v) => run({ type: 'update_canopy', id: canopy.id, patch: { transmittance: v } })}
          />
          {lock}
          <div className="inline">
            <button
              className="btn small"
              onClick={() =>
                run({
                  type: 'add_canopy',
                  canopy: {
                    ...canopy,
                    id: nextId('canopy'),
                    label: `${canopy.label} (copy)`,
                    x: Math.min(38, canopy.x + 6),
                  },
                })
              }
            >
              Duplicate
            </button>
            <button
              className="btn small danger"
              onClick={() => run({ type: 'remove_canopy', id: canopy.id })}
            >
              Delete (undoable)
            </button>
          </div>
        </>
      )}
      {surface && (
        <>
          <p>
            <strong>{surface.label}</strong>
          </p>
          <label className="field">
            <span>Material</span>
            <select
              value={design.surfaces.find((x) => x.id === surface.id)?.material ?? surface.material}
              onChange={(e) =>
                run({ type: 'set_material', surfaceId: surface.id, material: e.target.value as MaterialId })
              }
            >
              {MATERIAL_IDS.map((m) => (
                <option key={m} value={m}>
                  {materialLabel(m)}
                </option>
              ))}
            </select>
          </label>
          {lock}
        </>
      )}
      {building && (
        <>
          <p>
            <strong>{building.label}</strong>
          </p>
          {building.editable ? (
            <>
              <NumField
                label="Height"
                unit="m"
                value={design.buildings.find((b) => b.id === building.id)!.height}
                min={c.building.height[0]}
                max={c.building.height[1]}
                step={1}
                onCommit={(v) => run({ type: 'update_building', id: building.id, patch: { height: v } })}
              />
              <NumField
                label={`Setback (${building.setbackEdge} face)`}
                unit="m"
                value={design.buildings.find((b) => b.id === building.id)!.setback}
                min={c.building.setback[0]}
                max={c.building.setback[1]}
                step={0.5}
                onCommit={(v) => run({ type: 'update_building', id: building.id, patch: { setback: v } })}
              />
              <p className="field-hint">
                Heights above {c.calibrated.buildingHeightMax} m are allowed but outside the calibrated
                demonstration range (uncertainty rises).
              </p>
            </>
          ) : (
            <p className="field-hint">Fixed in this scenario.</p>
          )}
          {lock}
        </>
      )}
      <button className="btn small" onClick={() => select(null)}>
        Deselect
      </button>
    </section>
  );
}
