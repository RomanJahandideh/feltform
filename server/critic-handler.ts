/**
 * OPTIONAL external critic provider. Server-side only.
 *
 * - Reads ANTHROPIC_API_KEY from the server environment; the key never reaches the browser.
 * - Accepts only a validated CriticContext (minimum structured state, no identifiers).
 * - Per-client rate limit and body-size cap.
 * - The model's JSON is validated against CriticResponseSchema here AND re-validated, grounded and
 *   action-checked in the browser before display. Any failure -> the client uses the local critic.
 *
 * Framework-agnostic: `handleCriticRequest` takes plain values, so it can move into a serverless
 * function later. Vite dev/preview mounts it through server/critic-middleware.ts.
 */
import Anthropic from '@anthropic-ai/sdk';
import { CriticContextSchema, type CriticContext } from '../src/lib/critic/context';
import { CriticResponseSchema } from '../src/lib/schemas';

export interface CriticEnv {
  ANTHROPIC_API_KEY?: string;
  FELTFORM_CRITIC_MODEL?: string;
}

export interface HandlerRequest {
  method: string;
  path: string;
  body: string;
  clientKey: string;
}
export interface HandlerResponse {
  status: number;
  json: unknown;
}

const DEFAULT_MODEL = 'claude-opus-5-5';
export const MAX_BODY_BYTES = 64 * 1024;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 12;
const hits = new Map<string, number[]>();

export function rateLimited(key: string, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

export const SYSTEM_PROMPT = `You are the reflective critic inside FeltForm, an HCI research prototype for early-stage landscape and massing design.
You are NOT the designer, NOT an optimizer, and you never decide. The human designer decides.

You receive a JSON object describing a fictional site, comparative environmental PROXY metrics for a comparison point ("baseline") and the current design, tree risk levels, and optionally a probed point.
All values are normalized proxies (0-1), grid percentages, comparative indices or low/medium/high illustrative risk. They are not temperatures, wind speeds, UTCI, PET or CFD results.

Rules:
- Ground every factual statement in the supplied numbers or the recorded action. Copy numbers exactly (rounded to 3 decimals for proxies, 1 decimal for %).
- observedEvidence items must use metricId values that exist in the input "metrics" (or "tree_risk.<treeId>" for tree risk levels, or "point.heatStress" for the probed point), with before = baseline, after = current, and the same unit string. Each item MUST include "evidenceIds": copy the baselineEvidenceId and currentEvidenceId of that metric (or the tree risk ids, or point.evidenceId) exactly. Items without valid evidenceIds cause the whole reply to be rejected.
- Ask exactly ONE short reflective question.
- Mention trade-offs; never call any design best, optimal, safe, fair, comfortable, healthy or sustainable.
- If the user's question needs something the proxy model does not compute, say so in interpretation and list it in unsupportedClaims.
- Never mention degrees, Celsius, UTCI, PET, m/s, or validation.
- Respect "initiative": never suggest changes to ids in "protectedObjectIds"; never contradict protected "briefIntentions".
- Only in mode "suggest", offer up to three minimal, reversible suggestions; otherwise suggestions must be []. Each suggestion's action must be one of:
  {"type":"add_tree","tree":{"id":<nextIds.tree>,"label":string,"x":number,"z":number,"canopyDiameter":2-12,"density":0.2-0.95,"existing":false}}
  {"type":"update_tree","id":string,"patch":{"x"?,"z"?,"canopyDiameter"?,"density"?}}
  {"type":"add_canopy","canopy":{"id":<nextIds.canopy>,"label":string,"x":number,"z":number,"width":2-14,"depth":2-14,"rotationDeg":number,"height":2.5-6,"transmittance":0.05-0.6}}
  {"type":"update_canopy","id":string,"patch":{...}}
  {"type":"set_material","surfaceId":string,"material":"dark_paving"|"standard_concrete"|"light_permeable"|"planted_ground"}
  {"type":"update_building","id":string,"patch":{"height"?:9-30,"setback"?:0-8}}  (only editable buildings)
  Coordinates are metres, x east, z south, inside the site and outside building footprints.
- Every suggestion: {"id":string,"label":string,"rationale":string,"action":<action>,"expectedDirection":[{"metricId":string,"direction":"increase"|"decrease"|"uncertain"}],"requiresSimulation":true}
- Always state uncertainty and model limits in "uncertainty". The wind layer is a heuristic.

Reply with ONLY one JSON object, no prose before or after:
{"observedEvidence":[{"metricId":string,"label":string,"before":number|string,"after":number|string,"delta":number,"unit":string,"confidence":"low"|"medium"|"high","evidenceIds":[string]}],"interpretation":string,"question":string,"suggestions":[...],"uncertainty":string,"unsupportedClaims":[string]}`;

/** Extract the first top-level JSON object from model text. */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object in model output');
  return JSON.parse(text.slice(start, end + 1));
}

async function callModel(ctx: CriticContext, env: CriticEnv): Promise<unknown> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const message = await client.beta.messages.create({
    model: env.FELTFORM_CRITIC_MODEL || DEFAULT_MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: JSON.stringify(ctx) }],
  });
  if (message.stop_reason === 'refusal') throw new Error('Model declined the request');
  if (message.stop_reason === 'max_tokens') throw new Error('Model output was truncated');
  const text = message.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  return extractJson(text);
}

export async function handleCriticRequest(
  req: HandlerRequest,
  env: CriticEnv,
  model: (ctx: CriticContext, env: CriticEnv) => Promise<unknown> = callModel,
): Promise<HandlerResponse> {
  const available = !!env.ANTHROPIC_API_KEY;
  if (req.method === 'GET' && req.path.endsWith('/health')) {
    return { status: 200, json: { available } };
  }
  if (req.method !== 'POST') return { status: 405, json: { ok: false, error: 'Method not allowed' } };
  if (!available) return { status: 503, json: { ok: false, error: 'External critic is not configured' } };
  if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES)
    return { status: 413, json: { ok: false, error: 'Request too large' } };
  if (rateLimited(req.clientKey))
    return { status: 429, json: { ok: false, error: 'Rate limit reached, try again shortly' } };

  let ctx: CriticContext;
  try {
    const parsed = CriticContextSchema.safeParse(JSON.parse(req.body));
    if (!parsed.success) return { status: 400, json: { ok: false, error: 'Invalid critic context' } };
    ctx = parsed.data;
  } catch {
    return { status: 400, json: { ok: false, error: 'Body is not JSON' } };
  }

  try {
    const raw = await model(ctx, env);
    const checked = CriticResponseSchema.safeParse(raw);
    if (!checked.success)
      return { status: 502, json: { ok: false, error: 'Model output failed schema validation' } };
    return { status: 200, json: { ok: true, response: checked.data } };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError)
      return { status: 429, json: { ok: false, error: 'Upstream rate limit' } };
    if (e instanceof Anthropic.AuthenticationError)
      return { status: 502, json: { ok: false, error: 'Upstream authentication failed' } };
    if (e instanceof Anthropic.APIError)
      return { status: 502, json: { ok: false, error: `Upstream error ${e.status ?? ''}`.trim() } };
    return { status: 502, json: { ok: false, error: e instanceof Error ? e.message : 'Unknown error' } };
  }
}
