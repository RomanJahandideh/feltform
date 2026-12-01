import { z } from 'zod';
import { DesignActionSchema, DesignSchema } from './design';
import { InteractionEventSchema } from './events';
import {
  BriefItemSchema,
  DeliberationRecordSchema,
  InitiativeLevelSchema,
  PredictionSchema,
  StakeholderPrioritySchema,
} from './research';

export const ActorSchema = z.enum(['Human', 'Local Critic', 'External AI', 'Model-led Baseline']);
export type Actor = z.infer<typeof ActorSchema>;

export const DecisionSchema = z.enum([
  'applied',
  'previewed',
  'accepted',
  'revised',
  'rejected',
  'undone',
  'redone',
  'asked',
  'answered',
  'reset',
  'promoted',
]);
export type Decision = z.infer<typeof DecisionSchema>;

export const TrailDeltaSchema = z.object({
  metricId: z.string(),
  label: z.string(),
  before: z.number(),
  after: z.number(),
  delta: z.number(),
  unit: z.string(),
});
export type TrailDelta = z.infer<typeof TrailDeltaSchema>;

export const TrailEntrySchema = z.object({
  id: z.string(),
  /** ms since session start */
  t: z.number(),
  actor: ActorSchema,
  summary: z.string(),
  evidence: z.array(z.string()),
  decision: DecisionSchema,
  /** Consequence after recalculation. null until the simulation for the resulting design completes. */
  deltas: z.array(TrailDeltaSchema).nullable(),
  uncertainty: z.string(),
  objectIds: z.array(z.string()),
  action: DesignActionSchema.optional(),
  /** Design id produced by this entry (edits only). Used to attach consequences. */
  resultDesignId: z.string().optional(),
  /** Metrics visible just before the entry, used to compute deltas. */
  beforeMetrics: z.record(z.string(), z.number()).optional(),
});
export type TrailEntry = z.infer<typeof TrailEntrySchema>;

export const HistoryStepSchema = z.object({ design: DesignSchema, label: z.string() });
export type HistoryStep = z.infer<typeof HistoryStepSchema>;

/** Version 1: original MVP sessions (no initiative, ledger, stakeholders, brief). Kept for migration. */
export const SavedSessionV1Schema = z.object({
  version: z.literal(1),
  scenarioId: z.string(),
  sessionId: z.string(),
  design: DesignSchema,
  comparison: DesignSchema,
  undo: z.array(HistoryStepSchema).max(200),
  redo: z.array(HistoryStepSchema).max(200),
  trail: z.array(TrailEntrySchema).max(1000),
  events: z.array(InteractionEventSchema).max(20000),
  presetId: z.string(),
  hour: z.number(),
  priority: z.string().max(200),
  designCounter: z.number().int().nonnegative(),
});
export type SavedSessionV1 = z.infer<typeof SavedSessionV1Schema>;

export const SAVED_SESSION_VERSION = 2 as const;
export const SavedSessionSchema = SavedSessionV1Schema.extend({
  version: z.literal(SAVED_SESSION_VERSION),
  initiative: InitiativeLevelSchema,
  stakeholders: z.array(StakeholderPrioritySchema).max(30),
  deliberations: z.array(DeliberationRecordSchema).max(500),
  brief: z.array(BriefItemSchema).max(100),
  predictions: z.array(PredictionSchema).max(500),
  studyCondition: z.enum(['A', 'B', 'C', 'D']).nullable(),
});
export type SavedSession = z.infer<typeof SavedSessionSchema>;
