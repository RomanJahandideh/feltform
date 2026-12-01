import { useStore } from '../../lib/state/store';
import { LAYER_IDS, LayerInfo, type LayerId } from '../../lib/schemas';
import { layerTerm } from '../../lib/terms';

const KEY_METRICS: Array<[string, string]> = [
  ['heat_stress.seating', 'Heat stress · seating'],
  ['shade_cover.seating', 'Shade · seating'],
  ['heat_stress.site', 'Heat stress · site'],
  ['tree_risk.high_count', 'High-risk trees'],
];

export function fmtValue(v: number, unit: string): string {
  if (unit === '%') return `${v.toFixed(0)}%`;
  if (unit === 'comparative index') return v.toFixed(0);
  return v.toFixed(2);
}

export default function BottomStrip() {
  const scenario = useStore((s) => s.scenario)!;
  const presetId = useStore((s) => s.presetId);
  const hour = useStore((s) => s.hour);
  const setHour = useStore((s) => s.setHour);
  const layer = useStore((s) => s.layer);
  const setLayer = useStore((s) => s.setLayer);
  const current = useStore((s) => s.current);
  const comparisonResult = useStore((s) => s.comparisonResult);
  const status = useStore((s) => s.simStatus);
  const simError = useStore((s) => s.simError);
  const runAnalysis = useStore((s) => s.runAnalysis);
  const cancel = useStore((s) => s.cancelAnalysis);
  const autoRun = useStore((s) => s.autoRun);
  const setAutoRun = useStore((s) => s.setAutoRun);
  const predictMode = useStore((s) => s.predictMode);
  const setPredictMode = useStore((s) => s.setPredictMode);
  const lang = useStore((s) => s.lang);
  const preset = scenario.presets.find((p) => p.id === presetId)!;
  const hh = Math.floor(hour);
  const mm = Math.round((hour - hh) * 60);

  const statusText: Record<string, string> = {
    idle: 'Idle',
    stale: predictMode
      ? 'Design changed: record a prediction, then run'
      : 'Design changed, not yet recalculated',
    running: 'Calculating in background…',
    ready: current ? `Up to date · ${current.durationMs.toFixed(0)} ms · hash ${current.inputHash}` : 'Ready',
    error: `Error: ${simError ?? 'calculation failed'}`,
    cancelled: 'Calculation cancelled',
  };

  return (
    <footer className="bottom" aria-label="Time, layer and analysis status">
      <label className="inline">
        <span>
          Solar time{' '}
          <span className="val">{`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`}</span>
        </span>
        <input
          type="range"
          min={preset.hourRange[0]}
          max={preset.hourRange[1]}
          step={0.25}
          value={hour}
          onChange={(e) => setHour(Number(e.target.value))}
          aria-label="Solar time of day"
          aria-valuetext={`${hh}:${String(mm).padStart(2, '0')}`}
        />
      </label>
      <label className="inline">
        <span>Layer</span>
        <select
          value={layer}
          onChange={(e) => setLayer(e.target.value as LayerId | 'none')}
          aria-label="Environmental layer"
        >
          {LAYER_IDS.map((l) => (
            <option key={l} value={l}>
              {layerTerm(l, lang)}
            </option>
          ))}
          <option value="none">None (materials only)</option>
        </select>
      </label>
      {layer !== 'none' && <span className="unit">{LayerInfo[layer].unit}</span>}
      <div className="inline" role="list" aria-label="Key metrics">
        {KEY_METRICS.map(([id, short]) => {
          const m = current?.metrics.find((x) => x.id === id);
          const b = comparisonResult?.metrics.find((x) => x.id === id);
          if (!m) return null;
          const d = b ? m.value - b.value : 0;
          const big = m.unit === '%' ? Math.abs(d) >= 1 : Math.abs(d) >= 0.01;
          const good = m.increaseIs === 'gain' ? d > 0 : d < 0;
          return (
            <span key={id} className="chip" role="listitem" title={`${m.label} (${m.unit})`}>
              <span className="unit">{short}</span>
              <span className="val">{fmtValue(m.value, m.unit)}</span>
              {big && (
                <span
                  className={good ? 'gain' : 'burden'}
                  aria-label={`${d > 0 ? 'up' : 'down'} ${fmtValue(Math.abs(d), m.unit)} from comparison`}
                >
                  {d > 0 ? '▲' : '▼'}
                  {fmtValue(Math.abs(d), m.unit)}
                </span>
              )}
            </span>
          );
        })}
      </div>
      <span className="spacer" style={{ flex: 1 }} />
      <span role="status" aria-live="polite" className="inline">
        <span className={`status-dot ${status}`} aria-hidden="true" />
        {statusText[status]}
      </span>
      {status === 'running' ? (
        <button className="btn" onClick={cancel}>
          Cancel
        </button>
      ) : (
        <button className="btn primary" onClick={() => void runAnalysis()} data-testid="run-analysis">
          Run analysis
        </button>
      )}
      <label className="inline" title="Recalculate automatically shortly after each edit">
        <input
          type="checkbox"
          checked={autoRun && !predictMode}
          disabled={predictMode}
          onChange={(e) => setAutoRun(e.target.checked)}
        />
        Auto
      </label>
      <label className="inline" title="Pause automatic recalculation so you can record a prediction first">
        <input
          type="checkbox"
          checked={predictMode}
          onChange={(e) => setPredictMode(e.target.checked)}
          data-testid="predict-mode"
        />
        Predict first
      </label>
    </footer>
  );
}
