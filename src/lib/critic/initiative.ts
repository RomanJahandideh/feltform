/**
 * AI Initiative ("Agency Dial"). The level is chosen by the human, is never changed automatically,
 * and gates which critic modes run, whether the AI may speak unprompted, and which DesignAction
 * types it may propose. Protected (human-only) objects can never be targeted by AI suggestions.
 */
import type { CriticMode, DesignAction, DesignActionType, InitiativeLevel } from '../schemas';
import { actionObjectId } from '../state/actions';

export interface InitiativePolicy {
  level: InitiativeLevel;
  allowedActions: DesignActionType[];
  protectedObjectIds: string[];
  reasonForInvocation?: string;
}

export const ALL_ACTION_TYPES: DesignActionType[] = [
  'add_tree',
  'update_tree',
  'remove_tree',
  'add_canopy',
  'update_canopy',
  'remove_canopy',
  'set_material',
  'update_building',
];

export interface LevelInfo {
  label: string;
  plain: string;
  researchPurpose: string;
  modes: CriticMode[];
  suggestions: boolean;
  proactiveQuestions: boolean;
  modelLed: boolean;
  studyOnly: boolean;
}

export const LEVEL_INFO: Record<InitiativeLevel, LevelInfo> = {
  off: {
    label: 'Off',
    plain: 'The AI shows nothing. You work with the analysis alone.',
    researchPurpose: 'Control: removes AI influence entirely.',
    modes: [],
    suggestions: false,
    proactiveQuestions: false,
    modelLed: false,
    studyOnly: false,
  },
  explain: {
    label: 'Explain only',
    plain:
      'The AI answers when you ask about existing evidence. It never asks you questions and never proposes changes.',
    researchPurpose: 'Tests explanation without reflective prompting or proposals.',
    modes: ['explain', 'compare'],
    suggestions: false,
    proactiveQuestions: false,
    modelLed: false,
    studyOnly: false,
  },
  'question-first': {
    label: 'Question first',
    plain:
      'After each recalculated edit the AI asks one short question about the evidence. It does not propose geometry. To get suggestions you switch to "Suggest on request".',
    researchPurpose: 'The reflective condition: prompts reasoning before any proposal.',
    modes: ['question', 'compare', 'explain'],
    suggestions: false,
    proactiveQuestions: true,
    modelLed: false,
    studyOnly: false,
  },
  'suggest-on-request': {
    label: 'Suggest on request',
    plain:
      'The AI stays quiet until you ask. When you press Suggest it offers up to three reversible changes, each previewed before anything changes.',
    researchPurpose: 'Human-invoked assistance with reversible proposals.',
    modes: ['question', 'compare', 'explain', 'suggest'],
    suggestions: true,
    proactiveQuestions: false,
    modelLed: false,
    studyOnly: false,
  },
  'model-led-study': {
    label: 'Model led (study only)',
    plain:
      'Study baseline only. The system generates up to three alternatives scored by a visible weighted objective and recommends the highest-scoring one. You still accept or reject it.',
    researchPurpose: 'Experimental comparison condition C. Not the preferred interface.',
    modes: ['compare', 'explain'],
    suggestions: false,
    proactiveQuestions: false,
    modelLed: true,
    studyOnly: true,
  },
};

export function policyFor(
  level: InitiativeLevel,
  protectedObjectIds: string[],
  reason?: string,
): InitiativePolicy {
  const info = LEVEL_INFO[level];
  return {
    level,
    allowedActions: info.suggestions || info.modelLed ? [...ALL_ACTION_TYPES] : [],
    protectedObjectIds: [...protectedObjectIds],
    reasonForInvocation: reason,
  };
}

export function modeAllowed(level: InitiativeLevel, mode: CriticMode): boolean {
  return LEVEL_INFO[level].modes.includes(mode);
}

/** Can the AI propose this action under this policy? Human edits do not go through here. */
export function checkAiAction(
  policy: InitiativePolicy,
  action: DesignAction,
): { ok: true } | { ok: false; reason: string } {
  if (!policy.allowedActions.includes(action.type))
    return {
      ok: false,
      reason: `"${LEVEL_INFO[policy.level].label}" does not permit the AI to propose ${action.type} changes.`,
    };
  const target = actionObjectId(action);
  if (policy.protectedObjectIds.includes(target))
    return { ok: false, reason: `${target} is protected (human-only); the AI may not change it.` };
  return { ok: true };
}

export type InvocationTrigger =
  | { kind: 'button'; mode: CriticMode }
  | { kind: 'typed-question' }
  | { kind: 'after-edit'; editSummary: string }
  | { kind: 'model-led-request' };

/** Plain-language answer to "Why did the AI speak now?". */
export function whyNow(level: InitiativeLevel, trigger: InvocationTrigger): string {
  const lvl = LEVEL_INFO[level].label;
  switch (trigger.kind) {
    case 'button':
      return `You pressed "${trigger.mode}" while AI initiative was "${lvl}". The AI only answered that request.`;
    case 'typed-question':
      return `You typed a question while AI initiative was "${lvl}".`;
    case 'after-edit':
      return `AI initiative is "${lvl}", which asks one question after each recalculated edit. Your edit: ${trigger.editSummary}.`;
    case 'model-led-request':
      return `You requested model-led alternatives in the model-led study condition.`;
  }
}
