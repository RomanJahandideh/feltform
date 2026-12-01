import { useRef, useState } from 'react';
import { useStore } from '../../lib/state/store';
import { compareProxyToReference } from '../../lib/simulation/validation';
import { PROXY_LIMITATIONS, ImportedReferenceAdapter } from '../../lib/simulation/adapters';

export default function ReferencePanel() {
  const reference = useStore((s) => s.reference);
  const importReference = useStore((s) => s.importReference);
  const clear = useStore((s) => s.clearReference);
  const viewSource = useStore((s) => s.viewSource);
  const setViewSource = useStore((s) => s.setViewSource);
  const layerId = useStore((s) => s.referenceLayerId);
  const current = useStore((s) => s.current);
  const presetId = useStore((s) => s.presetId);
  const [report, setReport] = useState<{ ok: boolean; issues: string[]; warnings: string[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = (text: string) => setReport(importReference(text));
  const d = reference?.dataset;
  const layer = d?.layers.find((l) => l.id === layerId);
  const cmp =
    d && layer?.comparableProxyLayer && current && !d.metadata.syntheticExample
      ? compareProxyToReference(current, layer.comparableProxyLayer, d, layer.id)
      : null;
  const presetMismatch = d?.metadata.presetId && d.metadata.presetId !== presetId;

  return (
    <section className="section" aria-labelledby="ref-h">
      <h2 id="ref-h">Analysis sources</h2>
      <div className="card">
        <p>
          <span className="badge">BUILT-IN PROXY</span> FeltForm fast proxy · illustrative, recalculates on
          every edit.
        </p>
        <details>
          <summary className="field-hint">Limitations</summary>
          <ul className="field-hint" style={{ paddingLeft: 16 }}>
            {PROXY_LIMITATIONS.map((l) => (
              <li key={l.id}>{l.text}</li>
            ))}
          </ul>
        </details>
      </div>
      <div className="card">
        <p>
          <span className="badge low">IMPORTED REFERENCE</span> Precomputed grids you supply from another
          workflow (for example a validated environmental tool). FeltForm does not compute or vouch for them.
        </p>
        <div className="inline">
          <button className="btn small" onClick={() => file.current?.click()}>
            Import reference grid…
          </button>
          <button
            className="btn small"
            onClick={() =>
              void fetch(`${import.meta.env.BASE_URL}examples/reference/synthetic-import-format-example.json`)
                .then((r) => r.text())
                .then(load)
            }
          >
            Load format example (synthetic)
          </button>
          {reference && (
            <button className="btn small" onClick={clear}>
              Remove
            </button>
          )}
        </div>
        <input
          ref={file}
          type="file"
          accept=".json"
          className="sr-only"
          aria-label="Reference grid file"
          onChange={(e) => void e.target.files?.[0]?.text().then(load)}
        />
        {report && (
          <div role="status" style={{ marginTop: 6 }}>
            <strong className={report.ok ? 'gain' : 'burden'}>
              {report.ok ? 'Imported.' : 'Not imported.'}
            </strong>
            <ul style={{ paddingLeft: 16 }}>
              {report.issues.map((i) => (
                <li key={i} className="burden">
                  {i}
                </li>
              ))}
              {report.warnings.map((w) => (
                <li key={w} className="uncert">
                  {w}
                </li>
              ))}
            </ul>
          </div>
        )}
        {d && (
          <>
            <table className="data">
              <tbody>
                <tr>
                  <th>File</th>
                  <td>{d.metadata.filename}</td>
                </tr>
                <tr>
                  <th>Source tool</th>
                  <td>{d.metadata.sourceTool}</td>
                </tr>
                <tr>
                  <th>Timestamp</th>
                  <td>{d.metadata.timestamp}</td>
                </tr>
                <tr>
                  <th>Units</th>
                  <td>{d.metadata.units}</td>
                </tr>
                <tr>
                  <th>Resolution</th>
                  <td>{d.metadata.spatialResolution}</td>
                </tr>
                <tr>
                  <th>CRS</th>
                  <td>{d.metadata.crsLabel}</td>
                </tr>
                <tr>
                  <th>Notes</th>
                  <td>{d.metadata.provenanceNotes}</td>
                </tr>
              </tbody>
            </table>
            <label className="inline" style={{ marginTop: 6 }}>
              <input
                type="checkbox"
                checked={viewSource === 'reference'}
                onChange={(e) => setViewSource(e.target.checked ? 'reference' : 'proxy', layerId)}
              />
              Show imported layer in the plan view (amber dashed frame)
            </label>
            <ul className="field-hint" style={{ paddingLeft: 16 }}>
              {new ImportedReferenceAdapter(d).describeLimitations().map((l) => (
                <li key={l.id}>{l.text}</li>
              ))}
            </ul>
            <h3>Proxy vs reference</h3>
            {d.metadata.syntheticExample ? (
              <p className="uncert">
                Scores hidden: this is the synthetic format example, not real reference data.
              </p>
            ) : !layer?.comparableProxyLayer ? (
              <p className="field-hint">The layer does not declare a comparable proxy layer.</p>
            ) : cmp ? (
              <>
                {presetMismatch && (
                  <p className="uncert">
                    The file was produced for preset "{d.metadata.presetId}"; switch to it before reading
                    these scores.
                  </p>
                )}
                <table className="data">
                  <tbody>
                    <tr>
                      <th>Paired cells</th>
                      <td className="num">{cmp.n}</td>
                    </tr>
                    <tr>
                      <th>Spatial correlation (Pearson r)</th>
                      <td className="num">{cmp.pearson === null ? 'n/a' : cmp.pearson.toFixed(3)}</td>
                    </tr>
                    <tr>
                      <th>Mean absolute error</th>
                      <td className="num">{cmp.mae === null ? cmp.maeReason : cmp.mae.toFixed(3)}</td>
                    </tr>
                    <tr>
                      <th>Hotspot overlap (top 20%, Jaccard)</th>
                      <td className="num">
                        {cmp.hotspotOverlap === null ? 'n/a' : cmp.hotspotOverlap.toFixed(3)}
                      </td>
                    </tr>
                    <tr>
                      <th>Rank-order consistency of alternatives</th>
                      <td>
                        Needs reference values for at least three design alternatives; this file holds one
                        grid.
                      </td>
                    </tr>
                  </tbody>
                </table>
                {cmp.warnings.map((w) => (
                  <p key={w} className="uncert">
                    ⚠ {w}
                  </p>
                ))}
              </>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
