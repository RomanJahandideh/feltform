import { lazy, Suspense, useMemo, useState } from 'react';
import { useStore } from '../../lib/state/store';
import { LayerInfo } from '../../lib/schemas';
import { LAYER_RAMP, rampCss } from '../../lib/simulation/colors';
import { layerTerm } from '../../lib/terms';
import PlanView from '../comparison/PlanView';
import ExperienceOverlay from '../experience/ExperienceOverlay';

const SceneCanvas = lazy(() => import('./SceneCanvas'));

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function Legend({ diff }: { diff: boolean }) {
  const layer = useStore((s) => s.layer);
  const mode = useStore((s) => s.mode);
  const diffView = useStore((s) => s.diffView);
  const lang = useStore((s) => s.lang);
  const viewSource = useStore((s) => s.viewSource);
  const reference = useStore((s) => s.reference);
  if (viewSource === 'reference' && reference)
    return (
      <div className="overlay bl" aria-label="Legend">
        <span className="badge low">IMPORTED REFERENCE</span> {reference.dataset.metadata.sourceTool}
        <div className="legend-ramp" style={{ background: rampCss('cividis') }} />
        <div className="unit">
          {reference.dataset.metadata.units} · not computed by FeltForm · amber dashed frame
        </div>
        {reference.dataset.metadata.syntheticExample && (
          <div className="burden">Synthetic format example: values mean nothing.</div>
        )}
      </div>
    );
  if (layer === 'none') return null;
  const compare = mode === 'compare' && diff;
  return (
    <div className="overlay bl" aria-label="Legend">
      <span className="badge">BUILT-IN PROXY</span> <strong>{layerTerm(layer, lang)}</strong>
      {compare ? (
        <>
          <div
            className="legend-ramp"
            style={{
              background: rampCss(
                diffView === 'gain' ? 'gain' : diffView === 'burden' ? 'burden' : 'cividis',
              ),
            }}
          />
          <div className="unit">
            {diffView === 'uncertainty'
              ? 'uncertainty: low → high'
              : `${diffView === 'gain' ? 'gains (dots)' : 'burdens (hatching)'} vs comparison: small → large`}
          </div>
        </>
      ) : (
        <>
          <div className="legend-ramp" style={{ background: rampCss(LAYER_RAMP[layer]) }} />
          <div className="inline unit" style={{ justifyContent: 'space-between', width: 180 }}>
            <span>0 · lower</span>
            <span>1 · {LayerInfo[layer].higherIs}</span>
          </div>
        </>
      )}
      <div className="unit">{LayerInfo[layer].proxyLabel}</div>
    </div>
  );
}

function PreviewBanner() {
  const preview = useStore((s) => s.preview);
  const setTab = useStore((s) => s.setRightTab);
  if (!preview) return null;
  return (
    <div className="overlay tl" role="status" style={{ borderColor: 'var(--teal)' }}>
      <strong className="gain">Ghost preview</strong> ({preview.actor}): {preview.suggestion.label}
      <br />
      Nothing has changed yet.{' '}
      <button className="btn small" onClick={() => setTab(preview.origin === 'what-if' ? 'evidence' : 'ai')}>
        Decide in panel
      </button>
    </div>
  );
}

export default function Viewport() {
  const mode = useStore((s) => s.mode);
  const scenario = useStore((s) => s.scenario)!;
  const design = useStore((s) => s.design)!;
  const comparison = useStore((s) => s.comparison);
  const current = useStore((s) => s.current);
  const comparisonResult = useStore((s) => s.comparisonResult);
  const layer = useStore((s) => s.layer);
  const diffView = useStore((s) => s.diffView);
  const setDiffView = useStore((s) => s.setDiffView);
  const pattern = useStore((s) => s.prefs.patternOverlay);
  const inspected = useStore((s) => s.inspectedCell);
  const setInspected = useStore((s) => s.setInspectedCell);
  const setProbe = useStore((s) => s.setProbe);
  const resetCamera = useStore((s) => s.resetCamera);
  const viewSource = useStore((s) => s.viewSource);
  const reference = useStore((s) => s.reference);
  const referenceLayerId = useStore((s) => s.referenceLayerId);
  const promote = useStore((s) => s.promoteComparison);
  const compareBaseline = useStore((s) => s.compareAgainstBaseline);
  const gl = useMemo(webglAvailable, []);
  const [compareView, setCompareView] = useState<'swipe' | 'diff' | '3d'>('swipe');

  const pick = (x: number, z: number) => {
    setInspected({ x, z });
    setProbe(x, z);
  };

  const showRef = viewSource === 'reference' && reference && referenceLayerId;
  const plan = (view: 'single' | 'swipe' | 'diff') => (
    <PlanView
      scenario={scenario}
      design={design}
      result={current}
      baseDesign={comparison}
      baseResult={comparisonResult}
      layer={layer}
      view={view}
      diffView={diffView}
      pattern={pattern}
      marker={inspected}
      reference={showRef ? { dataset: reference.dataset, layerId: referenceLayerId } : null}
      onPick={pick}
      ariaLabel={`Plan view of ${scenario.name}, ${showRef ? 'imported reference layer' : layer === 'none' ? 'materials' : layerTerm(layer, 'research')}. Click to inspect a point.`}
    />
  );

  const use3d = gl && !showRef && (mode !== 'compare' || compareView === '3d');

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {use3d ? (
        <Suspense fallback={<div className="center-state">Loading 3D view…</div>}>
          <SceneCanvas />
        </Suspense>
      ) : (
        <div style={{ position: 'absolute', inset: 40 }}>
          {plan(mode === 'compare' && !showRef ? (compareView === 'diff' ? 'diff' : 'swipe') : 'single')}
        </div>
      )}
      {!gl && (
        <div className="overlay tr" role="status">
          WebGL is unavailable: showing the 2D plan. All analysis, editing and the table summary still work.
        </div>
      )}
      {gl && use3d && mode !== 'experience' && (
        <div className="overlay tr">
          <button className="btn small" onClick={resetCamera}>
            Reset camera
          </button>
          <div className="field-hint" style={{ marginTop: 4 }}>
            Drag: orbit · right-drag: pan · wheel: zoom
            <br />
            Click ground: inspect · drag tree/canopy: move
          </div>
        </div>
      )}
      {mode === 'compare' && (
        <div className="overlay tr" style={{ top: gl && use3d ? 92 : 10 }} aria-label="Comparison controls">
          <div className="segmented" role="group" aria-label="Comparison view">
            {(['swipe', 'diff', '3d'] as const).map((v) => (
              <button
                key={v}
                className="tab"
                aria-pressed={compareView === v}
                onClick={() => setCompareView(v)}
                disabled={v === '3d' && !gl}
              >
                {v === 'swipe' ? 'Plan slider' : v === 'diff' ? 'Plan difference' : '3D difference'}
              </button>
            ))}
          </div>
          {compareView !== 'swipe' && (
            <div className="segmented" role="group" aria-label="Difference layer" style={{ marginTop: 6 }}>
              {(['gain', 'burden', 'uncertainty'] as const).map((v) => (
                <button key={v} className="tab" aria-pressed={diffView === v} onClick={() => setDiffView(v)}>
                  {v}
                </button>
              ))}
            </div>
          )}
          <div className="inline" style={{ marginTop: 6 }}>
            <button className="btn small" onClick={promote}>
              Promote current as comparison
            </button>
            <button className="btn small" onClick={compareBaseline}>
              Compare with baseline
            </button>
          </div>
        </div>
      )}
      <Legend diff={compareView !== 'swipe'} />
      <PreviewBanner />
      {mode === 'experience' && <ExperienceOverlay />}
    </div>
  );
}
