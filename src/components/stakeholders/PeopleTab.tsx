import { useMemo, useState } from 'react';
import { useStore } from '../../lib/state/store';
import {
  conflictZones,
  lensMatrix,
  NO_FAIRNESS_NOTE,
  USER_ENTERED_NOTE,
  WEIGHTABLE,
} from '../../lib/stakeholders';
import { metricEvidenceId } from '../../lib/evidence/ledger';
import { rectCenter } from '../../lib/scenarios';
import type { DeliberationRecord, StakeholderPriority } from '../../lib/schemas';
import PlanView from '../comparison/PlanView';

function RoleEditor({
  p,
  onSave,
  onDelete,
}: {
  p: StakeholderPriority;
  onSave: (p: StakeholderPriority) => void;
  onDelete: () => void;
}) {
  const zones = useStore((s) => s.scenario!.zones);
  const [d, setD] = useState(p);
  return (
    <div className="card">
      <label className="field">
        <span>Role name</span>
        <input
          type="text"
          value={d.label}
          maxLength={80}
          onChange={(e) => setD({ ...d, label: e.target.value })}
        />
      </label>
      <label className="field">
        <span>Who set this priority?</span>
        <input
          type="text"
          value={d.enteredBy}
          maxLength={80}
          onChange={(e) => setD({ ...d, enteredBy: e.target.value })}
        />
      </label>
      <p className="unit">Metric weights (-1 = wants it lower, +1 = wants it higher)</p>
      {WEIGHTABLE.map((w) => (
        <label key={w.key} className="field">
          <span>{w.label}</span>
          <input
            type="number"
            min={-1}
            max={1}
            step={0.1}
            value={d.metricWeights[w.key] ?? 0}
            onChange={(e) =>
              setD({
                ...d,
                metricWeights: {
                  ...d.metricWeights,
                  [w.key]: Math.max(-1, Math.min(1, Number(e.target.value))),
                },
              })
            }
          />
        </label>
      ))}
      <p className="unit">Zone importance (0 to 1)</p>
      {zones.map((z) => (
        <label key={z.id} className="field">
          <span>{z.label}</span>
          <input
            type="number"
            min={0}
            max={1}
            step={0.1}
            value={d.zoneWeights[z.id] ?? 0}
            onChange={(e) =>
              setD({
                ...d,
                zoneWeights: { ...d.zoneWeights, [z.id]: Math.max(0, Math.min(1, Number(e.target.value))) },
              })
            }
          />
        </label>
      ))}
      <label className="field" style={{ gridTemplateColumns: '1fr' }}>
        <span>Notes</span>
        <input
          type="text"
          value={d.notes ?? ''}
          maxLength={500}
          onChange={(e) => setD({ ...d, notes: e.target.value })}
        />
      </label>
      <div className="inline">
        <button className="btn small primary" onClick={() => onSave(d)}>
          Save role
        </button>
        <button className="btn small danger" onClick={onDelete}>
          Delete role
        </button>
      </div>
    </div>
  );
}

export default function PeopleTab() {
  const s = useStore();
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<DeliberationRecord['status']>('unresolved');
  const [decidedBy, setDecidedBy] = useState('');
  const [zoneId, setZoneId] = useState('');
  const scenario = s.scenario!;
  const cur = s.current;
  const cmp = s.comparisonResult;

  const ctx = useMemo(() => {
    if (!cur || !cmp) return null;
    const metrics = cur.metrics.map((m) => {
      const b = cmp.metrics.find((x) => x.id === m.id)?.value ?? m.value;
      return {
        id: m.id,
        label: m.label,
        unit: m.unit,
        confidence: m.confidence,
        baseline: b,
        current: m.value,
        delta: m.value - b,
        increaseIs: m.increaseIs,
        baselineEvidenceId: metricEvidenceId(cmp.inputHash, m.id),
        currentEvidenceId: metricEvidenceId(cur.inputHash, m.id),
      };
    });
    return { metrics, zones: scenario.zones.map((z) => ({ id: z.id, label: z.label, rect: z.rect })) };
  }, [cur, cmp, scenario]);

  const cells = ctx ? lensMatrix(s.stakeholders, ctx) : [];
  const conflicts = conflictZones(cells);
  const zoneIds = [...new Set(cells.map((c) => c.zoneId))];
  const label = (id: string) => s.stakeholders.find((x) => x.stakeholderId === id)?.label ?? id;
  const zlabel = (id: string) => scenario.zones.find((z) => z.id === id)?.label ?? id;

  return (
    <div>
      <p className="template-banner">
        {NO_FAIRNESS_NOTE} {USER_ENTERED_NOTE}
      </p>

      <section className="section" aria-labelledby="matrix-h">
        <h2 id="matrix-h">Trade-off matrix (comparison point → current)</h2>
        <p className="field-hint">
          Each cell is the change in this zone weighted by that role's declared priorities. Roles are never
          added together.
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table className="data" data-testid="tradeoff-matrix">
            <caption className="sr-only">Gains and burdens by declared role and zone</caption>
            <thead>
              <tr>
                <th>Role</th>
                {zoneIds.map((z) => (
                  <th key={z}>{zlabel(z)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.stakeholders.map((r) => (
                <tr key={r.stakeholderId}>
                  <td>{r.label}</td>
                  {zoneIds.map((z) => {
                    const c = cells.find((x) => x.stakeholderId === r.stakeholderId && x.zoneId === z);
                    if (!c)
                      return (
                        <td key={z} className="unit">
                          –
                        </td>
                      );
                    return (
                      <td
                        key={z}
                        className={c.direction === 'gain' ? 'gain' : c.direction === 'burden' ? 'burden' : ''}
                        title={c.contributions
                          .map((x) => `${x.metricId}: Δ${x.delta.toFixed(3)} × ${x.weight}`)
                          .join('\n')}
                      >
                        {c.direction === 'gain' ? '▲ gain' : c.direction === 'burden' ? '▼ burden' : '· none'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section" aria-labelledby="pins-h">
        <h2 id="pins-h">Spatial conflict pins</h2>
        {conflicts.length ? (
          <>
            <div style={{ height: 220 }}>
              <PlanView
                scenario={scenario}
                design={s.design!}
                result={s.current}
                layer="none"
                view="single"
                pattern={false}
                pins={conflicts.map((c) => ({
                  ...rectCenter(scenario.zones.find((z) => z.id === c.zoneId)!.rect),
                  label: zlabel(c.zoneId),
                }))}
                ariaLabel={`Plan with ${conflicts.length} conflict pins`}
              />
            </div>
            <ul style={{ paddingLeft: 16 }} data-testid="conflict-list">
              {conflicts.map((c) => (
                <li key={c.zoneId}>
                  <strong>{zlabel(c.zoneId)}</strong>: gain for {c.gainers.map(label).join(', ')}; burden for{' '}
                  {c.burdened.map(label).join(', ')}.{' '}
                  <button className="btn small" onClick={() => setZoneId(c.zoneId)}>
                    Record a deliberation
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="field-hint">
            No zone currently shows a gain for one declared role and a burden for another.
          </p>
        )}
      </section>

      <section className="section" aria-labelledby="delib-h">
        <h2 id="delib-h">Deliberation record</h2>
        <p className="field-hint">
          Conflicts are never resolved automatically. Record what people decided, and who.
        </p>
        <label className="field" style={{ gridTemplateColumns: '1fr' }}>
          <span>Note</span>
          <textarea
            rows={2}
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            data-testid="deliberation-note"
          />
        </label>
        <div className="inline">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as DeliberationRecord['status'])}
            aria-label="Deliberation status"
          >
            <option value="agreement">agreement</option>
            <option value="unresolved">unresolved conflict</option>
            <option value="deferred">deferred decision</option>
          </select>
          <select value={zoneId} onChange={(e) => setZoneId(e.target.value)} aria-label="Zone">
            <option value="">no specific zone</option>
            {scenario.zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={decidedBy}
            maxLength={80}
            onChange={(e) => setDecidedBy(e.target.value)}
            placeholder="Decided by"
            aria-label="Decided by"
          />
          <button
            className="btn small primary"
            disabled={!note.trim()}
            onClick={() => {
              const related = cells
                .filter((c) => !zoneId || c.zoneId === zoneId)
                .filter((c) => c.direction !== 'neutral');
              s.addDeliberation({
                note: note.trim(),
                status,
                decidedBy: decidedBy.trim(),
                zoneId: zoneId || undefined,
                stakeholderIds: [...new Set(related.map((c) => c.stakeholderId))],
                relatedEvidenceIds: [...new Set(related.flatMap((c) => c.evidenceIds))].slice(0, 20),
              });
              setNote('');
            }}
          >
            Add to record
          </button>
        </div>
        <ul style={{ paddingLeft: 16 }}>
          {s.deliberations.map((d) => (
            <li key={d.id}>
              <span
                className={`badge ${d.status === 'unresolved' ? 'high-risk' : d.status === 'deferred' ? 'low' : ''}`}
              >
                {d.status}
              </span>{' '}
              {d.note}
              <span className="field-hint">
                {' '}
                · {d.zoneId ? zlabel(d.zoneId) : 'site'} · roles:{' '}
                {d.stakeholderIds.map(label).join(', ') || 'none'} · by {d.decidedBy || 'unspecified'} ·{' '}
                {d.relatedEvidenceIds.length} evidence links
              </span>{' '}
              <select
                value={d.status}
                onChange={(e) =>
                  s.updateDeliberation(d.id, { status: e.target.value as DeliberationRecord['status'] })
                }
                aria-label="Change status"
              >
                <option value="agreement">agreement</option>
                <option value="unresolved">unresolved</option>
                <option value="deferred">deferred</option>
              </select>
            </li>
          ))}
        </ul>
      </section>

      <section className="section" aria-labelledby="roles-h">
        <h2 id="roles-h">Declared roles</h2>
        <p className="field-hint">
          Examples to rename, re-weight or delete. Never inferred from demographic categories.
        </p>
        {s.stakeholders.map((p) =>
          editing === p.stakeholderId ? (
            <RoleEditor
              key={p.stakeholderId}
              p={p}
              onSave={(np) => {
                s.upsertStakeholder(np);
                setEditing(null);
              }}
              onDelete={() => {
                s.removeStakeholder(p.stakeholderId);
                setEditing(null);
              }}
            />
          ) : (
            <div
              key={p.stakeholderId}
              className="inline"
              style={{ justifyContent: 'space-between', margin: '4px 0' }}
            >
              <span>
                {p.label} <span className="unit">set by {p.enteredBy || 'unspecified'}</span>
              </span>
              <button className="btn small" onClick={() => setEditing(p.stakeholderId)}>
                Edit
              </button>
            </div>
          ),
        )}
        <button
          className="btn small"
          onClick={() => {
            const id = `role-${s.stakeholders.length + 1}-${Date.now() % 1000}`;
            s.upsertStakeholder({
              stakeholderId: id,
              label: 'New role',
              enteredBy: '',
              metricWeights: {},
              zoneWeights: { site: 1 },
              provenance: 'user-entered',
            });
            setEditing(id);
          }}
        >
          + Add role
        </button>
      </section>
    </div>
  );
}
