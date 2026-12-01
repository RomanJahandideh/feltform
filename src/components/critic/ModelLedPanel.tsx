import { useStore } from '../../lib/state/store';

/** Condition C only: explicit weighted objective, visible constraints and unsupported considerations. */
export default function ModelLedPanel() {
  const s = useStore();
  const ml = s.modelLed;
  const out = ml.output;
  return (
    <section className="section" aria-labelledby="ml-h" data-testid="model-led-panel">
      <h2 id="ml-h">Model-led alternatives</h2>
      <p className="template-banner">
        Experimental comparison condition (study baseline), not the preferred interface.
      </p>
      <h3>Objective weights</h3>
      {Object.entries(ml.weights).map(([k, w]) => (
        <label key={k} className="field">
          <span>{k}</span>
          <input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={w}
            onChange={(e) =>
              s.setModelLedWeights({ ...ml.weights, [k]: Math.min(1, Math.max(0, Number(e.target.value))) })
            }
          />
        </label>
      ))}
      <button
        className="btn primary small"
        disabled={ml.status === 'running' || !s.current}
        onClick={() => void s.generateModelLed()}
        data-testid="generate-alternatives"
      >
        {ml.status === 'running' ? 'Scoring alternatives…' : 'Generate up to three alternatives'}
      </button>
      {out && (
        <>
          <p className="field-hint">{out.objective}</p>
          {out.alternatives.map((a) => (
            <div
              key={a.id}
              className="suggestion"
              style={{ borderStyle: a.id === out.recommendedId ? 'solid' : 'dashed' }}
            >
              <strong>
                {a.id === out.recommendedId ? 'Recommended (highest score under these weights): ' : ''}
                {a.label}
              </strong>
              <p className="val">score {a.score.toFixed(3)}</p>
              <ul className="field-hint" style={{ paddingLeft: 16 }}>
                {a.terms.map((t) => (
                  <li key={t.metricId}>
                    {t.metricId}: weight {t.weight} × improvement {t.improvement.toFixed(3)}
                  </li>
                ))}
              </ul>
              {a.worsens.length > 0 && (
                <p className="burden">Trade-off: worsens {a.worsens.map((w) => w.label).join('; ')}</p>
              )}
              <button className="btn small" disabled={!!s.preview} onClick={() => s.previewAlternative(a)}>
                Preview (accept or reject next)
              </button>
            </div>
          ))}
          <h3>Constraints respected</h3>
          <ul className="field-hint" style={{ paddingLeft: 16 }}>
            {out.constraints.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <h3 className="burden">Not considered by the score</h3>
          <ul style={{ paddingLeft: 16 }}>
            {out.unsupported.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
          {out.removed.length > 0 && (
            <p className="field-hint">Candidates excluded: {out.removed.join(' · ')}</p>
          )}
        </>
      )}
    </section>
  );
}
