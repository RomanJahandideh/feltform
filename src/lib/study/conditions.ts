/**
 * Four study conditions. The independent variable is the INTERACTION STRATEGY: every condition
 * uses the same scenario, metrics, proxy engine, visual design and human editing actions.
 */
import type { InitiativeLevel } from '../schemas';
import { ALL_ACTION_TYPES } from '../critic/initiative';

export type ConditionId = 'A' | 'B' | 'C' | 'D';

export interface ConditionConfig {
  id: ConditionId;
  label: string;
  summary: string;
  experience: boolean;
  /** Initiative levels the participant can see in this condition (first = default). */
  initiativeLevels: InitiativeLevel[];
  modelLed: boolean;
  /** Same for every condition: the engine and the human action vocabulary. */
  engineId: 'fast-proxy';
  humanActions: readonly string[];
  experimentalNote?: string;
}

export const CONDITIONS: Record<ConditionId, ConditionConfig> = {
  A: {
    id: 'A',
    label: 'A: Conventional visual analysis',
    summary:
      'Editable design, metric cards and environmental heatmaps. No first-person experience. No AI assistance.',
    experience: false,
    initiativeLevels: ['off'],
    modelLed: false,
    engineId: 'fast-proxy',
    humanActions: ALL_ACTION_TYPES,
  },
  B: {
    id: 'B',
    label: 'B: Embodied feedback',
    summary:
      'Everything in A plus first-person spatial inspection and representational cues. No AI assistance.',
    experience: true,
    initiativeLevels: ['off'],
    modelLed: false,
    engineId: 'fast-proxy',
    humanActions: ALL_ACTION_TYPES,
  },
  C: {
    id: 'C',
    label: 'C: Model-led assistance baseline',
    summary:
      'Everything in B plus up to three alternatives scored by an explicit weighted objective, with the highest-scoring one recommended. The participant accepts or rejects.',
    experience: true,
    initiativeLevels: ['model-led-study'],
    modelLed: true,
    engineId: 'fast-proxy',
    humanActions: ALL_ACTION_TYPES,
    experimentalNote: 'Experimental comparison condition, not the preferred interface.',
  },
  D: {
    id: 'D',
    label: 'D: Question-first reflective AI',
    summary:
      'Everything in B plus an AI that begins with evidence-grounded questions. Suggestions appear only after the participant explicitly switches to "Suggest on request".',
    experience: true,
    initiativeLevels: ['question-first', 'suggest-on-request'],
    modelLed: false,
    engineId: 'fast-proxy',
    humanActions: ALL_ACTION_TYPES,
  },
};

/** Balanced Latin square for four conditions (each condition once per position, first-order carry-over balanced). */
const LATIN: ConditionId[][] = [
  ['A', 'B', 'D', 'C'],
  ['B', 'C', 'A', 'D'],
  ['C', 'D', 'B', 'A'],
  ['D', 'A', 'C', 'B'],
];

export interface Assignment {
  participantIndex: number;
  condition: ConditionId;
  taskOrder: ['T1', 'T2'] | ['T2', 'T1'];
}

/**
 * Between-subjects assignment from a researcher-entered participant index (1-based). Condition
 * cycles through a Latin-square column; task order alternates every four participants so each
 * condition sees both orders.
 */
export function assign(participantIndex: number): Assignment {
  const i = Math.max(1, Math.floor(participantIndex)) - 1;
  const condition = LATIN[Math.floor(i / 4) % 4]![i % 4]!;
  const taskOrder: Assignment['taskOrder'] = Math.floor(i / 4) % 2 === 0 ? ['T1', 'T2'] : ['T2', 'T1'];
  return { participantIndex: i + 1, condition, taskOrder };
}

export interface StudyTask {
  id: 'T1' | 'T2';
  title: string;
  scenario: 'north-campus-commons' | 'north-campus-commons-mirrored';
  presetId: string;
  instructions: string;
}

export const TASKS: Record<'T1' | 'T2', StudyTask> = {
  T1: {
    id: 'T1',
    title: 'Afternoon seating',
    scenario: 'north-campus-commons',
    presetId: 'summer-afternoon',
    instructions:
      'Improve conditions in the seating zone on a summer afternoon while avoiding a worse outcome for the existing trees. Before each recalculation, record a prediction. When finished, write a short rationale citing the evidence you used.',
  },
  T2: {
    id: 'T2',
    title: 'Transfer: mirrored commons, evening event',
    scenario: 'north-campus-commons-mirrored',
    presetId: 'warm-evening',
    instructions:
      'A different layout (mirrored geometry, same model). Prepare the seating zone for a warm evening event. Predict before recalculating, then write a short rationale citing evidence.',
  },
};
