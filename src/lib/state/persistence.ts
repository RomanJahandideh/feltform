import type { SavedSession } from '../schemas';
import { migrateSession } from '../replay';

export const STORAGE_KEY = 'feltform:session:v1';
export const CORRUPT_KEY = 'feltform:session:v1:unreadable';
export const ONBOARDING_KEY = 'feltform:onboarding-done';
export const PREFS_KEY = 'feltform:prefs:v1';
export const STUDY_KEY = 'feltform:study:v1';
export const REPLAY_HANDOFF_KEY = 'feltform:replay-handoff';

export type LoadOutcome =
  | { status: 'none' }
  | { status: 'ok'; session: SavedSession }
  | { status: 'invalid'; message: string };

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Never throws. An unreadable save is copied aside, not silently discarded. */
export function loadSession(expectedScenarioId: string): LoadOutcome {
  const s = storage();
  if (!s) return { status: 'none' };
  const raw = s.getItem(STORAGE_KEY);
  if (!raw) return { status: 'none' };
  try {
    const { session } = migrateSession(JSON.parse(raw));
    if (session.scenarioId !== expectedScenarioId) throw new Error('scenario');
    return { status: 'ok', session };
  } catch {
    try {
      s.setItem(CORRUPT_KEY, raw);
      s.removeItem(STORAGE_KEY);
    } catch {
      /* storage full or blocked: leave as is */
    }
    return {
      status: 'invalid',
      message:
        'A previously saved session could not be read. It was set aside (not deleted) and a fresh session started.',
    };
  }
}

export function saveSession(session: SavedSession): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function parseImportedSession(text: string, expectedScenarioId: string): SavedSession {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  // Accepts a bare session or an export bundle, any supported version (migrated explicitly).
  const { session } = migrateSession(json);
  if (session.scenarioId !== expectedScenarioId)
    throw new Error('The session belongs to a different scenario.');
  return session;
}

export function clearLocalData(): void {
  const s = storage();
  if (!s) return;
  for (const k of [STORAGE_KEY, CORRUPT_KEY, ONBOARDING_KEY, PREFS_KEY, STUDY_KEY]) s.removeItem(k);
}

export function readJson<T>(key: string): T | null {
  const s = storage();
  if (!s) return null;
  try {
    const v = s.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, v: unknown): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}
