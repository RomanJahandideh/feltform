import { useState } from 'react';
import { useStore } from '../../lib/state/store';
import type { BriefItem } from '../../lib/schemas';
import { checkBriefItem, newBriefId } from '../../lib/brief';

export default function BriefPanel() {
  const brief = useStore((s) => s.brief);
  const upsert = useStore((s) => s.upsertBrief);
  const remove = useStore((s) => s.removeBrief);
  const current = useStore((s) => s.current);
  const scenario = useStore((s) => s.scenario)!;
  const [text, setText] = useState('');
  const [kind, setKind] = useState<BriefItem['kind']>('intention');
  const [prot, setProt] = useState(true);
  const [zoneId, setZoneId] = useState('');
  const [source, setSource] = useState('');
  const [metricId, setMetricId] = useState('heat_stress.seating');
  const [op, setOp] = useState<'<=' | '>='>('<=');
  const [value, setValue] = useState(0.5);

  const add = () => {
    if (!text.trim()) return;
    upsert({
      id: newBriefId(brief),
      kind,
      text: text.trim(),
      protected: prot,
      sourceRef: source.trim() || undefined,
      zoneId: zoneId || undefined,
      status: 'user-entered',
      check: kind === 'numeric' ? { metricId, op, value } : undefined,
    });
    setText('');
  };

  return (
    <div className="card" aria-label="Design brief and constraints">
      <p className="field-hint">
        Intentions you write here are recorded as evidence. Protected items can never be modified by the AI.
        Only numeric rules with explicit logic are checked; nothing else is implied to be verified.
      </p>
      <ul style={{ paddingLeft: 16 }}>
        {brief.map((b) => {
          const chk = checkBriefItem(b, current);
          return (
            <li key={b.id} style={{ marginBottom: 6 }}>
              {b.protected && <span title="Protected intention">🔒 </span>}
              <strong>{b.kind}</strong>: {b.text}{' '}
              <span
                className={`badge ${chk.status === 'fail' ? 'high-risk' : chk.status === 'not-verifiable' ? 'low' : ''}`}
              >
                {chk.status}
              </span>
              <br />
              <span className="field-hint">
                {chk.detail} Status: {b.status}
                {b.zoneId ? ` · zone ${b.zoneId}` : ''}
                {b.sourceRef ? ` · source: ${b.sourceRef}` : ''}
              </span>{' '}
              <select
                aria-label={`Status of ${b.text}`}
                value={b.status}
                onChange={(e) => upsert({ ...b, status: e.target.value as BriefItem['status'] })}
              >
                {(['user-entered', 'verified', 'outdated', 'unresolved'] as const).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>{' '}
              <button className="btn small" onClick={() => remove(b.id)} aria-label={`Remove ${b.text}`}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>
      <label className="field" style={{ gridTemplateColumns: '1fr' }}>
        <span>New brief item</span>
        <input
          type="text"
          value={text}
          maxLength={400}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Keep the north lawn open for events"
          data-testid="brief-text"
        />
      </label>
      <div className="inline">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as BriefItem['kind'])}
          aria-label="Brief item type"
        >
          <option value="intention">intention</option>
          <option value="rule">plain-language rule</option>
          <option value="numeric">numeric constraint</option>
        </select>
        <label className="inline">
          <input type="checkbox" checked={prot} onChange={(e) => setProt(e.target.checked)} /> protected
        </label>
        <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} aria-label="Applicable zone">
          <option value="">whole site</option>
          {scenario.zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))}
        </select>
      </div>
      {kind === 'numeric' && (
        <div className="inline">
          <select value={metricId} onChange={(e) => setMetricId(e.target.value)} aria-label="Metric">
            {(current?.metrics ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <select value={op} onChange={(e) => setOp(e.target.value as '<=' | '>=')} aria-label="Comparison">
            <option>{'<='}</option>
            <option>{'>='}</option>
          </select>
          <input
            type="number"
            step={0.01}
            value={value}
            onChange={(e) => setValue(Number(e.target.value))}
            aria-label="Threshold"
          />
        </div>
      )}
      <input
        type="text"
        value={source}
        onChange={(e) => setSource(e.target.value)}
        placeholder="Source (URL or document, optional)"
        aria-label="Source reference"
        style={{ width: '100%', margin: '6px 0' }}
      />
      <button className="btn small primary" onClick={add} data-testid="brief-add">
        Add to brief
      </button>
    </div>
  );
}
