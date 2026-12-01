import { z } from 'zod';

export const EVENT_TYPES = [
  'session_start',
  'condition_assigned',
  'mode_change',
  'object_select',
  'object_add',
  'object_move',
  'object_resize',
  'object_delete',
  'material_change',
  'building_change',
  'simulation_run',
  'layer_view',
  'probe_read',
  'experience_enter',
  'experience_exit',
  'compare_open',
  'critic_request',
  'critic_question',
  'critic_answer',
  'suggestion_preview',
  'suggestion_accept',
  'suggestion_edit',
  'suggestion_reject',
  'undo',
  'redo',
  'reset',
  'task_start',
  'task_finish',
  'questionnaire_submit',
  'session_export',
  'session_end',
  'initiative_change',
  'protect_toggle',
  'brief_change',
  'stakeholder_change',
  'deliberation_add',
  'prediction',
  'timeslice_compare',
  'reference_import',
  'exchange_import',
  'exchange_export',
  'model_led_generate',
  'inspector_open',
  'counterfactual_preview',
  'language_change',
] as const;
export const EventTypeSchema = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventTypeSchema>;

const Primitive = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const InteractionEventSchema = z.object({
  seq: z.number().int().nonnegative(),
  /** Milliseconds since session start. No wall-clock timestamps are stored. */
  t: z.number().nonnegative(),
  sessionId: z.string(),
  type: EventTypeSchema,
  /** Flat key/value payload, no free text from participants beyond questionnaire answers. */
  data: z.record(z.string(), Primitive).default({}),
});
export type InteractionEvent = z.infer<typeof InteractionEventSchema>;
