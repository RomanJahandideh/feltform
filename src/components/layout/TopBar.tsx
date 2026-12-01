import { useRef, useState, type ReactNode } from 'react';
import { useStore, type Mode } from '../../lib/state/store';
import { downloadText, eventsToCsv, trailToCsv } from '../../lib/export';
import { makeBundle } from '../../lib/replay';
import { ENGINE_VERSION } from '../../lib/simulation/config';
import { clearLocalData, parseImportedSession, REPLAY_HANDOFF_KEY } from '../../lib/state/persistence';
import { fromFeltformJson, fromGeoJSON, toFeltformJson, toGeoJSON, zoneMetricsCsv } from '../../lib/exchange';
import type { ImportReport } from '../../lib/exchange';
import PreferencesDialog from './PreferencesDialog';

const MODES: Array<{ id: Mode; label: string }> = [
  { id: 'explore', label: 'Explore' },
  { id: 'experience', label: 'Experience' },
  { id: 'compare', label: 'Compare' },
];

export default function TopBar({ taskBar }: { taskBar?: ReactNode }) {
  const scenario = useStore((s) => s.scenario)!;
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const presetId = useStore((s) => s.presetId);
  const setPreset = useStore((s) => s.setPreset);
  const features = useStore((s) => s.features);
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  const [menu, setMenu] = useState(false);
  const [prefs, setPrefs] = useState(false);
  const [report, setReport] = useState<{ title: string; r: ImportReport } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importKind = useRef<'session' | 'feltform' | 'geojson'>('session');

  const st = () => useStore.getState();
  const stamp = () => `${scenario.id}-${st().sessionId}`;
  const exportSession = (redacted: boolean) => {
    const snap = st().snapshot();
    if (!snap) return;
    downloadText(
      `feltform-session-${stamp()}${redacted ? '-redacted' : ''}.json`,
      JSON.stringify(makeBundle(snap, scenario, ENGINE_VERSION, st().now(), redacted), null, 2),
    );
    st().log('session_export', { redacted, kind: 'session' });
  };
  const exportExchange = (kind: 'feltform' | 'geojson' | 'csv' | 'gltf') => {
    const s = st();
    if (!s.design) return;
    if (kind === 'feltform')
      downloadText(`${stamp()}.feltform.json`, JSON.stringify(toFeltformJson(scenario, s.design), null, 2));
    if (kind === 'geojson')
      downloadText(
        `${stamp()}.geojson`,
        JSON.stringify(toGeoJSON(scenario, s.design), null, 2),
        'application/geo+json',
      );
    if (kind === 'csv' && s.current) {
      const label = scenario.presets.find((p) => p.id === s.presetId)?.label ?? s.presetId;
      downloadText(`${stamp()}-zone-metrics.csv`, zoneMetricsCsv(scenario, s.current, label), 'text/csv');
    }
    if (kind === 'gltf')
      void import('../../lib/exchange/gltf')
        .then((m) => m.exportGltf(scenario, s.design!))
        .then((g) => downloadText(`${stamp()}.gltf`, g, 'model/gltf+json'))
        .catch((e: unknown) =>
          s.setNotice(`glTF export failed: ${e instanceof Error ? e.message : 'error'}`),
        );
    s.log('exchange_export', { kind });
  };
  const openImport = (k: typeof importKind.current) => {
    importKind.current = k;
    fileRef.current?.click();
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const s = st();
    try {
      if (importKind.current === 'session') {
        const session = parseImportedSession(text, scenario.id);
        s.init(scenario, { restore: session, features: s.features });
        s.setNotice(`Imported session ${session.sessionId}.`);
      } else {
        const out =
          importKind.current === 'feltform' ? fromFeltformJson(text, scenario) : fromGeoJSON(text, scenario);
        setReport({ title: `Import report: ${f.name}`, r: out.report });
        if (out.design) s.importDesign(out.design, f.name);
      }
    } catch (e) {
      s.setNotice(e instanceof Error ? e.message : 'Import failed.');
    }
    if (fileRef.current) fileRef.current.value = '';
  };
  const openReplay = () => {
    const snap = st().snapshot();
    if (!snap) return;
    try {
      sessionStorage.setItem(
        REPLAY_HANDOFF_KEY,
        JSON.stringify(makeBundle(snap, scenario, ENGINE_VERSION, st().now(), false)),
      );
    } catch {
      st().setNotice(
        'Session too large to hand over directly; export it and import it in the researcher console.',
      );
    }
    window.location.hash = '#/researcher';
  };

  return (
    <header className="topbar">
      <div className="brand">
        <strong>FeltForm</strong>
        <span>Human-AI microclimate co-designer · research prototype</span>
      </div>
      <div className="segmented" role="tablist" aria-label="Interaction mode">
        {MODES.filter((m) => m.id !== 'experience' || features.experience).map((m) => (
          <button
            key={m.id}
            role="tab"
            className="tab"
            aria-selected={mode === m.id}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <span className="chip" title={scenario.disclaimer}>
        {scenario.name} <span className="unit">fictional</span>
      </span>
      <label className="inline">
        <span className="sr-only">Time and weather preset</span>
        <select
          value={presetId}
          onChange={(e) => setPreset(e.target.value)}
          aria-label="Time and weather preset"
        >
          {scenario.presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {taskBar}
      <span className="spacer" />
      <div className="segmented" role="group" aria-label="Terminology: public or research language">
        <button
          className="tab"
          aria-pressed={lang === 'public'}
          onClick={() => setLang('public')}
          title="Public language"
        >
          Public
        </button>
        <button
          className="tab"
          aria-pressed={lang === 'research'}
          onClick={() => setLang('research')}
          title="Research language"
        >
          Research
        </button>
      </div>
      <button className="btn" onClick={() => setPrefs(true)}>
        Accessibility
      </button>
      <div style={{ position: 'relative' }}>
        <button className="btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          File ▾
        </button>
        {menu && (
          <div className="menu" role="menu" onClick={() => setMenu(false)}>
            <button role="menuitem" className="btn" onClick={() => exportSession(false)}>
              Export session (JSON)
            </button>
            <button role="menuitem" className="btn" onClick={() => exportSession(true)}>
              Export session, free text redacted
            </button>
            <button
              role="menuitem"
              className="btn"
              onClick={() => {
                downloadText(`feltform-events-${stamp()}.csv`, eventsToCsv(st().events), 'text/csv');
                st().log('session_export', { kind: 'events-csv' });
              }}
            >
              Export event log (CSV)
            </button>
            <button
              role="menuitem"
              className="btn"
              onClick={() =>
                downloadText(`feltform-trail-${stamp()}.csv`, trailToCsv(st().trail), 'text/csv')
              }
            >
              Export decision trail (CSV)
            </button>
            <button role="menuitem" className="btn" onClick={() => exportExchange('csv')}>
              Export zone metrics (CSV)
            </button>
            <button role="menuitem" className="btn" onClick={() => exportExchange('feltform')}>
              Export design (.feltform.json)
            </button>
            <button role="menuitem" className="btn" onClick={() => exportExchange('geojson')}>
              Export design (GeoJSON)
            </button>
            <button role="menuitem" className="btn" onClick={() => exportExchange('gltf')}>
              Export geometry (glTF)
            </button>
            <hr style={{ borderColor: 'var(--line)', width: '100%' }} />
            <button role="menuitem" className="btn" onClick={() => openImport('session')}>
              Import session…
            </button>
            <button role="menuitem" className="btn" onClick={() => openImport('feltform')}>
              Import design (.feltform.json)…
            </button>
            <button role="menuitem" className="btn" onClick={() => openImport('geojson')}>
              Import design (GeoJSON)…
            </button>
            <button role="menuitem" className="btn" onClick={openReplay}>
              Open this session in replay
            </button>
            <hr style={{ borderColor: 'var(--line)', width: '100%' }} />
            {!features.conditionId && (
              <>
                <a role="menuitem" className="btn" href="#/study">
                  Study mode (researcher)
                </a>
                <a role="menuitem" className="btn" href="#/researcher">
                  Researcher console (replay)
                </a>
                <a role="menuitem" className="btn" href="#/exhibit">
                  Exhibition mode
                </a>
                <button
                  role="menuitem"
                  className="btn danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        'Reset the demo? Your current session will be replaced by the fictional baseline (export first if you want to keep it).',
                      )
                    ) {
                      clearLocalData();
                      st().init(scenario, { features: st().features });
                    }
                  }}
                >
                  Reset demo
                </button>
                <button
                  role="menuitem"
                  className="btn danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        'Delete all FeltForm data stored in this browser (session, preferences, study state)?',
                      )
                    ) {
                      clearLocalData();
                      window.location.reload();
                    }
                  }}
                >
                  Clear local data
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".json,.geojson,application/json,application/geo+json"
        className="sr-only"
        aria-label="Import file"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {prefs && <PreferencesDialog onClose={() => setPrefs(false)} />}
      {report && (
        <div
          className="dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-report-title"
        >
          <div className="dialog">
            <h2 id="import-report-title">{report.title}</h2>
            <p>
              {report.r.ok
                ? 'Imported. The change is undoable and recorded in the Decision Trail.'
                : 'Nothing was imported.'}
            </p>
            {(['errors', 'warnings', 'info'] as const).map((k) =>
              report.r[k].length ? (
                <div key={k}>
                  <h3 className={k === 'errors' ? 'burden' : k === 'warnings' ? 'uncert' : ''}>{k}</h3>
                  <ul>
                    {report.r[k].map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </div>
              ) : null,
            )}
            <button className="btn primary" autoFocus onClick={() => setReport(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
