import { z } from 'zod';
import { DesignActionSchema } from './design';
import { ConfidenceSchema } from './simulation';

export const CRITIC_MODES = ['question', 'compare', 'explain', 'suggest'] as const;
export const CriticModeSchema = z.enum(CRITIC_MODES);
export type CriticMode = z.infer<typeof CriticModeSchema>;

export const EvidenceItemSchema = z
  .object({
    metricId: z.string().max(80),
    label: z.string().max(120),
    before: z.union([z.number(), z.string().max(40)]),
    after: z.union([z.number(), z.string().max(40)]),
    delta: z.number().optional(),
    unit: z.string().max(40),
    confidence: ConfidenceSchema,
    /** EvidenceRecord ids this statement rests on. Missing or unknown ids reject the response. */
    evidenceIds: z.array(z.string().max(120)).min(1).max(6),
  })
  .strict();
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const SuggestionSchema = z
  .object({
    id: z.string().max(64),
    label: z.string().max(140),
    rationale: z.string().max(600),
    action: DesignActionSchema,
    expectedDirection: z
      .array(
        z
          .object({ metricId: z.string().max(80), direction: z.enum(['increase', 'decrease', 'uncertain']) })
          .strict(),
      )
      .max(6),
    requiresSimulation: z.literal(true),
  })
  .strict();
export type Suggestion = z.infer<typeof SuggestionSchema>;

/** The contract every critic provider must satisfy before anything reaches the UI. */
export const CriticResponseSchema = z
  .object({
    observedEvidence: z.array(EvidenceItemSchema).max(6),
    interpretation: z.string().max(800).optional(),
    question: z.string().min(1).max(300),
    suggestions: z.array(SuggestionSchema).max(3),
    uncertainty: z.string().min(1).max(600),
    unsupportedClaims: z.array(z.string().max(300)).max(6).optional(),
  })
  .strict();
export type CriticResponse = z.infer<typeof CriticResponseSchema>;

export type CriticActor = 'Local Critic' | 'External AI';
export type AiActor = CriticActor | 'Model-led Baseline';
