import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../lib/state/store';
import type { EvidenceRecord } from '../../lib/schemas';

const CLAIM_CLASS: Record<EvidenceRecord['claimType'], string> = {
  observed: '',
  derived: 'gain',
  interpretation: 'uncert',
  unsupported: 'burden',
};

export function RecordView({ r }: { r: EvidenceRecord }) {
  return (
    <table className="data" data-testid="evidence-record">
      <tbody>
        <tr>
          <th>ID</th>
          <td style={{ fontFamily: 'var(--mono)', wordBreak: 'break-all' }}>{r.id}</td>
        </tr>
        <tr>
          <th>Claim type</th>
          <td className={CLAIM_CLASS[r.claimType]}>{r.claimType}</td>
        </tr>
        <tr>
          <th>Source</th>
          <td>
            {r.sourceType} · {r.sourceId}
          </td>
        </tr>
        {r.engineName && (
          <tr>
            <th>Engine</th>
            <td>
              {r.engineName} {r.engineVersion}
            </td>
          </tr>
        )}
        {r.inputHash && (
          <tr>
            <th>Input hash</th>
            <td className="val">{r.inputHash}</td>
          </tr>
        )}
        <tr>
          <th>Scenario version</th>
          <td>{r.scenarioVersion}</td>
        </tr>
        {r.timePreset && (
          <tr>
            <th>Time preset</th>
            <td>{r.timePreset}</td>
          </tr>
        )}
        {r.spatialExtent && (
          <tr>
            <th>Where</th>
            <td>
              {r.spatialExtent.kind === 'zone'
                ? `zone ${r.spatialExtent.zoneId}`
                : r.spatialExtent.kind === 'point'
                  ? `point (${r.spatialExtent.x.toFixed(1)}, ${r.spatialExtent.z.toFixed(1)})`
                  : r.spatialExtent.kind === 'object'
                    ? `object ${r.spatialExtent.objectId}`
                    : 'whole site'}
            </td>
          </tr>
        )}
        {r.value !== undefined && (
          <tr>
            <th>Value</th>
            <td>
              {String(r.value)} {r.unitOrProxyLabel ?? ''}
            </td>
          </tr>
        )}
        <tr>
          <th>Confidence</th>
          <td>{r.confidence}</td>
        </tr>
        {r.validityRange && (
          <tr>
            <th>Validity range</th>
            <td>{r.validityRange}</td>
          </tr>
        )}
        <tr>
          <th>Assumptions</th>
          <td>
            <ul style={{ paddingLeft: 14, margin: 0 }}>
              {r.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </td>
        </tr>
        {r.provenance && (
          <tr>
            <th>Provenance</th>
            <td>
              {Object.entries(r.provenance)
                .map(([k, v]) => `${k}: ${v}`)
                .join(' · ')}
            </td>
          </tr>
        )}
        <tr>
          <th>Recorded at</th>
          <td>{(r.createdAtSessionMs / 1000).toFixed(1)} s into session</td>
        </tr>
      </tbody>
    </table>
  );
}

export default function LedgerPanel() {
  const ledger = useStore((s) => s.ledger);
  const focused = useStore((s) => s.focusedEvidenceId);
  const focus = useStore((s) => s.focusEvidence);
  const current = useStore((s) => s.current);
  const [filter, setFilter] = useState<'current' | 'all' | 'interpretation' | 'imported' | 'people'>(
    'current',
  );
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [focused]);
  const all = Object.values(ledger);
  const list = all.filter((r) =>
    filter === 'current'
      ? r.inputHash === current?.inputHash
      : filter === 'interpretation'
        ? r.claimType === 'interpretation' || r.claimType === 'unsupported'
        : filter === 'imported'
          ? r.sourceType === 'imported-reference'
          : filter === 'people'
            ? r.sourceType === 'user-priority' || r.sourceType === 'design-rule'
            : true,
  );
  const f = focused ? ledger[focused] : null;
  return (
    <section className="section" aria-labelledby="ledger-h" ref={ref}>
      <h2 id="ledger-h">Evidence ledger</h2>
      {f && (
        <div className="card" style={{ borderColor: 'var(--teal)' }}>
          <RecordView r={f} />
          <button className="btn small" onClick={() => focus(null)}>
            Close record
          </button>
        </div>
      )}
      <label className="inline">
        Show
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          aria-label="Ledger filter"
        >
          <option value="current">current analysis</option>
          <option value="all">all ({all.length})</option>
          <option value="interpretation">interpretations and unsupported</option>
          <option value="imported">imported reference</option>
          <option value="people">priorities and brief</option>
        </select>
      </label>
      <ul className="object-list" style={{ maxHeight: 180 }}>
        {list.slice(-200).map((r) => (
          <li key={r.id}>
            <button onClick={() => focus(r.id)} aria-current={focused === r.id}>
              <span className={CLAIM_CLASS[r.claimType]}>{r.metricId ?? r.sourceType}</span>
              <span className="kind">{r.claimType}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
