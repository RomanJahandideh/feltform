import { useState } from 'react';
import { useStore } from '../../lib/state/store';
import type { TrailEntry } from '../../lib/schemas';
import { makeBundle } from '../../lib/replay';
import { ENGINE_VERSION } from '../../lib/simulation/config';
import { REPLAY_HANDOFF_KEY } from '../../lib/state/persistence';

const fmtT = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function Provenance({ e, trail }: { e: TrailEntry; trail: TrailEntry[] }) {
  const prev = trail
    .slice(0, trail.indexOf(e))
    .reverse()
    .find((x) => x.decision === 'asked');
  return (
    <div className="card" style={{ borderColor: 'var(--teal)' }} data-testid="provenance-view">
      <dl style={{ margin: 0 }}>
        <dt className="unit">What changed?</dt>
        <dd>{e.summary}</dd>
        <dt className="unit">Who initiated it?</dt>
        <dd>
          {e.actor}
          {e.decision === 'accepted' && ' proposed it; the human accepted it'}
          {e.decision === 'revised' && ' (human revised an AI suggestion)'}
        </dd>
        <dt className="unit">What evidence was visible?</dt>
        <dd>
          {e.evidence.length
            ? e.evidence.join(' · ')
            : prev
              ? `Latest AI question before this: ${prev.summary}`
              : 'No AI evidence; human judgement from the visible analysis.'}
        </dd>
        <dt className="unit">What did the human decide?</dt>
        <dd>{e.decision}</dd>
        <dt className="unit">What consequence followed?</dt>
        <dd>
          {e.deltas === null
            ? 'Pending recalculation.'
            : e.deltas.length
              ? e.deltas
                  .map(
                    (d) =>
                      `${d.label}: ${d.unit === '%' ? `${d.before.toFixed(0)}% → ${d.after.toFixed(0)}%` : `${d.before.toFixed(2)} → ${d.after.toFixed(2)}`}`,
                  )
                  .join('; ')
              : 'No meaningful metric change.'}
        </dd>
        <dt className="unit">Uncertainty at that moment</dt>
        <dd className="uncert">{e.uncertainty || 'not recorded'}</dd>
      </dl>
    </div>
  );
}

export default function HistoryTab() {
  const trail = useStore((s) => s.trail);
  const predictions = useStore((s) => s.predictions);
  const [open, setOpen] = useState<string | null>(null);
  const [who, setWho] = useState<'all' | 'Human' | 'AI'>('all');
  const list = trail.filter(
    (e) => who === 'all' || (who === 'Human' ? e.actor === 'Human' : e.actor !== 'Human'),
  );
  const humanEdits = trail.filter((e) => e.actor === 'Human' && e.action && e.decision === 'applied').length;
  const aiAccepted = trail.filter((e) => e.decision === 'accepted').length;
  const revised = trail.filter((e) => e.decision === 'revised').length;
  const rejected = trail.filter((e) => e.decision === 'rejected').length;

  const openReplay = () => {
    const st = useStore.getState();
    const snap = st.snapshot();
    if (!snap || !st.scenario) return;
    try {
      sessionStorage.setItem(
        REPLAY_HANDOFF_KEY,
        JSON.stringify(makeBundle(snap, st.scenario, ENGINE_VERSION, st.now(), false)),
      );
    } catch {
      /* fall through to manual import */
    }
    window.location.hash = '#/researcher';
  };

  return (
    <div>
      <section className="section" aria-labelledby="trail-h">
        <h2 id="trail-h">Decision trail</h2>
        <p>
          Human edits <strong>{humanEdits}</strong> · AI suggestions accepted <strong>{aiAccepted}</strong> ·
          revised <strong>{revised}</strong> · rejected <strong>{rejected}</strong>
        </p>
        <div className="inline">
          <label className="inline">
            Show
            <select
              value={who}
              onChange={(e) => setWho(e.target.value as typeof who)}
              aria-label="Filter by actor"
            >
              <option value="all">everyone</option>
              <option value="Human">human only</option>
              <option value="AI">AI only</option>
            </select>
          </label>
          <button className="btn small" onClick={openReplay} data-testid="open-replay">
            Open in replay
          </button>
        </div>
        {list.length === 0 && <p className="field-hint">No decisions yet.</p>}
        <ol className="trail" data-testid="decision-trail">
          {[...list].reverse().map((e) => (
            <li key={e.id} className={e.actor === 'Human' ? 'actor-human' : 'actor-ai'}>
              <button
                className="entry"
                onClick={() => setOpen(open === e.id ? null : e.id)}
                aria-expanded={open === e.id}
              >
                <span className="meta">
                  {fmtT(e.t)} · <strong>{e.actor}</strong> · {e.decision}
                </span>
                <br />
                {e.summary}
              </button>
              {open === e.id && <Provenance e={e} trail={trail} />}
            </li>
          ))}
        </ol>
      </section>
      {predictions.length > 0 && (
        <section className="section" aria-labelledby="pred-list-h">
          <h2 id="pred-list-h">Predictions</h2>
          <table className="data">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Expected</th>
                <th>Model result</th>
                <th>Conf.</th>
              </tr>
            </thead>
            <tbody>
              {predictions.map((p) => (
                <tr key={p.id}>
                  <td>{p.metricId}</td>
                  <td>{p.expected}</td>
                  <td className={p.outcome === null ? 'unit' : p.outcome === p.expected ? 'gain' : 'burden'}>
                    {p.outcome ?? 'pending'}
                  </td>
                  <td>{p.confidence}/5</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
