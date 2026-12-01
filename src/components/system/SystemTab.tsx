import { useStore } from '../../lib/state/store';
import { INITIATIVE_LEVELS } from '../../lib/schemas';
import { LEVEL_INFO } from '../../lib/critic/initiative';
import { PROXY_LIMITATIONS } from '../../lib/simulation/adapters';
import { ENGINE_VERSION } from '../../lib/simulation/config';

const REPO = 'https://github.com/RomanJahandideh/feltform';

export default function SystemTab() {
  const scenario = useStore((s) => s.scenario)!;
  const provider = useStore((s) => s.providerId);
  const external = useStore((s) => s.externalAvailable);
  const persist = useStore((s) => s.features.persist);
  const condition = useStore((s) => s.features.conditionId);
  return (
    <div>
      <section className="section card" aria-labelledby="sys-h" data-testid="system-card">
        <h2 id="sys-h">System card</h2>
        <dl>
          <dt className="unit">Intended use</dt>
          <dd>
            Research prototype for studying how designers reason about early-stage environmental consequences
            with embodied feedback, adjustable AI initiative and provenance.
          </dd>
          <dt className="unit">Not intended for</dt>
          <dd>
            Design approval, engineering or comfort prediction, code compliance, health or safety decisions,
            fairness assessment, or any real site.
          </dd>
          <dt className="unit">Supported inputs</dt>
          <dd>
            The fictional {scenario.name} scenario (v{scenario.version}); trees, shade canopies, four generic
            materials, one massing height/setback; .feltform.json and GeoJSON with stable IDs; imported
            reference grids (provenance kept, not verified).
          </dd>
          <dt className="unit">Unsupported claims</dt>
          <dd>
            Temperatures, UTCI/PET, wind speeds, CFD, validated simulation, fairness, emotion or health
            inference, study findings.
          </dd>
          <dt className="unit">Proxy assumptions and uncertainty sources</dt>
          <dd>
            <ul style={{ paddingLeft: 16 }}>
              {PROXY_LIMITATIONS.map((l) => (
                <li key={l.id}>{l.text}</li>
              ))}
            </ul>
          </dd>
          <dt className="unit">AI provider status</dt>
          <dd>
            Active:{' '}
            {provider === 'local'
              ? 'local deterministic critic (in this browser)'
              : 'external AI via server route'}{' '}
            · external route {external ? 'available' : 'not configured here (static hosting)'}
          </dd>
          <dt className="unit">Local vs external processing</dt>
          <dd>
            Analysis, local critic, logging and exports run in this browser. The external provider (optional)
            receives only metric values, evidence IDs, object parameters and your typed question/priority: no
            participant code, session id or notes.
          </dd>
          <dt className="unit">Editable action boundaries</dt>
          <dd>
            Eight validated action types; the AI can only propose, never apply; protected objects are excluded
            from AI proposals.
          </dd>
          <dt className="unit">Data retention</dt>
          <dd>
            {persist
              ? 'Autosaved in this browser (localStorage) until you clear it (File > Clear local data). Nothing is sent anywhere by default.'
              : 'This session is not saved in the browser.'}{' '}
            No analytics, cookies or trackers.
          </dd>
          <dt className="unit">Known failure modes</dt>
          <dd>
            <ul style={{ paddingLeft: 16 }}>
              <li>Proxies can move in a plausible direction while being numerically wrong.</li>
              <li>
                Geometric attribution can miss indirect influences (for example neighbourhood effects on tree
                risk).
              </li>
              <li>
                The local critic is rule-based; its questions can be repetitive or miss what matters to you.
              </li>
              <li>Very low sun angles produce long, coarse shadows (flagged as low confidence).</li>
            </ul>
          </dd>
          <dt className="unit">Version</dt>
          <dd>
            Engine {ENGINE_VERSION} ·{' '}
            <a href={`${REPO}/blob/main/CHANGELOG.md`} target="_blank" rel="noopener noreferrer">
              changelog
            </a>{' '}
            · {condition ? `study condition ${condition}` : 'open workspace'}
          </dd>
        </dl>
      </section>

      <section className="section card" aria-labelledby="isc-h">
        <h2 id="isc-h">Interaction strategy card</h2>
        <table className="data">
          <thead>
            <tr>
              <th>AI initiative</th>
              <th>What it does</th>
              <th>Research purpose</th>
            </tr>
          </thead>
          <tbody>
            {INITIATIVE_LEVELS.map((l) => (
              <tr key={l}>
                <td>{LEVEL_INFO[l].label}</td>
                <td>{LEVEL_INFO[l].plain}</td>
                <td>{LEVEL_INFO[l].researchPurpose}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="section" aria-labelledby="links-h">
        <h2 id="links-h">Documentation</h2>
        <ul style={{ paddingLeft: 16 }}>
          <li>
            <a href={`${REPO}#readme`} target="_blank" rel="noopener noreferrer">
              README and architecture
            </a>
          </li>
          <li>
            <a
              href={`${REPO}/blob/main/docs/simulation-assumptions.md`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Simulation assumptions
            </a>
          </li>
          <li>
            <a
              href={`${REPO}/blob/main/docs/study-protocol-draft.md`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Study protocol (draft)
            </a>
          </li>
          <li>
            <a href={`${REPO}/blob/main/docs/limitations.md`} target="_blank" rel="noopener noreferrer">
              Limitations
            </a>
          </li>
        </ul>
      </section>
    </div>
  );
}
