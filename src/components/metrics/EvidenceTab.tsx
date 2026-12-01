import { useState } from 'react';
import { useStore } from '../../lib/state/store';
import { metricEvidenceId } from '../../lib/evidence/ledger';
import type { MetricValue } from '../../lib/schemas';
import { fmtValue } from '../layout/BottomStrip';
import CausalInspector from './CausalInspector';
import TimeSlices from './TimeSlices';
import ReferencePanel from './ReferencePanel';
import LedgerPanel from './LedgerPanel';

const KEY = [
  'heat_stress.seating',
  'shade_cover.seating',
  'surface_temp.seating',
  'heat_stress.site',
  'wind.north-edge',
  'tree_risk.mean',
];

export function EvidenceLink({ id }: { id: string }) {
  const focus = useStore((s) => s.focusEvidence);
  const exists = useStore((s) => !!s.ledger[id]);
  return (
    <button
      className="btn small"
      style={{ fontFamily: 'var(--mono)', fontSize: 11, padding: '0 5px' }}
      onClick={() => focus(id)}
      disabled={!exists}
      title={exists ? 'Open this evidence record' : 'Record not in the ledger'}
      aria-label={`Evidence record ${id}`}
    >
      {id.length > 34 ? `${id.slice(0, 14)}…${id.slice(-16)}` : id}
    </button>
  );
}

function deltaClass(m: MetricValue, d: number): string {
  const big = m.unit === '%' ? Math.abs(d) >= 1 : Math.abs(d) >= 0.01;
  if (!big || m.increaseIs === 'neutral') return '';
  return (m.increaseIs === 'gain') === d > 0 ? 'gain' : 'burden';
}

export default function EvidenceTab() {
  const current = useStore((s) => s.current);
  const comp = useStore((s) => s.comparisonResult);
  const scenario = useStore((s) => s.scenario)!;
  const [showAll, setShowAll] = useState(false);
  if (!current) return <p aria-busy="true">Calculating the first analysis…</p>;
  const rows = current.metrics.filter((m) => showAll || KEY.includes(m.id));

  return (
    <div>
      <section className="section" aria-labelledby="ev-key">
        <h2 id="ev-key">Metrics · comparison point vs current</h2>
        {rows.map((m) => {
          const b = comp?.metrics.find((x) => x.id === m.id);
          const d = b ? m.value - b.value : 0;
          const max =
            m.unit === '%' ? 100 : m.unit === 'comparative index' ? Math.max(1, current.treeRisks.length) : 1;
          const rel =
            b && Math.abs(b.value) > (m.unit === '%' ? 1 : 0.05) ? (100 * d) / Math.abs(b.value) : null;
          return (
            <div className="metric-row" key={m.id} data-testid={`metric-${m.id}`}>
              <span>
                {m.label}
                <br />
                <span className="unit">
                  {m.unit} · {m.confidence} confidence{m.level ? ` · ${m.level} illustrative risk` : ''}
                </span>
              </span>
              <span style={{ textAlign: 'right' }}>
                <span className="val">
                  {b ? fmtValue(b.value, m.unit) : '–'} → {fmtValue(m.value, m.unit)}
                </span>
                <br />
                <span className={`val ${deltaClass(m, d)}`}>
                  {d >= 0 ? '+' : '−'}
                  {fmtValue(Math.abs(d), m.unit)}
                  {rel !== null && Math.abs(rel) >= 0.5 ? ` (${rel > 0 ? '+' : ''}${rel.toFixed(0)}%)` : ''}
                </span>
              </span>
              <div className="bar" aria-hidden="true">
                <span
                  style={{
                    width: `${(100 * Math.min(max, m.value)) / max}%`,
                    background:
                      m.increaseIs === 'gain'
                        ? 'var(--teal)'
                        : m.increaseIs === 'burden'
                          ? 'var(--coral)'
                          : 'var(--blue)',
                  }}
                />
                {b && <i style={{ left: `${(100 * Math.min(max, b.value)) / max}%` }} />}
              </div>
              <span style={{ gridColumn: '1 / -1' }}>
                <EvidenceLink id={metricEvidenceId(current.inputHash, m.id)} />
              </span>
            </div>
          );
        })}
        <button className="btn small" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
          {showAll ? 'Show key metrics only' : `Show all ${current.metrics.length} metrics`}
        </button>
      </section>

      <CausalInspector />

      <section className="section" aria-labelledby="ev-trees">
        <h2 id="ev-trees">Tree heat-stress risk (illustrative)</h2>
        <table className="data">
          <caption className="sr-only">Tree risk levels at comparison point and current design</caption>
          <thead>
            <tr>
              <th>Tree</th>
              <th>Comparison</th>
              <th>Current</th>
              <th>Confidence</th>
            </tr>
          </thead>
          <tbody>
            {current.treeRisks.map((t) => {
              const b = comp?.treeRisks.find((x) => x.treeId === t.treeId);
              return (
                <tr key={t.treeId}>
                  <td>{t.label}</td>
                  <td>{b?.level ?? 'new'}</td>
                  <td>
                    <span className={`badge ${t.level === 'high' ? 'high-risk' : ''}`}>{t.level}</span>{' '}
                    <span className="val">{t.value.toFixed(2)}</span>
                  </td>
                  <td>{t.confidence}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <TimeSlices />

      {(current.warnings.length > 0 || current.unsupportedInterpretations.length > 0) && (
        <section className="section" aria-labelledby="ev-warn">
          <h2 id="ev-warn">Uncertainty and limits</h2>
          {current.warnings.map((w, i) => (
            <p key={i} className="uncert">
              ⚠ {w} <EvidenceLink id={metricEvidenceId(current.inputHash, `warning.${i}`)} />
            </p>
          ))}
          <ul className="field-hint" style={{ paddingLeft: 16 }}>
            {current.unsupportedInterpretations.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </section>
      )}

      <ReferencePanel />
      <LedgerPanel />

      <section className="section" aria-labelledby="ev-table">
        <h2 id="ev-table">Table summary (non-3D)</h2>
        <details>
          <summary>
            All {current.metrics.length} metrics for {scenario.name}
          </summary>
          <table className="data">
            <caption className="sr-only">All metrics with comparison values</caption>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Comparison</th>
                <th>Current</th>
                <th>Δ</th>
                <th>Unit</th>
                <th>Conf.</th>
              </tr>
            </thead>
            <tbody>
              {current.metrics.map((m) => {
                const b = comp?.metrics.find((x) => x.id === m.id);
                return (
                  <tr key={m.id}>
                    <td>{m.label}</td>
                    <td className="num">{b ? fmtValue(b.value, m.unit) : '–'}</td>
                    <td className="num">{fmtValue(m.value, m.unit)}</td>
                    <td className="num">{b ? (m.value - b.value).toFixed(m.unit === '%' ? 1 : 3) : '–'}</td>
                    <td>{m.unit}</td>
                    <td>{m.confidence}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      </section>
    </div>
  );
}
