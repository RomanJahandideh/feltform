import { useState } from 'react';
import { useStore } from '../../lib/state/store';
import type { Prediction } from '../../lib/schemas';

/** Record a prediction before recalculation (causal-understanding instrument). */
export default function PredictionPanel() {
  const predictMode = useStore((s) => s.predictMode);
  const status = useStore((s) => s.simStatus);
  const current = useStore((s) => s.current);
  const design = useStore((s) => s.design)!;
  const predictions = useStore((s) => s.predictions);
  const addPrediction = useStore((s) => s.addPrediction);
  const runAnalysis = useStore((s) => s.runAnalysis);
  const [metric, setMetric] = useState('heat_stress.seating');
  const [expected, setExpected] = useState<Prediction['expected']>('decrease');
  const [conf, setConf] = useState(3);
  if (!predictMode) return null;
  const already = predictions.some((p) => p.designId === design.id);
  const last = predictions.at(-1);
  return (
    <section className="section card" aria-labelledby="pred-h">
      <h2 id="pred-h">Predict before recalculating</h2>
      {status === 'stale' && !already ? (
        <>
          <label className="field">
            <span>Metric</span>
            <select value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="Metric to predict">
              {(current?.metrics ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset style={{ border: 'none', padding: 0 }}>
            <legend className="unit">I expect it to</legend>
            {(['increase', 'decrease', 'no change'] as const).map((v) => (
              <label key={v} className="inline">
                <input
                  type="radio"
                  name="expected"
                  checked={expected === v}
                  onChange={() => setExpected(v)}
                />
                {v}
              </label>
            ))}
          </fieldset>
          <NumConf value={conf} onChange={setConf} />
          <button
            className="btn primary small"
            data-testid="save-prediction"
            onClick={() => {
              addPrediction(metric, expected, conf);
              void runAnalysis();
            }}
          >
            Save prediction and run analysis
          </button>
        </>
      ) : (
        <p className="field-hint">Make an edit; recalculation waits until you record what you expect.</p>
      )}
      {last && (
        <p className="field-hint" aria-live="polite">
          Last prediction: {last.metricId} {last.expected} (confidence {last.confidence}/5) →{' '}
          {last.outcome
            ? `model result: ${last.outcome}${last.outcome === last.expected ? ' (matched)' : ' (did not match)'}`
            : 'awaiting calculation'}
        </p>
      )}
    </section>
  );
}

function NumConf({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>Confidence (1 low, 5 high)</span>
      <input type="number" min={1} max={5} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
