import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { loadScenario } from '../lib/scenarios';
import type { Scenario } from '../lib/schemas';

const Workspace = lazy(() => import('./Workspace'));
const StudyPage = lazy(() => import('../components/study/StudyPage'));
const ResearcherPage = lazy(() => import('../components/researcher/ResearcherPage'));
const ExhibitPage = lazy(() => import('../components/exhibit/ExhibitPage'));

type Route = 'workspace' | 'study' | 'researcher' | 'exhibit';
function routeFromHash(): Route {
  const h = window.location.hash.replace(/^#\/?/, '');
  if (h.startsWith('study')) return 'study';
  if (h.startsWith('researcher')) return 'researcher';
  if (h.startsWith('exhibit')) return 'exhibit';
  return 'workspace';
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <div className="center-state" role="alert">
          <div>
            <h1>Something went wrong</h1>
            <p>{this.state.error.message}</p>
            <p>Your locally saved session is kept. Reloading usually recovers it.</p>
            <button className="btn primary" onClick={() => window.location.reload()}>
              Reload
            </button>
          </div>
        </div>
      );
    return this.props.children;
  }
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash());
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const on = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    let alive = true;
    setError(null);
    loadScenario(import.meta.env.BASE_URL)
      .then((s) => alive && setScenario(s))
      .catch(
        (e: unknown) => alive && setError(e instanceof Error ? e.message : 'Could not load the scenario.'),
      );
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (error)
    return (
      <div className="center-state" role="alert">
        <div>
          <h1>FeltForm could not start</h1>
          <p>{error}</p>
          <button className="btn primary" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  if (!scenario)
    return (
      <div className="center-state" aria-busy="true">
        <p>Loading North Campus Commons (fictional scenario)…</p>
      </div>
    );
  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <div className="center-state" aria-busy="true">
            <p>Loading…</p>
          </div>
        }
      >
        {route === 'study' && <StudyPage scenario={scenario} />}
        {route === 'researcher' && <ResearcherPage scenario={scenario} />}
        {route === 'exhibit' && <ExhibitPage scenario={scenario} />}
        {route === 'workspace' && <Workspace scenario={scenario} />}
      </Suspense>
    </ErrorBoundary>
  );
}
