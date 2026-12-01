import type { CriticResponse, Suggestion } from '../../lib/schemas';

interface Props {
  response: CriticResponse;
  actor: string;
  reason?: string;
  notes?: string[];
  onPreview?: (s: Suggestion) => void;
  previewDisabled?: boolean;
  renderEvidenceId?: (id: string) => React.ReactNode;
}

/** Observed evidence, interpretation, question, suggestions and uncertainty, always kept visually separate. */
export default function CriticCard({
  response: r,
  actor,
  reason,
  notes,
  onPreview,
  previewDisabled,
  renderEvidenceId,
}: Props) {
  return (
    <article className="card" aria-label={`${actor} response`} data-testid="critic-card">
      <p className="unit">{actor} · never applies changes itself</p>
      {reason && (
        <details>
          <summary className="field-hint">Why did the AI speak now?</summary>
          <p className="field-hint">{reason}</p>
        </details>
      )}
      {r.observedEvidence.length > 0 && (
        <div className="critic-block evidence">
          <h4>Observed evidence</h4>
          <ul style={{ paddingLeft: 16, margin: 0 }}>
            {r.observedEvidence.map((e) => (
              <li key={e.metricId}>
                {e.label}: <span className="val">{String(e.before)}</span> →{' '}
                <span className="val">{String(e.after)}</span>
                {e.delta !== undefined && (
                  <span className="val">
                    {' '}
                    ({e.delta > 0 ? '+' : ''}
                    {e.delta})
                  </span>
                )}{' '}
                <span className="unit">
                  {e.unit} · {e.confidence} confidence
                </span>
                {renderEvidenceId && (
                  <div>
                    {e.evidenceIds.map((id) => (
                      <span key={id}>{renderEvidenceId(id)} </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.interpretation && (
        <div className="critic-block">
          <h4 className="unit">Interpretation (not an observation)</h4>
          <p style={{ margin: 0, fontStyle: 'italic' }}>{r.interpretation}</p>
        </div>
      )}
      <div className="critic-block question">
        <h4>Question</h4>
        <p className="critic-question" data-testid="critic-question">
          {r.question}
        </p>
      </div>
      {r.suggestions.length > 0 && (
        <div className="critic-block">
          <h4 className="gain">Suggestions (reversible, previewed first)</h4>
          {r.suggestions.map((s) => (
            <div key={s.id} className="suggestion">
              <strong>{s.label}</strong>
              <p style={{ margin: '4px 0' }}>{s.rationale}</p>
              <p className="unit">
                Expected:{' '}
                {s.expectedDirection.map((d) => `${d.metricId} ${d.direction}`).join(', ') || 'see preview'}
              </p>
              {onPreview && (
                <button
                  className="btn small primary"
                  disabled={previewDisabled}
                  onClick={() => onPreview(s)}
                  data-testid={`preview-${s.id}`}
                >
                  Preview (nothing changes yet)
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="critic-block uncertainty">
        <h4>Uncertainty</h4>
        <p style={{ margin: 0 }}>{r.uncertainty}</p>
      </div>
      {r.unsupportedClaims && r.unsupportedClaims.length > 0 && (
        <div className="critic-block unsupported">
          <h4>Not supported by this model</h4>
          <ul style={{ paddingLeft: 16, margin: 0 }}>
            {r.unsupportedClaims.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </div>
      )}
      {notes && notes.length > 0 && (
        <div className="critic-block unsupported">
          <h4>Removed or replaced</h4>
          <ul style={{ paddingLeft: 16, margin: 0 }}>
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
