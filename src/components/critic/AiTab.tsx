import { useState } from 'react';
import { useStore } from '../../lib/state/store';
import { LEVEL_INFO, policyFor } from '../../lib/critic/initiative';
import type { CriticMode, DesignAction } from '../../lib/schemas';
import CriticCard from './CriticCard';
import EditSuggestion from './EditSuggestion';
import ModelLedPanel from './ModelLedPanel';
import { EvidenceLink } from '../metrics/EvidenceTab';

const MODE_LABELS: Record<CriticMode, string> = {
  question: 'Question',
  compare: 'Compare',
  explain: 'Explain point',
  suggest: 'Suggest',
};

export default function AiTab() {
  const s = useStore();
  const [ask, setAsk] = useState('');
  const [answer, setAnswer] = useState('');
  const [editing, setEditing] = useState(false);
  const info = LEVEL_INFO[s.initiative];
  const policy = policyFor(s.initiative, s.design?.protectedIds ?? []);
  const last = s.critic.last;
  const ready = !!s.current && !!s.comparisonResult && s.simStatus !== 'running';

  return (
    <div>
      <section className="section" aria-labelledby="dial-h">
        <h2 id="dial-h">AI initiative (agency dial)</h2>
        <div role="radiogroup" aria-labelledby="dial-h" data-testid="agency-dial">
          {s.features.allowedLevels.map((l) => (
            <label
              key={l}
              className="card"
              style={{
                display: 'block',
                cursor: 'pointer',
                borderColor: s.initiative === l ? 'var(--teal)' : undefined,
                padding: '6px 10px',
                marginBottom: 6,
              }}
            >
              <input
                type="radio"
                name="initiative"
                checked={s.initiative === l}
                onChange={() => s.setInitiative(l)}
              />{' '}
              <strong>{LEVEL_INFO[l].label}</strong>
              <br />
              <span className="field-hint">{LEVEL_INFO[l].plain}</span>
            </label>
          ))}
        </div>
        <p className="field-hint">The level changes only when you change it. Every change is logged.</p>
        <details>
          <summary>What the current level permits</summary>
          <ul style={{ paddingLeft: 16 }}>
            <li>Critic modes: {info.modes.length ? info.modes.join(', ') : 'none'}</li>
            <li>
              Speaks unprompted:{' '}
              {info.proactiveQuestions ? 'yes, one question after each recalculated edit' : 'no'}
            </li>
            <li>
              May propose changes:{' '}
              {info.suggestions
                ? `yes, on request (${policy.allowedActions.length} action types)`
                : info.modelLed
                  ? 'model-led alternatives on request (study only)'
                  : 'no'}
            </li>
            <li>
              Protected, human-only objects:{' '}
              {policy.protectedObjectIds.length
                ? policy.protectedObjectIds.map((id) => <span key={id}>🔒 {id} </span>)
                : 'none (select an object and tick "Protected")'}
            </li>
            <li>Applies changes itself: never. Every change needs your explicit Accept.</li>
          </ul>
        </details>
      </section>

      {s.initiative === 'off' ? (
        <p className="field-hint">AI is off. The evidence panel and all editing still work.</p>
      ) : s.initiative === 'model-led-study' ? (
        <ModelLedPanel />
      ) : (
        <>
          <section className="section" aria-labelledby="ask-h">
            <h2 id="ask-h">Ask</h2>
            <label className="field" style={{ gridTemplateColumns: '1fr' }}>
              <span>Your current priority (optional, shown to the AI)</span>
              <input
                type="text"
                value={s.priority}
                maxLength={200}
                onChange={(e) => s.setPriority(e.target.value)}
                placeholder="e.g. seating comfort before trees"
              />
            </label>
            <div className="inline">
              {info.modes.map((m) => (
                <button
                  key={m}
                  className="btn small"
                  disabled={!ready || s.critic.status === 'loading'}
                  onClick={() => void s.requestCritic(m)}
                  data-testid={`critic-mode-${m}`}
                >
                  {MODE_LABELS[m]}
                </button>
              ))}
            </div>
            {info.modes.includes('explain') && (
              <p className="field-hint">Explain uses the inspected point (click the ground) or the probe.</p>
            )}
            <form
              className="inline"
              style={{ marginTop: 6 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (ask.trim())
                  void s.requestCritic(info.modes.includes('compare') ? 'compare' : info.modes[0]!, ask);
                setAsk('');
              }}
            >
              <input
                type="text"
                value={ask}
                maxLength={300}
                onChange={(e) => setAsk(e.target.value)}
                placeholder="Ask about the evidence…"
                aria-label="Question for the AI"
                style={{ flex: 1 }}
              />
              <button className="btn small" type="submit" disabled={!ready || !ask.trim()}>
                Send
              </button>
            </form>
            <label className="inline" style={{ marginTop: 6 }}>
              Provider
              <select
                value={s.providerId}
                onChange={(e) => s.setProvider(e.target.value as 'local' | 'external')}
                aria-label="Critic provider"
              >
                <option value="local">Local deterministic critic (offline)</option>
                <option value="external" disabled={!s.externalAvailable}>
                  External AI {s.externalAvailable ? '(server route configured)' : '(not configured here)'}
                </option>
              </select>
            </label>
          </section>

          {s.critic.status === 'loading' && <p aria-busy="true">The critic is reading the evidence…</p>}
          {last && (
            <section className="section" aria-label="Latest AI response" aria-live="polite">
              <CriticCard
                response={last.response}
                actor={last.actor}
                reason={last.reason}
                notes={last.notes}
                onPreview={info.suggestions ? (sg) => s.previewSuggestion(sg) : undefined}
                previewDisabled={!!s.preview}
                renderEvidenceId={(id) => <EvidenceLink id={id} />}
              />
              {!last.answered ? (
                <form
                  className="inline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    s.answerCritic(answer);
                    setAnswer('');
                  }}
                >
                  <input
                    type="text"
                    value={answer}
                    maxLength={500}
                    onChange={(e) => setAnswer(e.target.value)}
                    placeholder="Your answer (recorded in the trail)"
                    aria-label="Answer to the AI question"
                    style={{ flex: 1 }}
                    data-testid="critic-answer"
                  />
                  <button className="btn small" type="submit" disabled={!answer.trim()}>
                    Answer
                  </button>
                </form>
              ) : (
                <p className="field-hint">Answered. Recorded in the Decision Trail.</p>
              )}
              {s.initiative === 'question-first' &&
                s.features.allowedLevels.includes('suggest-on-request') && (
                  <p className="field-hint">
                    Want proposals? The AI does not propose geometry at this level.{' '}
                    <button
                      className="btn small"
                      onClick={() => s.setInitiative('suggest-on-request')}
                      data-testid="request-suggestions"
                    >
                      Switch to "Suggest on request"
                    </button>
                  </p>
                )}
            </section>
          )}
        </>
      )}

      {s.preview && s.preview.origin !== 'what-if' && (
        <section className="preview-bar" aria-label="Suggestion preview" data-testid="preview-bar">
          <strong>Previewing ({s.preview.actor}):</strong> {s.preview.suggestion.label}
          <p className="field-hint">Ghost shown in the scene. Nothing is applied until you decide.</p>
          {s.preview.status === 'running' && <p aria-busy="true">Calculating preview…</p>}
          {s.preview.result && s.current && (
            <ul style={{ paddingLeft: 16 }}>
              {['heat_stress.seating', 'shade_cover.seating', 'surface_temp.seating', 'tree_risk.mean'].map(
                (id) => {
                  const a = s.current!.metrics.find((m) => m.id === id);
                  const b = s.preview!.result!.metrics.find((m) => m.id === id);
                  if (!a || !b) return null;
                  const d = b.value - a.value;
                  return (
                    <li key={id}>
                      {a.label}:{' '}
                      {a.unit === '%'
                        ? `${a.value.toFixed(0)}% → ${b.value.toFixed(0)}%`
                        : `${a.value.toFixed(2)} → ${b.value.toFixed(2)}`}{' '}
                      <span className={(a.increaseIs === 'gain') === d > 0 ? 'gain' : 'burden'}>
                        ({d >= 0 ? '+' : ''}
                        {a.unit === '%' ? d.toFixed(0) : d.toFixed(2)})
                      </span>
                    </li>
                  );
                },
              )}
            </ul>
          )}
          {editing ? (
            <EditSuggestion
              action={s.preview.suggestion.action}
              onCancel={() => setEditing(false)}
              onApply={(a: DesignAction) => {
                const r = s.editPreview(a);
                if (r.ok) setEditing(false);
                else s.setNotice(r.reason);
              }}
            />
          ) : (
            <div className="inline">
              <button className="btn primary small" onClick={s.acceptPreview} data-testid="accept-preview">
                Accept change
              </button>
              <button className="btn small" onClick={() => setEditing(true)} data-testid="edit-preview">
                Edit before applying
              </button>
              <button className="btn small danger" onClick={s.rejectPreview} data-testid="reject-preview">
                Reject
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
