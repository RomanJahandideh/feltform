import { CriticResponseSchema, type CriticResponse, type Design, type Scenario } from '../schemas';
import { validateAction } from '../state/actions';
import type { CriticContext } from './context';
import { checkAiAction, LEVEL_INFO, policyFor } from './initiative';

/** Claims the interface must never display, whoever produced them. */
const FORBIDDEN =
  /(°\s*[CF]\b|celsius|fahrenheit|\butci\b|\bpet\b|\bm\/s\b|km\/h|validated (comfort|simulation)|engineering[- ]grade|fairness score)/i;

export interface SanitizeResult {
  response: CriticResponse;
  /** Visible notes about removed content; nothing is dropped silently. */
  dropped: string[];
}

export type SanitizeFailure = { rejected: true; reason: string };

const close = (a: number, b: number, unit: string) => Math.abs(a - b) <= (unit === '%' ? 0.6 : 0.006);

/**
 * Treat any critic output as untrusted.
 * Rejects the WHOLE response when: schema fails; forbidden units/claims appear; any evidence
 * statement cites no ID, an unknown ID, or an ID unrelated to its metric; or numbers disagree with
 * the cited records. Removes (with a visible note) suggestions the initiative level does not
 * permit, that target protected objects, or that fail scenario validation.
 */
export function sanitizeCriticResponse(
  raw: unknown,
  ctx: CriticContext,
  scenario: Scenario,
  design: Design,
  knownEvidenceIds: Set<string>,
): SanitizeResult | SanitizeFailure {
  const parsed = CriticResponseSchema.safeParse(raw);
  if (!parsed.success)
    return { rejected: true, reason: 'Response failed schema validation (including required evidence IDs).' };
  const r = parsed.data;

  const texts = [
    r.interpretation ?? '',
    r.question,
    r.uncertainty,
    ...r.suggestions.flatMap((s) => [s.label, s.rationale]),
  ];
  if (texts.some((t) => FORBIDDEN.test(t)))
    return { rejected: true, reason: 'Response attached physical units or validation claims.' };

  for (const e of r.observedEvidence) {
    const unknown = e.evidenceIds.filter((id) => !knownEvidenceIds.has(id));
    if (unknown.length)
      return { rejected: true, reason: `Evidence cites unknown ID(s): ${unknown.join(', ')}.` };
    if (
      !e.evidenceIds.some(
        (id) => id.endsWith(`:${e.metricId}`) || (e.metricId === 'point.heatStress' && id.includes(':pt(')),
      )
    ) {
      return { rejected: true, reason: `Evidence "${e.label}" does not cite a record for ${e.metricId}.` };
    }
    if (
      e.metricId.startsWith('tree_risk.') &&
      e.metricId !== 'tree_risk.mean' &&
      e.metricId !== 'tree_risk.high_count'
    ) {
      const t = ctx.treeRisks.find((x) => `tree_risk.${x.treeId}` === e.metricId);
      if (!t || e.after !== t.currentLevel || (t.baselineLevel !== null && e.before !== t.baselineLevel))
        return { rejected: true, reason: `Tree-risk evidence for ${e.metricId} disagrees with the engine.` };
      continue;
    }
    if (e.metricId === 'point.heatStress') {
      if (!ctx.point || typeof e.after !== 'number' || !close(e.after, ctx.point.heatStress, e.unit))
        return { rejected: true, reason: 'Point evidence disagrees with the engine.' };
      continue;
    }
    const m = ctx.metrics.find((x) => x.id === e.metricId);
    const ok =
      !!m &&
      e.unit === m.unit &&
      typeof e.before === 'number' &&
      typeof e.after === 'number' &&
      close(e.before, m.baseline, m.unit) &&
      close(e.after, m.current, m.unit);
    if (!ok)
      return { rejected: true, reason: `Evidence "${e.label}" disagrees with the cited metric values.` };
  }

  const dropped: string[] = [];
  const policy = policyFor(ctx.initiative, ctx.protectedObjectIds);
  const suggestions = r.suggestions.filter((s) => {
    if (!LEVEL_INFO[ctx.initiative].suggestions) {
      dropped.push(
        `Suggestion removed (${s.label}): the current AI initiative level does not permit suggestions.`,
      );
      return false;
    }
    const p = checkAiAction(policy, s.action);
    if (!p.ok) {
      dropped.push(`Suggestion removed (${s.label}): ${p.reason}`);
      return false;
    }
    const v = validateAction(scenario, design, s.action);
    if (!v.ok) dropped.push(`Suggestion removed (${s.label}): ${v.reason}`);
    return v.ok;
  });

  return { response: { ...r, suggestions }, dropped };
}

export const isRejected = (x: SanitizeResult | SanitizeFailure): x is SanitizeFailure => 'rejected' in x;
