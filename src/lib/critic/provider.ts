import type { CriticActor, CriticResponse, Design, Scenario } from '../schemas';
import type { CriticContext } from './context';
import { localCritic } from './local';
import { isRejected, sanitizeCriticResponse } from './sanitize';

export type ProviderId = 'local' | 'external';

export interface CriticOutcome {
  response: CriticResponse;
  actor: CriticActor;
  /** Shown to the user when something was removed or a fallback happened. */
  notes: string[];
}

const endpoint = () => `${import.meta.env?.BASE_URL ?? '/'}api/critic`;

/** True only when a server route with a configured key answers. False on GitHub Pages. */
export async function externalCriticAvailable(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(`${endpoint()}/health`, { method: 'GET' });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return false;
    const body = (await res.json()) as { available?: unknown };
    return body.available === true;
  } catch {
    return false;
  }
}

async function callExternal(ctx: CriticContext, fetchImpl: typeof fetch): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45_000);
  try {
    const res = await fetchImpl(endpoint(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ctx),
      signal: ctrl.signal,
    });
    const body = (await res.json()) as { ok?: boolean; response?: unknown; error?: string };
    if (!res.ok || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
    return body.response;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run the selected provider. The external provider is optional; on ANY failure (network, schema,
 * missing or invalid evidence IDs, unsafe text) the deterministic local critic answers instead and
 * the reason is shown.
 */
export async function runCritic(
  provider: ProviderId,
  ctx: CriticContext,
  scenario: Scenario,
  design: Design,
  knownEvidenceIds: Set<string>,
  fetchImpl: typeof fetch = fetch,
): Promise<CriticOutcome> {
  const local = (): CriticOutcome => {
    const clean = sanitizeCriticResponse(localCritic(ctx), ctx, scenario, design, knownEvidenceIds);
    if (isRejected(clean)) throw new Error(`Local critic produced an invalid response: ${clean.reason}`);
    return { response: clean.response, actor: 'Local Critic', notes: clean.dropped };
  };
  if (provider === 'external') {
    try {
      const raw = await callExternal(ctx, fetchImpl);
      const clean = sanitizeCriticResponse(raw, ctx, scenario, design, knownEvidenceIds);
      if (!isRejected(clean)) return { response: clean.response, actor: 'External AI', notes: clean.dropped };
      const fb = local();
      return {
        ...fb,
        notes: [
          `External AI response rejected: ${clean.reason} The local critic answered instead.`,
          ...fb.notes,
        ],
      };
    } catch (e) {
      const fb = local();
      return {
        ...fb,
        notes: [
          `External AI unavailable (${e instanceof Error ? e.message : 'error'}); the local critic answered instead.`,
          ...fb.notes,
        ],
      };
    }
  }
  return local();
}
