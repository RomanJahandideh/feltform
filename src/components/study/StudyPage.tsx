import { useEffect, useMemo, useState } from 'react';
import type { Scenario } from '../../lib/schemas';
import { mirrorScenario } from '../../lib/scenarios';
import { assign, CONDITIONS, TASKS, type ConditionId } from '../../lib/study/conditions';
import { useStore, type Features } from '../../lib/state/store';
import { WorkspaceLayout } from '../../app/Workspace';
import { csvField, downloadText, eventsToCsv } from '../../lib/export';
import { makeBundle } from '../../lib/replay';
import { ENGINE_VERSION } from '../../lib/simulation/config';
import { readJson, STUDY_KEY, writeJson } from '../../lib/state/persistence';
import {
  AGENCY_ITEMS,
  CAUSAL_QUESTIONS,
  MANIPULATION_CHECKS,
  TLX_PLACEHOLDER,
  UMUX_LITE_PLACEHOLDER,
} from './questionnaires';

type Phase = 'setup' | 'consent' | 'instructions' | 'task' | 'post-task' | 'final' | 'done';

interface TaskRecord {
  taskId: 'T1' | 'T2';
  startMs: number;
  endMs: number;
  bundle: unknown;
  responses: Record<string, string | number>;
}

interface StudyState {
  participantCode: string;
  participantIndex: number;
  condition: ConditionId;
  taskOrder: Array<'T1' | 'T2'>;
  phase: Phase;
  taskIdx: number;
  tasks: TaskRecord[];
  final: Record<string, string | number>;
}

const CONSENT_TEMPLATE =
  'TEMPLATE ONLY: this is not an approved consent form. Before any real session, replace this text with the consent document approved by the responsible research ethics board (REB/IRB), including purpose, procedures, risks, data handling, retention, withdrawal rights and contacts.';

function featuresFor(c: ConditionId): Features {
  const cfg = CONDITIONS[c];
  return {
    experience: cfg.experience,
    allowedLevels: cfg.initiativeLevels,
    modelLed: cfg.modelLed,
    conditionId: c,
    persist: false,
  };
}

function Likert({
  id,
  text,
  value,
  onChange,
}: {
  id: string;
  text: string;
  value: number | undefined;
  onChange: (v: number) => void;
}) {
  return (
    <fieldset style={{ border: 'none', padding: 0, margin: '10px 0' }}>
      <legend>{text}</legend>
      <div className="likert">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <label key={n}>
            <input type="radio" name={id} checked={value === n} onChange={() => onChange(n)} />
            {n}
            {n === 1 ? ' strongly disagree' : n === 7 ? ' strongly agree' : ''}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TaskRunner({
  scenario,
  st,
  onFinish,
}: {
  scenario: Scenario;
  st: StudyState;
  onFinish: (rec: TaskRecord) => void;
}) {
  const taskId = st.taskOrder[st.taskIdx]!;
  const task = TASKS[taskId];
  const sc = useMemo(
    () => (task.scenario === 'north-campus-commons' ? scenario : mirrorScenario(scenario)),
    [task, scenario],
  );
  const features = useMemo(() => featuresFor(st.condition), [st.condition]);
  const init = useStore((s) => s.init);
  const ready = useStore((s) => s.scenario?.id === sc.id && s.features.conditionId === st.condition);
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    init(sc, { features, presetId: task.presetId, initiative: CONDITIONS[st.condition].initiativeLevels[0] });
    useStore.getState().log('task_start', { task: taskId, condition: st.condition });
  }, [sc, features, task, init, taskId, st.condition]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!ready) return <div className="center-state">Preparing task…</div>;
  const el = Math.floor((now - start) / 1000);
  const bar = (
    <span className="inline chip" aria-label="Study task">
      <strong>
        Task {st.taskIdx + 1}/2: {task.title}
      </strong>
      <span className="val">
        {Math.floor(el / 60)}:{String(el % 60).padStart(2, '0')}
      </span>
      <button
        className="btn small primary"
        onClick={() => {
          const s = useStore.getState();
          s.log('task_finish', { task: taskId, seconds: el });
          const snap = s.snapshot();
          onFinish({
            taskId,
            startMs: 0,
            endMs: el * 1000,
            bundle: snap ? makeBundle(snap, sc, ENGINE_VERSION, s.now(), false) : null,
            responses: {},
          });
        }}
      >
        Finish task
      </button>
    </span>
  );
  return <WorkspaceLayout taskBar={bar} />;
}

export default function StudyPage({ scenario }: { scenario: Scenario }) {
  const [st, setSt] = useState<StudyState | null>(() => readJson<StudyState>(STUDY_KEY));
  const [code, setCode] = useState('');
  const [index, setIndex] = useState(1);
  const [manual, setManual] = useState<ConditionId | ''>('');
  const [consentOk, setConsentOk] = useState(false);
  const [resp, setResp] = useState<Record<string, string | number>>({});

  const save = (n: StudyState | null) => {
    setSt(n);
    // Task bundles stay in memory only if storage is full; responses are small.
    writeJson(STUDY_KEY, n);
  };

  if (!st || st.phase === 'setup')
    return (
      <div className="study-page">
        <h1>FeltForm study mode (researcher setup)</h1>
        <p className="template-banner">
          Draft study tooling. Nothing is transmitted: all data stays in this browser until the researcher
          exports it. A real study requires prior REB/IRB approval.
        </p>
        <label className="field" style={{ gridTemplateColumns: '1fr' }}>
          <span>Anonymous participant code (no names or emails)</span>
          <input
            type="text"
            value={code}
            maxLength={16}
            onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9_-]/g, ''))}
            placeholder="e.g. P007"
            data-testid="participant-code"
          />
        </label>
        <label className="field">
          <span>Participant index (drives balanced condition rotation and task order)</span>
          <input
            type="number"
            min={1}
            value={index}
            onChange={(e) => setIndex(Math.max(1, Number(e.target.value)))}
          />
        </label>
        <label className="field">
          <span>Override condition (pilot/testing only)</span>
          <select
            value={manual}
            onChange={(e) => setManual(e.target.value as ConditionId | '')}
            data-testid="condition-override"
          >
            <option value="">use rotation ({assign(index).condition})</option>
            {(Object.keys(CONDITIONS) as ConditionId[]).map((c) => (
              <option key={c} value={c}>
                {CONDITIONS[c].label}
              </option>
            ))}
          </select>
        </label>
        <table className="data" style={{ margin: '12px 0' }}>
          <tbody>
            {(Object.keys(CONDITIONS) as ConditionId[]).map((c) => (
              <tr key={c}>
                <th>{CONDITIONS[c].label}</th>
                <td>
                  {CONDITIONS[c].summary}{' '}
                  {CONDITIONS[c].experimentalNote && (
                    <em className="uncert">{CONDITIONS[c].experimentalNote}</em>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          className="btn primary"
          disabled={!code}
          data-testid="start-study"
          onClick={() => {
            const a = assign(index);
            save({
              participantCode: code,
              participantIndex: a.participantIndex,
              condition: manual || a.condition,
              taskOrder: [...a.taskOrder],
              phase: 'consent',
              taskIdx: 0,
              tasks: [],
              final: {},
            });
          }}
        >
          Start session
        </button>{' '}
        <a href="#/">Back to the open workspace</a>
      </div>
    );

  if (st.phase === 'consent')
    return (
      <div className="study-page">
        <h1>Consent (template placeholder)</h1>
        <p className="template-banner">{CONSENT_TEMPLATE}</p>
        <label className="inline">
          <input
            type="checkbox"
            checked={consentOk}
            onChange={(e) => setConsentOk(e.target.checked)}
            data-testid="consent-check"
          />
          Researcher confirms that informed consent was obtained under an approved protocol.
        </label>
        <p>
          <button
            className="btn primary"
            disabled={!consentOk}
            onClick={() => save({ ...st, phase: 'instructions' })}
            data-testid="consent-continue"
          >
            Continue
          </button>
        </p>
      </div>
    );

  if (st.phase === 'instructions') {
    const t = TASKS[st.taskOrder[st.taskIdx]!];
    return (
      <div className="study-page">
        <h1>
          Task {st.taskIdx + 1} of 2: {t.title}
        </h1>
        <p>{t.instructions}</p>
        <p className="field-hint">
          The values you will see are illustrative proxies, not engineering predictions.
        </p>
        <button
          className="btn primary"
          onClick={() => save({ ...st, phase: 'task' })}
          data-testid="begin-task"
        >
          Begin task
        </button>
      </div>
    );
  }

  if (st.phase === 'task')
    return (
      <TaskRunner
        scenario={scenario}
        st={st}
        onFinish={(rec) => {
          setResp({});
          save({ ...st, tasks: [...st.tasks, rec], phase: 'post-task' });
        }}
      />
    );

  if (st.phase === 'post-task')
    return (
      <div className="study-page">
        <h1>After task {st.taskIdx + 1}</h1>
        <label className="field" style={{ gridTemplateColumns: '1fr' }}>
          <span>Final design rationale: what did you decide, and which evidence did you use?</span>
          <textarea
            rows={4}
            value={String(resp.rationale ?? '')}
            onChange={(e) => setResp({ ...resp, rationale: e.target.value })}
            data-testid="rationale"
          />
        </label>
        {CAUSAL_QUESTIONS.map((q) => (
          <div key={q.id}>
            {q.kind === 'text' ? (
              <label className="field" style={{ gridTemplateColumns: '1fr' }}>
                <span>{q.text}</span>
                <textarea
                  rows={2}
                  value={String(resp[q.id] ?? '')}
                  onChange={(e) => setResp({ ...resp, [q.id]: e.target.value })}
                />
              </label>
            ) : (
              <fieldset style={{ border: 'none', padding: 0 }}>
                <legend>{q.text}</legend>
                {q.options.map((o) => (
                  <label key={o} className="inline">
                    <input
                      type="radio"
                      name={q.id}
                      checked={resp[q.id] === o}
                      onChange={() => setResp({ ...resp, [q.id]: o })}
                    />{' '}
                    {o}
                  </label>
                ))}
              </fieldset>
            )}
            <label className="field">
              <span>Confidence in this answer (1-5)</span>
              <input
                type="number"
                min={1}
                max={5}
                value={Number(resp[`${q.id}_conf`] ?? 3)}
                onChange={(e) => setResp({ ...resp, [`${q.id}_conf`]: Number(e.target.value) })}
              />
            </label>
          </div>
        ))}
        <button
          className="btn primary"
          data-testid="submit-post-task"
          onClick={() => {
            const tasks = st.tasks.map((t, i) => (i === st.tasks.length - 1 ? { ...t, responses: resp } : t));
            const last = st.taskIdx >= st.taskOrder.length - 1;
            setResp({});
            save({
              ...st,
              tasks,
              taskIdx: last ? st.taskIdx : st.taskIdx + 1,
              phase: last ? 'final' : 'instructions',
            });
          }}
        >
          Submit
        </button>
      </div>
    );

  if (st.phase === 'final')
    return (
      <div className="study-page">
        <h1>Final questions (draft instruments)</h1>
        <p className="template-banner">
          Draft research material. Custom items are not validated. Standard instruments are placeholders until
          their exact wording and permissions are verified.
        </p>
        <h2>Workload: NASA-TLX subscales (placeholder; insert the official instrument wording)</h2>
        {TLX_PLACEHOLDER.map((t) => (
          <label key={t.id} className="field">
            <span>{t.label} (0-100)</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Number(resp[t.id] ?? 50)}
              onChange={(e) => setResp({ ...resp, [t.id]: Number(e.target.value) })}
              aria-label={t.label}
            />
          </label>
        ))}
        <h2>Usability (placeholder)</h2>
        {UMUX_LITE_PLACEHOLDER.map((i) => (
          <Likert
            key={i.id}
            id={i.id}
            text={i.text}
            value={resp[i.id] as number | undefined}
            onChange={(v) => setResp({ ...resp, [i.id]: v })}
          />
        ))}
        <h2>Agency and ownership (custom draft items)</h2>
        {AGENCY_ITEMS.map((i) => (
          <Likert
            key={i.id}
            id={i.id}
            text={i.text}
            value={resp[i.id] as number | undefined}
            onChange={(v) => setResp({ ...resp, [i.id]: v })}
          />
        ))}
        <h2>Manipulation checks</h2>
        {MANIPULATION_CHECKS.map((m) => (
          <fieldset key={m.id} style={{ border: 'none', padding: 0, margin: '8px 0' }}>
            <legend>{m.text}</legend>
            {['yes', 'no', 'unsure'].map((o) => (
              <label key={o} className="inline">
                <input
                  type="radio"
                  name={m.id}
                  checked={resp[m.id] === o}
                  onChange={() => setResp({ ...resp, [m.id]: o })}
                />{' '}
                {o}
              </label>
            ))}
          </fieldset>
        ))}
        <button
          className="btn primary"
          data-testid="submit-final"
          onClick={() => save({ ...st, final: resp, phase: 'done' })}
        >
          Submit
        </button>
      </div>
    );

  const exportAll = () => {
    const out = {
      format: 'feltform-study-export',
      formatVersion: 1,
      note: 'Pilot/draft study data. Local export only; nothing was transmitted.',
      participantCode: st.participantCode,
      participantIndex: st.participantIndex,
      condition: st.condition,
      conditionLabel: CONDITIONS[st.condition].label,
      taskOrder: st.taskOrder,
      tasks: st.tasks,
      final: st.final,
    };
    downloadText(`feltform-study-${st.participantCode}.json`, JSON.stringify(out, null, 2));
    const rows = [['participant', 'condition', 'scope', 'item', 'value'].join(',')];
    for (const t of st.tasks)
      for (const [k, v] of Object.entries(t.responses))
        rows.push([st.participantCode, st.condition, t.taskId, k, v].map(csvField).join(','));
    for (const [k, v] of Object.entries(st.final))
      rows.push([st.participantCode, st.condition, 'final', k, v].map(csvField).join(','));
    downloadText(`feltform-study-${st.participantCode}-responses.csv`, rows.join('\n') + '\n', 'text/csv');
    const events = st.tasks.flatMap(
      (t) =>
        ((t.bundle as { session?: { events?: unknown[] } })?.session?.events ?? []) as Parameters<
          typeof eventsToCsv
        >[0],
    );
    downloadText(`feltform-study-${st.participantCode}-events.csv`, eventsToCsv(events), 'text/csv');
  };

  return (
    <div className="study-page">
      <h1>Session complete</h1>
      <p>
        Participant {st.participantCode} · {CONDITIONS[st.condition].label} · task order{' '}
        {st.taskOrder.join(', ')}
      </p>
      <button className="btn primary" onClick={exportAll} data-testid="export-study">
        Export JSON and CSV (local download)
      </button>{' '}
      <button
        className="btn danger"
        onClick={() => {
          if (window.confirm('Clear this participant from the browser? Export first.')) save(null);
        }}
      >
        Clear and start next participant
      </button>
    </div>
  );
}
