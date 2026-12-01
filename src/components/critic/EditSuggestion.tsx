import { useState } from 'react';
import type { DesignAction, MaterialId } from '../../lib/schemas';
import { MATERIAL_IDS } from '../../lib/schemas';
import { materialLabel } from '../../lib/state/actions';

/** Edit the numeric parameters of a suggested action before it is applied by the human. */
export default function EditSuggestion({
  action,
  onApply,
  onCancel,
}: {
  action: DesignAction;
  onApply: (a: DesignAction) => void;
  onCancel: () => void;
}) {
  const [a, setA] = useState<DesignAction>(action);
  const num = (label: string, value: number, step: number, set: (v: number) => void) => (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        data-testid={`edit-${label.toLowerCase().replace(/\W+/g, '-')}`}
      />
    </label>
  );
  let body: React.ReactNode = (
    <p className="field-hint">This suggestion has no editable parameters; accept or reject it.</p>
  );
  if (a.type === 'add_canopy') {
    const c = a.canopy;
    const up = (p: Partial<typeof c>) => setA({ ...a, canopy: { ...c, ...p } });
    body = (
      <>
        {num('X', c.x, 0.5, (x) => up({ x }))}
        {num('Z', c.z, 0.5, (z) => up({ z }))}
        {num('Width', c.width, 0.5, (width) => up({ width }))}
        {num('Depth', c.depth, 0.5, (depth) => up({ depth }))}
        {num('Transmittance', c.transmittance, 0.05, (transmittance) => up({ transmittance }))}
      </>
    );
  } else if (a.type === 'add_tree') {
    const t = a.tree;
    const up = (p: Partial<typeof t>) => setA({ ...a, tree: { ...t, ...p } });
    body = (
      <>
        {num('X', t.x, 0.5, (x) => up({ x }))}
        {num('Z', t.z, 0.5, (z) => up({ z }))}
        {num('Canopy diameter', t.canopyDiameter, 0.5, (canopyDiameter) => up({ canopyDiameter }))}
        {num('Density', t.density, 0.05, (density) => up({ density }))}
      </>
    );
  } else if (a.type === 'set_material') {
    body = (
      <label className="field">
        <span>Material</span>
        <select value={a.material} onChange={(e) => setA({ ...a, material: e.target.value as MaterialId })}>
          {MATERIAL_IDS.map((m) => (
            <option key={m} value={m}>
              {materialLabel(m)}
            </option>
          ))}
        </select>
      </label>
    );
  } else if (a.type === 'update_building') {
    body = (
      <>
        {a.patch.height !== undefined &&
          num('Height', a.patch.height, 1, (height) => setA({ ...a, patch: { ...a.patch, height } }))}
        {a.patch.setback !== undefined &&
          num('Setback', a.patch.setback, 0.5, (setback) => setA({ ...a, patch: { ...a.patch, setback } }))}
      </>
    );
  }
  return (
    <div className="card" aria-label="Edit suggestion before applying">
      {body}
      <div className="inline">
        <button className="btn primary small" onClick={() => onApply(a)} data-testid="apply-edited">
          Apply my edited version
        </button>
        <button className="btn small" onClick={onCancel}>
          Back
        </button>
      </div>
    </div>
  );
}
