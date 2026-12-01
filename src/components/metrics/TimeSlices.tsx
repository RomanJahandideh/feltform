import { useStore } from '../../lib/state/store';
import { fmtValue } from '../layout/BottomStrip';

const METRICS = ['heat_stress.seating', 'shade_cover.seating', 'heat_stress.site', 'tree_risk.mean'];

export default function TimeSlices() {
  const ts = useStore((s) => s.timeSlices);
  const run = useStore((s) => s.runTimeSlices);
  return (
    <section className="section" aria-labelledby="ts-h">
      <h2 id="ts-h">Across time (illustrative slices)</h2>
      <p className="field-hint">
        The same comparison at every time/weather preset. Each preset uses its own default hour.
      </p>
      <button
        className="btn small"
        onClick={() => void run()}
        disabled={ts.status === 'running'}
        data-testid="run-timeslices"
      >
        {ts.status === 'running'
          ? 'Calculating…'
          : ts.status === 'ready'
            ? 'Recalculate across time'
            : 'Compare across time'}
      </button>
      {ts.status === 'ready' && (
        <>
          <table className="data" style={{ marginTop: 8 }} data-testid="timeslice-table">
            <caption className="sr-only">Comparison and current values for each time slice</caption>
            <thead>
              <tr>
                <th>Metric</th>
                {ts.rows.map((r) => (
                  <th key={r.presetId}>{r.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((id) => (
                <tr key={id}>
                  <td>{ts.rows[0]?.current.metrics.find((m) => m.id === id)?.label ?? id}</td>
                  {ts.rows.map((r) => {
                    const c = r.current.metrics.find((m) => m.id === id);
                    const b = r.comparison.metrics.find((m) => m.id === id);
                    if (!c || !b) return <td key={r.presetId}>–</td>;
                    const d = c.value - b.value;
                    const big = c.unit === '%' ? Math.abs(d) >= 1 : Math.abs(d) >= 0.01;
                    const good = c.increaseIs === 'gain' ? d > 0 : d < 0;
                    return (
                      <td key={r.presetId} className="num">
                        {fmtValue(b.value, c.unit)} → {fmtValue(c.value, c.unit)}{' '}
                        {big && <span className={good ? 'gain' : 'burden'}>{d > 0 ? '▲' : '▼'}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="uncert">
            ⚠ Do not choose a design only by its best-performing time slice. A change that helps one slice
            can be neutral or worse in another.
          </p>
        </>
      )}
    </section>
  );
}
