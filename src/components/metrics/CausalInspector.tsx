import { useMemo } from 'react';
import { useStore } from '../../lib/state/store';
import type { LayerId } from '../../lib/schemas';
import { LayerInfo } from '../../lib/schemas';
import { inspectPoint, minimalCounterfactual, sensitivity } from '../../lib/simulation/inspector';
import { attributePoint } from '../../lib/simulation/attribution';
import { validityRange } from '../../lib/evidence/ledger';
import { pointEvidenceId } from '../../lib/evidence/ledger';
import { layerTerm } from '../../lib/terms';
import { EvidenceLink } from './EvidenceTab';

function SignedBar({ value, scale }: { value: number; scale: number }) {
  const w = Math.min(50, (Math.abs(value) / scale) * 50);
  return (
    <div
      style={{ position: 'relative', height: 8, background: 'var(--line-soft)', borderRadius: 3 }}
      aria-hidden="true"
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: -2,
          bottom: -2,
          width: 1,
          background: 'var(--muted)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: value >= 0 ? '50%' : `${50 - w}%`,
          width: `${w}%`,
          background: value >= 0 ? 'var(--coral)' : 'var(--teal)',
          borderRadius: 3,
        }}
      />
    </div>
  );
}

/** Point to inspect for a selected object (a representative spot on or beside it). */
function objectPoint(
  id: string,
  s: ReturnType<typeof useStore.getState>,
): { x: number; z: number; label: string } | null {
  const d = s.design!;
  const sc = s.scenario!;
  const t = d.trees.find((x) => x.id === id);
  if (t) return { x: t.x, z: t.z, label: t.label };
  const c = d.canopies.find((x) => x.id === id);
  if (c) return { x: c.x, z: c.z, label: c.label };
  const sf = sc.surfaces.find((x) => x.id === id);
  if (sf)
    return { x: (sf.rect.minX + sf.rect.maxX) / 2, z: (sf.rect.minZ + sf.rect.maxZ) / 2, label: sf.label };
  const b = sc.buildings.find((x) => x.id === id);
  if (b) {
    const r = b.footprint;
    const mid = (r.minZ + r.maxZ) / 2;
    return b.setbackEdge === 'west'
      ? { x: r.minX - 3, z: mid, label: `beside ${b.label}` }
      : { x: r.maxX + 3, z: mid, label: `beside ${b.label}` };
  }
  return null;
}

export default function CausalInspector() {
  const s = useStore();
  const { scenario, design, comparison, presetId, hour, current, inspectedCell, selectedId, trail, layer } =
    s;
  const target = useMemo(() => {
    if (inspectedCell)
      return {
        ...inspectedCell,
        label: `point (${inspectedCell.x.toFixed(1)}, ${inspectedCell.z.toFixed(1)})`,
      };
    if (selectedId) return objectPoint(selectedId, useStore.getState());
    return null;
    // design is a dependency so a moved object refreshes its inspection point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectedCell, selectedId, design]);
  const L: LayerId = layer === 'none' || layer === 'uncertainty' ? 'heatStress' : layer;

  const data = useMemo(() => {
    if (!target || !scenario || !design) return null;
    const insp = inspectPoint(scenario, design, comparison, presetId, hour, target.x, target.z, L);
    if (!insp.open) return { insp, sens: [], cf: null, attr: [] };
    const ids = { tree: s.nextObjectId('tree'), canopy: s.nextObjectId('canopy') };
    const sens = sensitivity(scenario, design, presetId, hour, target.x, target.z, L, ids);
    const cf = minimalCounterfactual(sens, L);
    const attr = comparison
      ? attributePoint(scenario, comparison, design, trail, presetId, hour, target.x, target.z)
      : [];
    return { insp, sens, cf, attr };
    // nextObjectId is stable; recompute when the design or inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, scenario, design, comparison, presetId, hour, L, trail]);

  if (!target)
    return (
      <section className="section card" aria-labelledby="ci-h">
        <h2 id="ci-h">Causal evidence inspector</h2>
        <p className="field-hint">
          Click a point on the ground (3D or plan) or select an object to ask: why here, compared with what,
          what changed, what if, how certain.
        </p>
      </section>
    );
  if (!data) return null;
  const { insp, sens, cf, attr } = data;
  const scale = Math.max(
    0.05,
    ...insp.factors.map((f) => Math.abs(f.value)),
    ...sens.map((x) => Math.abs(x.delta)),
  );

  return (
    <section className="section card" aria-labelledby="ci-h" data-testid="causal-inspector">
      <h2 id="ci-h">Causal evidence inspector</h2>
      <p>
        <strong>{target.label}</strong> · {layerTerm(L, s.lang)}{' '}
        <span className="unit">({LayerInfo[L].unit})</span>{' '}
        <button className="btn small" onClick={() => s.setInspectedCell(null)}>
          Clear
        </button>
      </p>
      {!insp.open ? (
        <p className="field-hint">This point is inside a building; there is no ground value here.</p>
      ) : (
        <>
          <h3>Why here?</h3>
          <p className="field-hint">
            Terms of the documented proxy equation at this point: contributed within this proxy model (not a
            claim about the real site).
          </p>
          {insp.factors.map((f) => (
            <div key={f.id} className="metric-row">
              <span>{f.label}</span>
              <span className="val">
                {f.value >= 0 ? '+' : '−'}
                {Math.abs(f.value).toFixed(3)}
              </span>
              <div style={{ gridColumn: '1 / -1' }}>
                <SignedBar value={f.value} scale={scale} />
              </div>
            </div>
          ))}
          {insp.clamped && <p className="field-hint">The sum is clamped to the 0-1 proxy range.</p>}

          <h3>Compared with what?</h3>
          <p>
            Comparison point:{' '}
            <span className="val">{insp.baselineValue === null ? 'n/a' : insp.baselineValue.toFixed(3)}</span>{' '}
            · current: <span className="val">{insp.value.toFixed(3)}</span>{' '}
            {current && (
              <EvidenceLink id={pointEvidenceId(current.inputHash, target.x, target.z, 'heatStress')} />
            )}
          </p>

          <h3>What changed?</h3>
          {attr.length ? (
            <ul style={{ paddingLeft: 16 }}>
              {attr.map((a) => (
                <li key={a.objectId}>
                  <strong>{a.label}</strong> ({a.change}): {a.reasons.join('; ')}
                  {a.lastAction && (
                    <span className="field-hint">
                      {' '}
                      · last action: {a.lastAction} · {a.actor}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">
              No edited object is geometrically linked to this point (geometric attribution heuristic).
            </p>
          )}

          <h3>What if? (local sensitivity)</h3>
          <p className="field-hint">
            Each row re-runs the engine at this point with exactly one input changed. Positive = the proxy
            goes up.
          </p>
          {sens.map((x) => (
            <div key={x.id} className="metric-row">
              <span>
                {x.label}
                <br />
                <span className="unit">{x.perturbation}</span>
              </span>
              <span className="val">
                {x.delta >= 0 ? '+' : '−'}
                {Math.abs(x.delta).toFixed(3)}
              </span>
              <div style={{ gridColumn: '1 / -1' }}>
                <SignedBar value={x.delta} scale={scale} />
              </div>
            </div>
          ))}
          {cf && cf.action && (
            <button
              className="btn small primary"
              data-testid="what-if-preview"
              disabled={!!s.preview}
              onClick={() =>
                s.previewSuggestion(
                  {
                    id: `whatif-${cf.id}`,
                    label: `What if: ${cf.perturbation}`,
                    rationale: `Local sensitivity at this point: ${cf.delta.toFixed(3)} on ${LayerInfo[L].proxyLabel}.`,
                    action: cf.action!,
                    expectedDirection: [],
                    requiresSimulation: true,
                  },
                  'what-if',
                  'Human',
                )
              }
            >
              Preview minimal what-if: {cf.perturbation}
            </button>
          )}
          {s.preview?.origin === 'what-if' && (
            <div className="preview-bar" role="region" aria-label="What-if preview">
              <strong>What-if preview</strong> (not applied): {s.preview.suggestion.label}
              <div className="inline" style={{ marginTop: 6 }}>
                <button className="btn small primary" onClick={s.acceptPreview}>
                  Apply
                </button>
                <button className="btn small" onClick={s.rejectPreview}>
                  Discard
                </button>
              </div>
            </div>
          )}

          <h3>How certain?</h3>
          <p>
            Confidence: <span className={insp.confidence === 'low' ? 'uncert' : ''}>{insp.confidence}</span>
          </p>
          {insp.uncertaintyReasons.length > 0 && (
            <ul className="uncert" style={{ paddingLeft: 16 }}>
              {insp.uncertaintyReasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          <p className="field-hint">{scenario && validityRange(scenario)}</p>
        </>
      )}
    </section>
  );
}
