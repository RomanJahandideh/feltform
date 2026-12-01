import { useEffect, type ReactNode } from 'react';
import type { InitiativeLevel, Scenario } from '../lib/schemas';
import { DEFAULT_FEATURES, useStore, type Features } from '../lib/state/store';
import { loadSession } from '../lib/state/persistence';
import { externalCriticAvailable } from '../lib/critic/provider';
import TopBar from '../components/layout/TopBar';
import BottomStrip from '../components/layout/BottomStrip';
import LeftPanel from '../components/editing/LeftPanel';
import RightPanel from '../components/layout/RightPanel';
import Viewport from '../components/scene/Viewport';
import Onboarding from '../components/layout/Onboarding';
import { NOTICE } from '../lib/terms';

export function useGlobalShortcuts() {
  const undo = useStore((s) => s.undoStep);
  const redo = useStore((s) => s.redoStep);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [undo, redo]);
}

export function NoticeBar() {
  const notice = useStore((s) => s.notice);
  const setNotice = useStore((s) => s.setNotice);
  const lang = useStore((s) => s.lang);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice, setNotice]);
  return (
    <div className="notice" role="note">
      <span>
        {lang === 'public'
          ? 'A research demo: colours compare designs roughly. They are not real temperatures or measurements.'
          : NOTICE}
      </span>
      {notice && (
        <span className="flash" role="status">
          {notice}{' '}
          <button className="btn small" onClick={() => setNotice(null)} aria-label="Dismiss message">
            ×
          </button>
        </span>
      )}
    </div>
  );
}

/** The full working layout. Used by the main route and inside study tasks. */
export function WorkspaceLayout({ taskBar }: { taskBar?: ReactNode }) {
  useGlobalShortcuts();
  return (
    <div className="app">
      <a className="skip-link" href="#right-panel">
        Skip to evidence and AI panels
      </a>
      <TopBar taskBar={taskBar} />
      <NoticeBar />
      <aside className="left" aria-label="Design objects and properties">
        <LeftPanel />
      </aside>
      <main className="viewport" aria-label="3D site view">
        <Viewport />
      </main>
      <aside className="right" id="right-panel" aria-label="Evidence, AI, people, history and system">
        <RightPanel />
      </aside>
      <BottomStrip />
    </div>
  );
}

export default function Workspace({
  scenario,
  features,
  initiative,
}: {
  scenario: Scenario;
  features?: Features;
  initiative?: InitiativeLevel;
}) {
  const init = useStore((s) => s.init);
  const setNotice = useStore((s) => s.setNotice);
  const setExternalAvailable = useStore((s) => s.setExternalAvailable);
  const ready = useStore((s) => s.scenario?.id === scenario.id && !!s.design);

  useEffect(() => {
    const f = features ?? DEFAULT_FEATURES;
    const saved = f.persist ? loadSession(scenario.id) : { status: 'none' as const };
    init(scenario, { restore: saved.status === 'ok' ? saved.session : null, features: f, initiative });
    if (saved.status === 'invalid') setNotice(saved.message);
    if (saved.status === 'ok')
      setNotice('Restored your locally saved session. Use File > Reset demo to start fresh.');
    void externalCriticAvailable().then(setExternalAvailable);
  }, [scenario, features, initiative, init, setNotice, setExternalAvailable]);

  if (!ready)
    return (
      <div className="center-state" aria-busy="true">
        <p>Preparing the workspace…</p>
      </div>
    );
  return (
    <>
      <WorkspaceLayout />
      {features?.conditionId ? null : <Onboarding />}
    </>
  );
}
