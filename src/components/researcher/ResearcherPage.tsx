import { useEffect, useMemo, useRef, useState } from 'react';
import type { SavedSession, Scenario } from '../../lib/schemas';
import { mirrorScenario } from '../../lib/scenarios';
import {
  analysisCsv,
  makeBundle,
  migrateSession,
  reconstruct,
  redactSession,
  summarize,
} from '../../lib/replay';
import { runSimulation } from '../../lib/simulation/engine';
import { ENGINE_VERSION } from '../../lib/simulation/config';
import { downloadText } from '../../lib/export';
import { REPLAY_HANDOFF_KEY } from '../../lib/state/persistence';
import PlanView from '../comparison/PlanView';

interface Loaded {
  raw: string;
  name: string;
  session: SavedSession;
  migratedFrom: number | null;
}

/** Local-only researcher console: replay, integrity checks and analysis exports. Reads, never edits, the raw log. */
export default function ResearcherPage({ scenario: baseScenario }: { scenario: Scenario }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const load = (raw: string, name: string) => {
    try {
      const json = JSON.parse(raw) as { format?: string; tasks?: Array<{ bundle: unknown }> };
      // A study export holds one session per task; open the first and say so.
      const candidate = json.format === 'feltform-study-export' ? json.tasks?.[0]?.bundle : json;
      const { session, migratedFrom } = migrateSession(candidate);
      setLoaded({ raw, name, session, migratedFrom });
      setIdx(0);
      setError(
        json.format === 'feltform-study-export'
          ? 'Study export: showing task 1. Export tasks separately to replay others.'
          : null,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    }
  };

  useEffect(() => {
    const h = sessionStorage.getItem(REPLAY_HANDOFF_KEY);
    if (h) {
      sessionStorage.removeItem(REPLAY_HANDOFF_KEY);
      load(h, 'current workspace session');
    }
  }, []);

  const scenario = useMemo(
    () =>
      loaded?.session.scenarioId === `${baseScenario.id}-mirrored`
        ? mirrorScenario(baseScenario)
        : baseScenario,
    [loaded, baseScenario],
  );
  const rec = useMemo(
    () => (loaded ? reconstruct(scenario, loaded.session.events) : null),
    [loaded, scenario],
  );
  const summary = useMemo(() => (loaded ? summarize(loaded.session.events) : null), [loaded]);
  const frame = rec?.frames[idx];
  const presetId = frame?.presetId ?? loaded?.session.presetId ?? scenario.presets[0]!.id;
  const preset = scenario.presets.find((p) => p.id === presetId) ?? scenario.presets[0]!;
  const result = useMemo(
    () =>
      frame
        ? runSimulation({ scenario, design: frame.design, presetId: preset.id, hour: preset.hour })
        : null,
    [frame, scenario, preset],
  );

  useEffect(() => {
    if (!playing || !rec) return;
    const t = setInterval(
      () => setIdx((i) => (i + 1 < rec.frames.length ? i + 1 : (setPlaying(false), i))),
      600,
    );
    return () => clearInterval(t);
  }, [playing, rec]);

  return (
    <div className="study-page" style={{ maxWidth: 1280 }}>
      <h1>Researcher console: session replay</h1>
      <p className="template-banner">
        Runs entirely in this browser. Imported files are never uploaded. Summaries are computed from a
        read-only copy of the raw log.
      </p>
      <div className="inline">
        <button className="btn primary" onClick={() => file.current?.click()}>
          Import session export…
        </button>
        <a href="#/">Back to workspace</a>
      </div>
      <input
        ref={file}
        type="file"
        accept=".json"
        className="sr-only"
        aria-label="Session file"
        onChange={(e) => void e.target.files?.[0]?.text().then((t) => load(t, e.target.files![0]!.name))}
      />
      {error && (
        <p role="alert" className="uncert">
          {error}
        </p>
      )}
      {loaded && rec && frame && summary && (
        <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr 360px', gap: 16, marginTop: 12 }}>
          <section aria-labelledby="tl-h">
            <h2 id="tl-h">Timeline ({rec.frames.length} events)</h2>
            <ol
              className="object-list"
              style={{ maxHeight: 520, listStyle: 'none' }}
              data-testid="replay-timeline"
            >
              {rec.frames.map((f) => (
                <li key={f.eventIndex}>
                  <button aria-current={f.eventIndex === idx} onClick={() => setIdx(f.eventIndex)}>
                    <span>
                      {(f.event.t / 1000).toFixed(1)}s · {f.event.type}
                    </span>
                    <span className="kind">{f.actor}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby="st-h">
            <h2 id="st-h">
              Event {idx + 1}: {frame.event.type}
            </h2>
            <div className="inline" role="group" aria-label="Replay controls">
              <button className="btn small" onClick={() => setIdx(0)}>
                ⏮ Start
              </button>
              <button
                className="btn small"
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
                data-testid="replay-back"
              >
                ◀ Step back
              </button>
              <button className="btn small primary" onClick={() => setPlaying((p) => !p)}>
                {playing ? 'Pause' : '▶ Play'}
              </button>
              <button
                className="btn small"
                onClick={() => setIdx((i) => Math.min(rec.frames.length - 1, i + 1))}
                data-testid="replay-forward"
              >
                Step forward ▶
              </button>
              <button className="btn small" onClick={() => setIdx(rec.frames.length - 1)}>
                End ⏭
              </button>
            </div>
            <div style={{ height: 420, marginTop: 8 }}>
              <PlanView
                scenario={scenario}
                design={frame.design}
                result={result}
                layer="heatStress"
                view="single"
                pattern={false}
                ariaLabel={`Reconstructed design at event ${idx + 1}`}
              />
            </div>
            <table className="data" data-testid="replay-state">
              <tbody>
                <tr>
                  <th>Condition</th>
                  <td>{frame.condition ?? 'none (open workspace)'}</td>
                </tr>
                <tr>
                  <th>Mode</th>
                  <td>{frame.visibleMode}</td>
                </tr>
                <tr>
                  <th>AI initiative</th>
                  <td>{frame.initiativeLevel}</td>
                </tr>
                <tr>
                  <th>Selected object</th>
                  <td>{frame.selected ?? '–'}</td>
                </tr>
                <tr>
                  <th>Actor</th>
                  <td>{frame.actor}</td>
                </tr>
                <tr>
                  <th>Decision</th>
                  <td>{String(frame.event.data.decision ?? '–')}</td>
                </tr>
                <tr>
                  <th>Design hash</th>
                  <td className="val">
                    {frame.designStateHash}{' '}
                    {frame.hashMatches === null
                      ? ''
                      : frame.hashMatches
                        ? '✓ matches log'
                        : '✗ differs from log'}
                  </td>
                </tr>
                <tr>
                  <th>Evidence visible (last AI turn)</th>
                  <td style={{ wordBreak: 'break-all' }}>{frame.activeEvidenceIds.join(' ') || '–'}</td>
                </tr>
                <tr>
                  <th>Event data</th>
                  <td style={{ wordBreak: 'break-all' }}>
                    <code>{JSON.stringify(frame.event.data).slice(0, 400)}</code>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>
          <section aria-labelledby="sum-h">
            <h2 id="sum-h">Session</h2>
            <table className="data">
              <tbody>
                <tr>
                  <th>Source</th>
                  <td>{loaded.name}</td>
                </tr>
                <tr>
                  <th>Session schema</th>
                  <td>
                    v{loaded.session.version}
                    {loaded.migratedFrom ? ` (migrated from v${loaded.migratedFrom})` : ''}
                  </td>
                </tr>
                <tr>
                  <th>Scenario</th>
                  <td>{loaded.session.scenarioId}</td>
                </tr>
                <tr>
                  <th>Study condition</th>
                  <td>{loaded.session.studyCondition ?? 'none'}</td>
                </tr>
                <tr>
                  <th>Duration</th>
                  <td>{(summary.durationMs / 1000).toFixed(0)} s</td>
                </tr>
                <tr>
                  <th>Human edits</th>
                  <td>{summary.humanEdits}</td>
                </tr>
                <tr>
                  <th>AI suggestions previewed / accepted / edited / rejected</th>
                  <td>
                    {summary.suggestions.previewed} / {summary.suggestions.accepted} /{' '}
                    {summary.suggestions.edited} / {summary.suggestions.rejected}
                  </td>
                </tr>
                <tr>
                  <th>Undos</th>
                  <td>{summary.undos}</td>
                </tr>
                <tr>
                  <th>Initiative changes</th>
                  <td>{summary.initiativeChanges}</td>
                </tr>
                <tr>
                  <th>Critic requests</th>
                  <td>
                    {Object.entries(summary.criticRequests)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(', ') || '0'}
                  </td>
                </tr>
              </tbody>
            </table>
            <h3>Integrity</h3>
            {rec.warnings.length ? (
              <ul className="uncert" style={{ paddingLeft: 16 }} data-testid="integrity-warnings">
                {rec.warnings.slice(0, 20).map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : (
              <p className="gain" data-testid="integrity-ok">
                No integrity warnings: every recorded design hash was reconstructed.
              </p>
            )}
            <h3>Export</h3>
            <div className="inline" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <button
                className="btn small"
                onClick={() =>
                  downloadText(
                    `analysis-${loaded.session.sessionId}.csv`,
                    analysisCsv(rec.frames),
                    'text/csv',
                  )
                }
              >
                Analysis-ready CSV
              </button>
              <button
                className="btn small"
                onClick={() => downloadText(`raw-${loaded.name.replace(/\W+/g, '-')}.json`, loaded.raw)}
              >
                Untouched raw JSON
              </button>
              <button
                className="btn small"
                onClick={() =>
                  downloadText(
                    `redacted-${loaded.session.sessionId}.json`,
                    JSON.stringify(
                      makeBundle(
                        redactSession(loaded.session),
                        scenario,
                        ENGINE_VERSION,
                        summary.durationMs,
                        true,
                      ),
                      null,
                      2,
                    ),
                  )
                }
              >
                JSON with free text redacted
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
