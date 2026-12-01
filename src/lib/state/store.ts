import { create } from 'zustand';
import type {
  Actor,
  AiActor,
  BriefItem,
  CriticActor,
  CriticMode,
  CriticResponse,
  Decision,
  DeliberationRecord,
  Design,
  DesignAction,
  EventType,
  EvidenceRecord,
  HistoryStep,
  InitiativeLevel,
  InteractionEvent,
  LayerId,
  Prediction,
  ReferenceDataset,
  SavedSession,
  Scenario,
  SimResult,
  StakeholderPriority,
  Suggestion,
  TrailDelta,
  TrailEntry,
} from '../schemas';
import { SAVED_SESSION_VERSION } from '../schemas';
import { designFromScenario, rectCenter } from '../scenarios';
import { hashInput, runSimulation, type SimInput } from '../simulation/engine';
import { SimulationCancelled } from '../simulation/client';
import { FastProxyAdapter, parseReferenceDataset } from '../simulation/adapters';
import { buildCriticContext } from '../critic/context';
import { runCritic, type ProviderId } from '../critic/provider';
import { LEVEL_INFO, modeAllowed, whyNow, type InvocationTrigger } from '../critic/initiative';
import {
  generateAlternatives,
  DEFAULT_WEIGHTS,
  type Alternative,
  type ModelLedOutput,
} from '../critic/modelLed';
import { appendEvent, makeEvent, newSessionId } from '../logging/eventLog';
import {
  aiInterpretationRecord,
  briefRecord,
  hashText,
  mergeLedger,
  pointRecord,
  priorityRecord,
  recordsForResult,
  stakeholderRecord,
} from '../evidence/ledger';
import { designStateHash } from '../replay';
import { exampleStakeholders } from '../stakeholders';
import type { ConditionId } from '../study/conditions';
import type { Lang } from '../terms';
import { buildContext, computeCell } from '../simulation/engine';
import { confidenceFromUncertainty } from '../simulation/config';
import { actionObjectId, applyAction, describeAction, validateAction } from './actions';
import { PREFS_KEY, readJson, saveSession, writeJson } from './persistence';

export type Mode = 'explore' | 'experience' | 'compare';
export type SimStatus = 'idle' | 'stale' | 'running' | 'ready' | 'error' | 'cancelled';
export type DiffView = 'gain' | 'burden' | 'uncertainty';
export type RightTab = 'evidence' | 'ai' | 'people' | 'history' | 'system';

export interface Prefs {
  reducedMotion: boolean;
  patternOverlay: boolean;
  lowQuality: boolean;
  particles: boolean;
  audio: boolean;
  motionSensitive: boolean;
}

export interface Features {
  experience: boolean;
  allowedLevels: InitiativeLevel[];
  modelLed: boolean;
  conditionId: ConditionId | null;
  /** Persist to localStorage (off in exhibit and study sub-sessions). */
  persist: boolean;
}

export const DEFAULT_FEATURES: Features = {
  experience: true,
  allowedLevels: ['off', 'explain', 'question-first', 'suggest-on-request'],
  modelLed: false,
  conditionId: null,
  persist: true,
};

export interface CriticState {
  status: 'idle' | 'loading';
  last: null | {
    response: CriticResponse;
    actor: CriticActor;
    notes: string[];
    mode: CriticMode;
    entryId: string;
    reason: string;
    answered: boolean;
  };
}

export interface PreviewState {
  suggestion: Suggestion;
  actor: AiActor | 'Human';
  design: Design;
  result: SimResult | null;
  status: 'running' | 'ready' | 'error';
  /** Counterfactual "What if?" previews are initiated by the human from the inspector. */
  origin: 'critic' | 'model-led' | 'what-if';
}

export interface TimeSliceRow {
  presetId: string;
  label: string;
  current: SimResult;
  comparison: SimResult;
}

interface DispatchOpts {
  actor?: Actor;
  decision?: Decision;
  evidence?: string[];
  silentTrail?: boolean;
}

type Prim = string | number | boolean | null | undefined;

export interface AppState {
  scenario: Scenario | null;
  sessionId: string;
  sessionStart: number;
  timeOffset: number;
  baseline: Design | null;
  design: Design | null;
  comparison: Design | null;
  undo: HistoryStep[];
  redo: HistoryStep[];
  designCounter: number;
  selectedId: string | null;
  mode: Mode;
  rightTab: RightTab;
  layer: LayerId | 'none';
  cameraNonce: number;
  diffView: DiffView;
  presetId: string;
  hour: number;
  priority: string;
  current: SimResult | null;
  comparisonResult: SimResult | null;
  simStatus: SimStatus;
  simError: string | null;
  autoRun: boolean;
  predictMode: boolean;
  preview: PreviewState | null;
  critic: CriticState;
  providerId: ProviderId;
  externalAvailable: boolean;
  initiative: InitiativeLevel;
  trail: TrailEntry[];
  events: InteractionEvent[];
  eventSeq: number;
  ledger: Record<string, EvidenceRecord>;
  focusedEvidenceId: string | null;
  brief: BriefItem[];
  stakeholders: StakeholderPriority[];
  deliberations: DeliberationRecord[];
  predictions: Prediction[];
  timeSlices: { status: 'idle' | 'running' | 'ready' | 'error'; rows: TimeSliceRow[] };
  reference: { dataset: ReferenceDataset; warnings: string[] } | null;
  viewSource: 'proxy' | 'reference';
  referenceLayerId: string | null;
  modelLed: {
    status: 'idle' | 'running' | 'ready';
    output: ModelLedOutput | null;
    weights: Record<string, number>;
  };
  lang: Lang;
  probe: { x: number; z: number };
  inspectedCell: { x: number; z: number } | null;
  prefs: Prefs;
  features: Features;
  notice: string | null;

  init: (
    scenario: Scenario,
    opts?: {
      restore?: SavedSession | null;
      features?: Features;
      presetId?: string;
      initiative?: InitiativeLevel;
    },
  ) => void;
  now: () => number;
  log: (type: EventType, data?: Record<string, Prim>) => void;
  dispatch: (action: DesignAction, opts?: DispatchOpts) => { ok: true } | { ok: false; reason: string };
  undoStep: () => void;
  redoStep: () => void;
  resetToBaseline: () => void;
  promoteComparison: () => void;
  compareAgainstBaseline: () => void;
  select: (id: string | null) => void;
  setMode: (m: Mode) => void;
  setRightTab: (t: RightTab) => void;
  setLayer: (l: LayerId | 'none') => void;
  resetCamera: () => void;
  setDiffView: (v: DiffView) => void;
  setPreset: (id: string) => void;
  setHour: (h: number) => void;
  setPriority: (p: string) => void;
  setAutoRun: (v: boolean) => void;
  setPredictMode: (v: boolean) => void;
  addPrediction: (metricId: string, expected: Prediction['expected'], confidence: number) => void;
  setProbe: (x: number, z: number) => void;
  setInspectedCell: (c: { x: number; z: number } | null) => void;
  setPrefs: (p: Partial<Prefs>) => void;
  setProvider: (p: ProviderId) => void;
  setExternalAvailable: (v: boolean) => void;
  setNotice: (n: string | null) => void;
  setInitiative: (l: InitiativeLevel) => void;
  toggleProtected: (id: string) => void;
  focusEvidence: (id: string | null) => void;
  upsertBrief: (b: BriefItem) => void;
  removeBrief: (id: string) => void;
  upsertStakeholder: (p: StakeholderPriority) => void;
  removeStakeholder: (id: string) => void;
  addDeliberation: (d: Omit<DeliberationRecord, 'id' | 'createdAtSessionMs'>) => void;
  updateDeliberation: (id: string, patch: Partial<Pick<DeliberationRecord, 'status' | 'note'>>) => void;
  runAnalysis: () => Promise<void>;
  cancelAnalysis: () => void;
  runTimeSlices: () => Promise<void>;
  requestCritic: (mode: CriticMode, userQuestion?: string, trigger?: InvocationTrigger) => Promise<void>;
  answerCritic: (text: string) => void;
  previewSuggestion: (s: Suggestion, origin?: PreviewState['origin'], actor?: PreviewState['actor']) => void;
  acceptPreview: () => void;
  editPreview: (action: DesignAction) => { ok: true } | { ok: false; reason: string };
  rejectPreview: () => void;
  setModelLedWeights: (w: Record<string, number>) => void;
  generateModelLed: () => Promise<void>;
  previewAlternative: (alt: Alternative) => void;
  importReference: (text: string) => { ok: boolean; issues: string[]; warnings: string[] };
  clearReference: () => void;
  setViewSource: (v: 'proxy' | 'reference', layerId?: string | null) => void;
  importDesign: (design: Design, source: string) => void;
  setLang: (l: Lang) => void;
  nextObjectId: (kind: 'tree' | 'canopy') => string;
  snapshot: () => SavedSession | null;
}

const DEFAULT_PREFS: Prefs = {
  reducedMotion:
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  patternOverlay: false,
  lowQuality: false,
  particles: true,
  audio: false,
  motionSensitive: false,
};

export const proxyAdapter = new FastProxyAdapter();
const previewAdapter = new FastProxyAdapter();
const sliceAdapter = new FastProxyAdapter();
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let runToken = 0;
let previewToken = 0;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

const runProxy = async (adapter: FastProxyAdapter, input: SimInput): Promise<SimResult> => {
  const out = await adapter.run(input);
  if (out.fidelity !== 'illustrative-proxy') throw new Error('Unexpected adapter result');
  return out.result;
};

const metricMap = (r: SimResult | null): Record<string, number> =>
  r ? Object.fromEntries(r.metrics.map((m) => [m.id, m.value])) : {};

/** The consequence of an entry: the largest meaningful metric changes after recalculation. */
export function consequenceDeltas(before: Record<string, number>, after: SimResult): TrailDelta[] {
  const out: TrailDelta[] = [];
  for (const m of after.metrics) {
    const b = before[m.id];
    if (b === undefined) continue;
    const delta = m.value - b;
    const meaningful = m.unit === '%' ? Math.abs(delta) >= 1 : Math.abs(delta) >= 0.01;
    if (meaningful)
      out.push({ metricId: m.id, label: m.label, before: b, after: m.value, delta, unit: m.unit });
  }
  const mag = (d: TrailDelta) => Math.abs(d.unit === '%' ? d.delta / 100 : d.delta);
  return out.sort((a, b) => mag(b) - mag(a)).slice(0, 5);
}

function summariseUncertainty(r: SimResult | null): string {
  if (!r) return 'Not yet calculated.';
  const low = r.metrics.filter((m) => m.confidence === 'low').length;
  const parts = [low ? `${low} metric(s) at low confidence.` : 'No metric at low confidence.'];
  if (r.warnings.length) parts.push(r.warnings[0]!);
  return parts.join(' ');
}

const EVENT_FOR_ACTION: Record<DesignAction['type'], EventType> = {
  add_tree: 'object_add',
  add_canopy: 'object_add',
  update_tree: 'object_move',
  update_canopy: 'object_move',
  remove_tree: 'object_delete',
  remove_canopy: 'object_delete',
  set_material: 'material_change',
  update_building: 'building_change',
};

function eventForAction(a: DesignAction): EventType {
  if ((a.type === 'update_tree' || a.type === 'update_canopy') && !('x' in a.patch) && !('z' in a.patch))
    return 'object_resize';
  return EVENT_FOR_ACTION[a.type];
}

export const useStore = create<AppState>((set, get) => {
  const pushTrail = (e: Omit<TrailEntry, 'id' | 't'>): string => {
    const id = `tr-${get().trail.length + 1}`;
    set((s) => ({ trail: [...s.trail, { ...e, id, t: get().now() }] }));
    return id;
  };

  const addRecords = (records: EvidenceRecord[]) => set((s) => ({ ledger: mergeLedger(s.ledger, records) }));

  const scheduleSave = () => {
    if (!get().features.persist) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const snap = get().snapshot();
      if (snap) saveSession(snap);
    }, 800);
  };

  const markChanged = () => {
    set({
      simStatus: 'stale',
      timeSlices: { status: 'idle', rows: [] },
      modelLed: { ...get().modelLed, output: null, status: 'idle' },
    });
    scheduleSave();
    if (get().autoRun && !get().predictMode) {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => void get().runAnalysis(), 350);
    }
  };

  const commitDesign = (next: Design, label: string) => {
    const s = get();
    if (!s.design) return;
    set({
      undo: [...s.undo, { design: s.design, label }].slice(-200),
      redo: [],
      design: next,
      designCounter: s.designCounter + 1,
      preview: null,
    });
  };

  const presetLabel = () =>
    get().scenario?.presets.find((p) => p.id === get().presetId)?.label ?? get().presetId;

  return {
    scenario: null,
    sessionId: newSessionId(),
    sessionStart: Date.now(),
    timeOffset: 0,
    baseline: null,
    design: null,
    comparison: null,
    undo: [],
    redo: [],
    designCounter: 0,
    selectedId: null,
    mode: 'explore',
    rightTab: 'evidence',
    layer: 'heatStress',
    cameraNonce: 0,
    diffView: 'gain',
    presetId: '',
    hour: 12,
    priority: '',
    current: null,
    comparisonResult: null,
    simStatus: 'idle',
    simError: null,
    autoRun: true,
    predictMode: false,
    preview: null,
    critic: { status: 'idle', last: null },
    providerId: 'local',
    externalAvailable: false,
    initiative: 'question-first',
    trail: [],
    events: [],
    eventSeq: 0,
    ledger: {},
    focusedEvidenceId: null,
    brief: [],
    stakeholders: exampleStakeholders(),
    deliberations: [],
    predictions: [],
    timeSlices: { status: 'idle', rows: [] },
    reference: null,
    viewSource: 'proxy',
    referenceLayerId: null,
    modelLed: { status: 'idle', output: null, weights: { ...DEFAULT_WEIGHTS } },
    lang: 'research',
    probe: { x: 0, z: 0 },
    inspectedCell: null,
    prefs: { ...DEFAULT_PREFS, ...(readJson<Partial<Prefs>>(PREFS_KEY) ?? {}) },
    features: DEFAULT_FEATURES,
    notice: null,

    init: (scenario, opts) => {
      const baseline = designFromScenario(scenario);
      const preset =
        scenario.presets.find((p) => p.id === (opts?.presetId ?? scenario.defaultPresetId)) ??
        scenario.presets[0]!;
      const seat = scenario.zones.find((z) => z.kind === 'seating') ?? scenario.zones[0]!;
      const r = opts?.restore;
      const features = opts?.features ?? DEFAULT_FEATURES;
      const wanted = r?.initiative ?? opts?.initiative ?? 'question-first';
      const initiative = features.allowedLevels.includes(wanted) ? wanted : features.allowedLevels[0]!;
      runToken++;
      previewToken++;
      set({
        scenario,
        baseline,
        design: r ? r.design : baseline,
        comparison: r ? r.comparison : baseline,
        undo: r ? r.undo : [],
        redo: r ? r.redo : [],
        designCounter: r ? r.designCounter : 0,
        trail: r ? r.trail : [],
        events: r ? r.events : [],
        eventSeq: r ? (r.events.at(-1)?.seq ?? -1) + 1 : 0,
        sessionId: r ? r.sessionId : newSessionId(),
        sessionStart: Date.now(),
        timeOffset: r ? (r.events.at(-1)?.t ?? 0) : 0,
        presetId: r ? r.presetId : preset.id,
        hour: r ? r.hour : preset.hour,
        priority: r ? r.priority : '',
        initiative,
        brief: r ? r.brief : [],
        stakeholders: r && r.stakeholders.length ? r.stakeholders : exampleStakeholders(),
        deliberations: r ? r.deliberations : [],
        predictions: r ? r.predictions : [],
        ledger: {},
        selectedId: null,
        mode: 'explore',
        rightTab: 'evidence',
        current: null,
        comparisonResult: null,
        simStatus: 'stale',
        preview: null,
        critic: { status: 'idle', last: null },
        timeSlices: { status: 'idle', rows: [] },
        modelLed: { status: 'idle', output: null, weights: { ...DEFAULT_WEIGHTS } },
        reference: null,
        viewSource: 'proxy',
        probe: rectCenter(seat.rect),
        inspectedCell: null,
        features,
      });
      get().log('session_start', {
        scenario: scenario.id,
        scenarioVersion: scenario.version,
        restored: !!r,
        designHash: designStateHash(get().design!),
      });
      if (features.conditionId) get().log('condition_assigned', { condition: features.conditionId });
      get().log('initiative_change', { level: initiative, from: null, by: 'system-default' });
      addRecords(get().brief.map((b) => briefRecord(b, scenario, 0)));
      void get().runAnalysis();
    },

    now: () => get().timeOffset + (Date.now() - get().sessionStart),

    log: (type, data = {}) => {
      const s = get();
      const e = makeEvent(s.eventSeq, s.now(), s.sessionId, type, data);
      set({ events: appendEvent(s.events, e), eventSeq: s.eventSeq + 1 });
      scheduleSave();
    },

    dispatch: (action, opts = {}) => {
      const s = get();
      if (!s.scenario || !s.design) return { ok: false, reason: 'No scenario loaded.' };
      const v = validateAction(s.scenario, s.design, action);
      if (!v.ok) return v;
      const label = describeAction(v.action, s.scenario, s.design);
      const next = applyAction(s.design, v.action, `d-${s.designCounter + 1}`);
      const before = metricMap(s.current);
      commitDesign(next, label);
      const objectId = actionObjectId(v.action);
      get().log(eventForAction(v.action), {
        action: v.action.type,
        object: objectId,
        actor: opts.actor ?? 'Human',
        decision: opts.decision ?? 'applied',
        actionJson: JSON.stringify(v.action),
        designHash: designStateHash(next),
      });
      if (!opts.silentTrail) {
        pushTrail({
          actor: opts.actor ?? 'Human',
          summary: label,
          evidence: opts.evidence ?? [],
          decision: opts.decision ?? 'applied',
          deltas: null,
          uncertainty: summariseUncertainty(s.current),
          objectIds: [objectId],
          action: v.action,
          resultDesignId: next.id,
          beforeMetrics: before,
        });
      }
      if (v.action.type.startsWith('add_')) set({ selectedId: objectId });
      if (v.action.type.startsWith('remove_') && s.selectedId === objectId) set({ selectedId: null });
      markChanged();
      return { ok: true };
    },

    undoStep: () => {
      const s = get();
      const step = s.undo.at(-1);
      if (!step || !s.design) return;
      const before = metricMap(s.current);
      // Protection is a human setting outside the edit history: undo never unlocks an object.
      const restored = { ...step.design, protectedIds: s.design.protectedIds };
      set({
        undo: s.undo.slice(0, -1),
        redo: [...s.redo, { design: s.design, label: step.label }],
        design: restored,
        preview: null,
      });
      get().log('undo', { label: step.label, designHash: designStateHash(restored) });
      pushTrail({
        actor: 'Human',
        summary: `Undo: ${step.label}`,
        evidence: [],
        decision: 'undone',
        deltas: null,
        uncertainty: summariseUncertainty(s.current),
        objectIds: [],
        resultDesignId: restored.id,
        beforeMetrics: before,
      });
      markChanged();
    },

    redoStep: () => {
      const s = get();
      const step = s.redo.at(-1);
      if (!step || !s.design) return;
      const before = metricMap(s.current);
      const restored = { ...step.design, protectedIds: s.design.protectedIds };
      set({
        redo: s.redo.slice(0, -1),
        undo: [...s.undo, { design: s.design, label: step.label }],
        design: restored,
        preview: null,
      });
      get().log('redo', { label: step.label, designHash: designStateHash(restored) });
      pushTrail({
        actor: 'Human',
        summary: `Redo: ${step.label}`,
        evidence: [],
        decision: 'redone',
        deltas: null,
        uncertainty: summariseUncertainty(s.current),
        objectIds: [],
        resultDesignId: restored.id,
        beforeMetrics: before,
      });
      markChanged();
    },

    resetToBaseline: () => {
      const s = get();
      if (!s.baseline || !s.design) return;
      const before = metricMap(s.current);
      const next = { ...s.baseline, id: `d-${s.designCounter + 1}`, protectedIds: s.design.protectedIds };
      commitDesign(next, 'Reset to baseline');
      set({ selectedId: null });
      get().log('reset', { designHash: designStateHash(next) });
      pushTrail({
        actor: 'Human',
        summary: 'Reset design to baseline (undoable)',
        evidence: [],
        decision: 'reset',
        deltas: null,
        uncertainty: summariseUncertainty(s.current),
        objectIds: [],
        resultDesignId: next.id,
        beforeMetrics: before,
      });
      markChanged();
    },

    promoteComparison: () => {
      const s = get();
      if (!s.design) return;
      set({ comparison: s.design, comparisonResult: s.current });
      pushTrail({
        actor: 'Human',
        summary: 'Promoted the current design as the new comparison point',
        evidence: [],
        decision: 'promoted',
        deltas: [],
        uncertainty: summariseUncertainty(s.current),
        objectIds: [],
      });
      scheduleSave();
    },

    compareAgainstBaseline: () => {
      const s = get();
      if (!s.baseline || !s.design) return;
      set({ comparison: { ...s.baseline, protectedIds: s.design.protectedIds }, comparisonResult: null });
      scheduleSave();
      void get().runAnalysis();
    },

    select: (id) => {
      set({ selectedId: id });
      if (id) get().log('object_select', { object: id });
    },
    setMode: (m) => {
      const s = get();
      if (m === 'experience' && !s.features.experience) return;
      if (s.mode === m) return;
      if (s.mode === 'experience') get().log('experience_exit', {});
      set({ mode: m });
      get().log('mode_change', { mode: m });
      if (m === 'experience') get().log('experience_enter', {});
      if (m === 'compare') get().log('compare_open', {});
    },
    setRightTab: (t) => set({ rightTab: t }),
    setLayer: (l) => {
      set({ layer: l, viewSource: 'proxy' });
      get().log('layer_view', { layer: l });
    },
    resetCamera: () => set((s) => ({ cameraNonce: s.cameraNonce + 1 })),
    setDiffView: (v) => set({ diffView: v }),
    setPreset: (id) => {
      const s = get();
      const p = s.scenario?.presets.find((x) => x.id === id);
      if (!p) return;
      set({ presetId: id, hour: p.hour, comparisonResult: null, preview: null });
      get().log('mode_change', { preset: id });
      markChanged();
    },
    setHour: (h) => {
      set({ hour: h, comparisonResult: null, preview: null });
      markChanged();
    },
    setPriority: (p) => {
      const text = p.slice(0, 200);
      set({ priority: text });
      const sc = get().scenario;
      if (sc && text.trim()) addRecords([priorityRecord(text.trim(), sc, get().now())]);
      scheduleSave();
    },
    setAutoRun: (v) => set({ autoRun: v }),
    setPredictMode: (v) => set({ predictMode: v }),
    addPrediction: (metricId, expected, confidence) => {
      const s = get();
      if (!s.design) return;
      const p: Prediction = {
        id: `pr-${s.predictions.length + 1}`,
        metricId,
        expected,
        confidence: Math.min(5, Math.max(1, Math.round(confidence))),
        createdAtSessionMs: s.now(),
        designId: s.design.id,
        outcome: null,
      };
      set({ predictions: [...s.predictions, p] });
      get().log('prediction', { metric: metricId, expected, confidence: p.confidence, designId: p.designId });
      scheduleSave();
    },
    setProbe: (x, z) => set({ probe: { x, z } }),
    setInspectedCell: (c) => {
      set({ inspectedCell: c });
      if (c) get().log('inspector_open', { x: Math.round(c.x * 10) / 10, z: Math.round(c.z * 10) / 10 });
    },
    setPrefs: (p) => {
      const prefs = { ...get().prefs, ...p };
      set({ prefs });
      writeJson(PREFS_KEY, prefs);
    },
    setProvider: (p) => set({ providerId: p }),
    setExternalAvailable: (v) => set({ externalAvailable: v }),
    setNotice: (n) => set({ notice: n }),

    setInitiative: (l) => {
      const s = get();
      if (!s.features.allowedLevels.includes(l) || s.initiative === l) return;
      set({ initiative: l, preview: s.preview && s.preview.origin !== 'what-if' ? null : s.preview });
      get().log('initiative_change', { level: l, from: s.initiative, by: 'Human' });
      pushTrail({
        actor: 'Human',
        summary: `AI initiative changed from "${LEVEL_INFO[s.initiative].label}" to "${LEVEL_INFO[l].label}"`,
        evidence: [],
        decision: 'applied',
        deltas: [],
        uncertainty: '',
        objectIds: [],
      });
      scheduleSave();
    },

    toggleProtected: (id) => {
      const s = get();
      if (!s.design) return;
      const set1 = new Set(s.design.protectedIds);
      const nowProtected = !set1.has(id);
      if (nowProtected) set1.add(id);
      else set1.delete(id);
      const design = { ...s.design, protectedIds: [...set1] };
      set({ design });
      get().log('protect_toggle', {
        object: id,
        protected: nowProtected,
        designHash: designStateHash(design),
      });
      pushTrail({
        actor: 'Human',
        summary: `${nowProtected ? 'Protected (human-only)' : 'Unprotected'}: ${id}`,
        evidence: [],
        decision: 'applied',
        deltas: [],
        uncertainty: '',
        objectIds: [id],
      });
      scheduleSave();
    },

    focusEvidence: (id) => set({ focusedEvidenceId: id, rightTab: id ? 'evidence' : get().rightTab }),

    upsertBrief: (b) => {
      const s = get();
      const exists = s.brief.some((x) => x.id === b.id);
      set({ brief: exists ? s.brief.map((x) => (x.id === b.id ? b : x)) : [...s.brief, b] });
      if (s.scenario) addRecords([briefRecord(b, s.scenario, s.now())]);
      get().log('brief_change', {
        id: b.id,
        kind: b.kind,
        protected: b.protected,
        op: exists ? 'update' : 'add',
      });
      if (!exists)
        pushTrail({
          actor: 'Human',
          summary: `Brief ${b.protected ? 'protected ' : ''}${b.kind}: ${b.text}`,
          evidence: [`E:brief:${b.id}`],
          decision: 'applied',
          deltas: [],
          uncertainty: b.check ? '' : 'Not machine-verifiable.',
          objectIds: [],
        });
      scheduleSave();
    },
    removeBrief: (id) => {
      set({ brief: get().brief.filter((b) => b.id !== id) });
      get().log('brief_change', { id, op: 'remove' });
      scheduleSave();
    },

    upsertStakeholder: (p) => {
      const s = get();
      const exists = s.stakeholders.some((x) => x.stakeholderId === p.stakeholderId);
      set({
        stakeholders: exists
          ? s.stakeholders.map((x) => (x.stakeholderId === p.stakeholderId ? p : x))
          : [...s.stakeholders, p],
      });
      if (s.scenario) addRecords([stakeholderRecord(p, s.scenario, s.now())]);
      get().log('stakeholder_change', { id: p.stakeholderId, op: exists ? 'update' : 'add' });
      scheduleSave();
    },
    removeStakeholder: (id) => {
      set({ stakeholders: get().stakeholders.filter((x) => x.stakeholderId !== id) });
      get().log('stakeholder_change', { id, op: 'remove' });
      scheduleSave();
    },
    addDeliberation: (d) => {
      const s = get();
      const rec: DeliberationRecord = {
        ...d,
        id: `dl-${s.deliberations.length + 1}`,
        createdAtSessionMs: s.now(),
      };
      set({ deliberations: [...s.deliberations, rec] });
      get().log('deliberation_add', { id: rec.id, status: rec.status, zone: rec.zoneId ?? null });
      pushTrail({
        actor: 'Human',
        summary: `Deliberation (${rec.status}): ${rec.note.slice(0, 120)}`,
        evidence: rec.relatedEvidenceIds,
        decision: 'applied',
        deltas: [],
        uncertainty: '',
        objectIds: [],
      });
      scheduleSave();
    },
    updateDeliberation: (id, patch) => {
      set({ deliberations: get().deliberations.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
      get().log('deliberation_add', { id, status: patch.status ?? null, op: 'update' });
      scheduleSave();
    },

    runAnalysis: async () => {
      const s = get();
      if (!s.scenario || !s.design || !s.comparison) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      const token = ++runToken;
      set({ simStatus: 'running', simError: null });
      const base = { scenario: s.scenario, presetId: s.presetId, hour: s.hour };
      try {
        const result = await runProxy(proxyAdapter, { ...base, design: s.design });
        if (token !== runToken) return;
        let compResult = get().comparisonResult;
        const compHash = hashInput({ ...base, design: s.comparison });
        if (!compResult || compResult.inputHash !== compHash) {
          compResult =
            compHash === result.inputHash
              ? result
              : await runProxy(proxyAdapter, { ...base, design: s.comparison });
          if (token !== runToken) return;
        }
        let justEdited: TrailEntry | null = null;
        const trail = get().trail.map((e) => {
          if (e.deltas === null && e.resultDesignId === s.design!.id && e.beforeMetrics) {
            const done = { ...e, deltas: consequenceDeltas(e.beforeMetrics, result) };
            if (e.actor === 'Human' && e.action) justEdited = done;
            return done;
          }
          return e;
        });
        // Resolve predictions about this design against the metric values before the edit.
        const editEntry = get().trail.find((e) => e.resultDesignId === s.design!.id && e.beforeMetrics);
        const predictions = get().predictions.map((p) => {
          if (p.outcome !== null || p.designId !== s.design!.id || !editEntry?.beforeMetrics) return p;
          const b = editEntry.beforeMetrics[p.metricId];
          const a = result.metrics.find((m) => m.id === p.metricId);
          if (b === undefined || !a) return p;
          const d = a.value - b;
          const tol = a.unit === '%' ? 1 : 0.01;
          return {
            ...p,
            outcome: (Math.abs(d) < tol
              ? 'no change'
              : d > 0
                ? 'increase'
                : 'decrease') as Prediction['outcome'],
          };
        });
        set({ current: result, comparisonResult: compResult, simStatus: 'ready', trail, predictions });
        const label = presetLabel();
        addRecords([
          ...recordsForResult(compResult, s.scenario, label, get().now()),
          ...recordsForResult(result, s.scenario, label, get().now()),
        ]);
        get().log('simulation_run', {
          hash: result.inputHash,
          ms: Math.round(result.durationMs),
          preset: s.presetId,
          engine: proxyAdapter.id,
        });
        const edited = justEdited as TrailEntry | null;
        const st = get();
        if (edited && LEVEL_INFO[st.initiative].proactiveQuestions && st.critic.status === 'idle') {
          void get().requestCritic('question', undefined, {
            kind: 'after-edit',
            editSummary: edited.summary,
          });
        }
      } catch (e) {
        if (token !== runToken) return;
        if (e instanceof SimulationCancelled) set({ simStatus: 'cancelled' });
        else set({ simStatus: 'error', simError: e instanceof Error ? e.message : 'Calculation failed' });
      }
    },

    cancelAnalysis: () => {
      runToken++;
      if (debounceTimer) clearTimeout(debounceTimer);
      proxyAdapter.cancel();
      set({ simStatus: 'cancelled' });
    },

    runTimeSlices: async () => {
      const s = get();
      if (!s.scenario || !s.design || !s.comparison) return;
      set({ timeSlices: { status: 'running', rows: [] } });
      try {
        const rows: TimeSliceRow[] = [];
        for (const p of s.scenario.presets) {
          const inp = { scenario: s.scenario, presetId: p.id, hour: p.hour };
          const current = await runProxy(sliceAdapter, { ...inp, design: s.design });
          const comparison = await runProxy(sliceAdapter, { ...inp, design: s.comparison });
          rows.push({ presetId: p.id, label: p.label, current, comparison });
          addRecords([
            ...recordsForResult(current, s.scenario, p.label, get().now()),
            ...recordsForResult(comparison, s.scenario, p.label, get().now()),
          ]);
        }
        if (get().design !== s.design) return;
        set({ timeSlices: { status: 'ready', rows } });
        get().log('timeslice_compare', { slices: rows.length });
      } catch {
        set({ timeSlices: { status: 'error', rows: [] } });
      }
    },

    requestCritic: async (mode, userQuestion, trigger) => {
      const s = get();
      if (!s.scenario || !s.design || !s.current || !s.comparisonResult) return;
      if (!modeAllowed(s.initiative, mode)) {
        set({ notice: `AI initiative "${LEVEL_INFO[s.initiative].label}" does not permit "${mode}".` });
        return;
      }
      const trig: InvocationTrigger =
        trigger ?? (userQuestion?.trim() ? { kind: 'typed-question' } : { kind: 'button', mode });
      const reason = whyNow(s.initiative, trig);
      set({ critic: { ...s.critic, status: 'loading' } });
      get().log('critic_request', {
        mode,
        provider: s.providerId,
        trigger: trig.kind,
        initiative: s.initiative,
      });
      const lastEdit = [...s.trail].reverse().find((e) => e.actor === 'Human' && e.action);
      const point = mode === 'explain' ? (s.inspectedCell ?? s.probe) : undefined;
      if (point) {
        const c = computeCell(
          buildContext({ scenario: s.scenario, design: s.design, presetId: s.presetId, hour: s.hour }),
          point.x,
          point.z,
        );
        addRecords([
          pointRecord(
            s.current,
            s.scenario,
            point.x,
            point.z,
            'heatStress',
            c.heatStress,
            confidenceFromUncertainty(c.uncertainty),
            c.uncertaintyReasons,
            s.now(),
          ),
        ]);
      }
      const ctx = buildCriticContext({
        mode,
        scenario: s.scenario,
        design: s.design,
        presetId: s.presetId,
        hour: s.hour,
        baseline: s.comparisonResult,
        current: s.current,
        priority: s.priority,
        userQuestion: userQuestion?.trim() || undefined,
        lastHumanAction: lastEdit?.summary,
        point,
        nextIds: { tree: get().nextObjectId('tree'), canopy: get().nextObjectId('canopy') },
        initiative: s.initiative,
        brief: s.brief,
      });
      const known = new Set(Object.keys(get().ledger));
      const out = await runCritic(s.providerId, ctx, s.scenario, s.design, known);
      const entryId = pushTrail({
        actor: out.actor,
        summary: `${mode[0]!.toUpperCase()}${mode.slice(1)}: ${out.response.question}`,
        evidence: out.response.observedEvidence.flatMap((e) => e.evidenceIds),
        decision: 'asked',
        deltas: [],
        uncertainty: out.response.uncertainty,
        objectIds: [],
      });
      if (out.response.interpretation)
        addRecords([
          aiInterpretationRecord(entryId, out.response.interpretation, out.actor, s.scenario, get().now()),
        ]);
      set({ critic: { status: 'idle', last: { ...out, mode, entryId, reason, answered: false } } });
      get().log('critic_question', {
        mode,
        actor: out.actor,
        suggestions: out.response.suggestions.length,
        evidenceIds: out.response.observedEvidence.flatMap((e) => e.evidenceIds).join(' '),
        trigger: trig.kind,
      });
    },

    answerCritic: (text) => {
      const t = text.trim().slice(0, 500);
      if (!t) return;
      const last = get().critic.last;
      pushTrail({
        actor: 'Human',
        summary: `Answer: ${t}`,
        evidence: last ? [`In reply to: ${last.response.question}`] : [],
        decision: 'answered',
        deltas: [],
        uncertainty: last?.response.uncertainty ?? '',
        objectIds: [],
      });
      if (last) set({ critic: { ...get().critic, last: { ...last, answered: true } } });
      get().log('critic_answer', { length: t.length });
    },

    previewSuggestion: (sg, origin = 'critic', actorOverride) => {
      const s = get();
      if (!s.scenario || !s.design) return;
      const actor = actorOverride ?? s.critic.last?.actor ?? 'Local Critic';
      if (origin === 'critic' && !LEVEL_INFO[s.initiative].suggestions) {
        set({ notice: 'The current AI initiative level does not permit suggestions.' });
        return;
      }
      if (origin !== 'what-if' && s.design.protectedIds.includes(actionObjectId(sg.action))) {
        set({ notice: 'That object is protected (human-only); AI changes to it cannot be previewed.' });
        return;
      }
      const v = validateAction(s.scenario, s.design, sg.action);
      if (!v.ok) {
        set({ notice: `Cannot be previewed: ${v.reason}` });
        return;
      }
      const design = applyAction(s.design, v.action, `preview-${sg.id}`);
      const token = ++previewToken;
      set({ preview: { suggestion: sg, actor, design, result: null, status: 'running', origin } });
      get().log(origin === 'what-if' ? 'counterfactual_preview' : 'suggestion_preview', {
        suggestion: sg.id,
        action: sg.action.type,
        actor,
      });
      pushTrail({
        actor,
        summary: `${origin === 'what-if' ? 'What-if preview' : 'Previewed suggestion'}: ${sg.label}`,
        evidence: [sg.rationale],
        decision: 'previewed',
        deltas: [],
        uncertainty: s.critic.last?.response.uncertainty ?? summariseUncertainty(s.current),
        objectIds: [actionObjectId(v.action)],
        action: v.action,
      });
      runProxy(previewAdapter, { scenario: s.scenario, design, presetId: s.presetId, hour: s.hour })
        .then((result) => {
          if (token !== previewToken) return;
          const p = get().preview;
          if (p && p.design.id === design.id) set({ preview: { ...p, result, status: 'ready' } });
        })
        .catch(() => {
          if (token !== previewToken) return;
          const p = get().preview;
          if (p) set({ preview: { ...p, status: 'error' } });
        });
    },

    acceptPreview: () => {
      const p = get().preview;
      if (!p) return;
      previewToken++;
      const r = get().dispatch(p.suggestion.action, {
        actor: p.actor,
        decision: 'accepted',
        evidence: [p.suggestion.rationale, 'Human explicitly accepted the previewed change.'],
      });
      if (r.ok) get().log('suggestion_accept', { suggestion: p.suggestion.id, origin: p.origin });
      else set({ notice: r.reason });
      set({ preview: null });
    },

    editPreview: (action) => {
      const p = get().preview;
      if (!p) return { ok: false, reason: 'Nothing to edit.' };
      const r = get().dispatch(action, {
        actor: 'Human',
        decision: 'revised',
        evidence: [`Revised from ${p.actor} suggestion: ${p.suggestion.label}`],
      });
      if (r.ok) {
        previewToken++;
        get().log('suggestion_edit', { suggestion: p.suggestion.id, origin: p.origin });
        set({ preview: null });
      }
      return r;
    },

    rejectPreview: () => {
      const p = get().preview;
      if (!p) return;
      previewToken++;
      pushTrail({
        actor: 'Human',
        summary: `Rejected ${p.origin === 'what-if' ? 'what-if' : 'suggestion'}: ${p.suggestion.label}`,
        evidence: [p.suggestion.rationale],
        decision: 'rejected',
        deltas: [],
        uncertainty: '',
        objectIds: [actionObjectId(p.suggestion.action)],
        action: p.suggestion.action,
      });
      get().log('suggestion_reject', { suggestion: p.suggestion.id, origin: p.origin });
      set({ preview: null });
    },

    setModelLedWeights: (w) => set({ modelLed: { ...get().modelLed, weights: w } }),

    generateModelLed: async () => {
      const s = get();
      if (
        !s.features.modelLed ||
        s.initiative !== 'model-led-study' ||
        !s.scenario ||
        !s.design ||
        !s.current
      )
        return;
      set({ modelLed: { ...s.modelLed, status: 'running', output: null } });
      const output = await generateAlternatives(
        s.scenario,
        s.design,
        s.presetId,
        s.hour,
        s.current,
        s.modelLed.weights,
        (input) => runProxy(sliceAdapter, input),
        { tree: get().nextObjectId('tree'), canopy: get().nextObjectId('canopy') },
      );
      if (get().design !== s.design) return;
      set({ modelLed: { ...get().modelLed, status: 'ready', output } });
      get().log('model_led_generate', {
        alternatives: output.alternatives.length,
        recommended: output.recommendedId,
      });
      pushTrail({
        actor: 'Model-led Baseline',
        summary: `Generated ${output.alternatives.length} alternatives; recommended ${output.alternatives[0]?.label ?? 'none'} (highest score under the shown weights)`,
        evidence: Object.entries(output.weights).map(([k, w]) => `${k} weight ${w}`),
        decision: 'asked',
        deltas: [],
        uncertainty:
          'Scores use uncalibrated proxies; unsupported considerations are listed with the alternatives.',
        objectIds: [],
      });
    },

    previewAlternative: (alt) => {
      get().previewSuggestion(
        {
          id: alt.id,
          label: alt.label,
          rationale: `Model-led score ${alt.score.toFixed(3)} under the visible weights.${alt.worsens.length ? ` Worsens: ${alt.worsens.map((w) => w.label).join('; ')}.` : ''}`,
          action: alt.action,
          expectedDirection: [],
          requiresSimulation: true,
        },
        'model-led',
        'Model-led Baseline',
      );
    },

    importReference: (text) => {
      const s = get();
      if (!s.scenario) return { ok: false, issues: ['No scenario loaded.'], warnings: [] };
      const parsed = parseReferenceDataset(text, s.scenario);
      if (!parsed.dataset)
        return { ok: false, issues: parsed.report.issues, warnings: parsed.report.warnings };
      const d = parsed.dataset;
      set({ reference: { dataset: d, warnings: parsed.report.warnings }, referenceLayerId: d.layers[0]!.id });
      addRecords(
        d.layers.map((l) => ({
          id: `E:ref:${hashText(d.metadata.filename + d.metadata.timestamp)}:${l.id}`,
          claimType: 'observed' as const,
          metricId: `reference.${l.id}`,
          sourceType: 'imported-reference' as const,
          sourceId: d.metadata.filename,
          engineName: d.metadata.sourceTool,
          scenarioVersion: s.scenario!.version,
          spatialExtent: { kind: 'site' as const, rect: d.grid.bounds },
          timePreset: d.metadata.presetId,
          assumptions: [d.metadata.provenanceNotes],
          confidence: 'not-applicable' as const,
          unitOrProxyLabel: l.unit,
          createdAtSessionMs: get().now(),
          provenance: {
            filename: d.metadata.filename,
            sourceTool: d.metadata.sourceTool,
            timestamp: d.metadata.timestamp,
            units: d.metadata.units,
            spatialResolution: d.metadata.spatialResolution,
            crsLabel: d.metadata.crsLabel,
            syntheticExample: String(d.metadata.syntheticExample),
          },
        })),
      );
      get().log('reference_import', {
        file: d.metadata.filename,
        layers: d.layers.length,
        synthetic: d.metadata.syntheticExample,
      });
      return { ok: true, issues: [], warnings: parsed.report.warnings };
    },
    clearReference: () => set({ reference: null, viewSource: 'proxy', referenceLayerId: null }),
    setViewSource: (v, layerId) =>
      set({ viewSource: v, referenceLayerId: layerId ?? get().referenceLayerId }),

    importDesign: (design, source) => {
      const s = get();
      if (!s.design) return;
      const before = metricMap(s.current);
      const next = { ...design, id: `d-${s.designCounter + 1}` };
      commitDesign(next, `Import from ${source}`);
      get().log('exchange_import', {
        source,
        designHash: designStateHash(next),
        designJson: JSON.stringify(next),
      });
      pushTrail({
        actor: 'Human',
        summary: `Imported design from ${source} (undoable)`,
        evidence: [],
        decision: 'applied',
        deltas: null,
        uncertainty: summariseUncertainty(s.current),
        objectIds: [],
        resultDesignId: next.id,
        beforeMetrics: before,
      });
      markChanged();
    },

    setLang: (l) => {
      set({ lang: l });
      get().log('language_change', { lang: l });
    },

    nextObjectId: (kind) => {
      const d = get().design;
      const used = new Set([...(d?.trees ?? []).map((t) => t.id), ...(d?.canopies ?? []).map((c) => c.id)]);
      let k = 1;
      while (used.has(`${kind}-${k}`)) k++;
      return `${kind}-${k}`;
    },

    snapshot: () => {
      const s = get();
      if (!s.scenario || !s.design || !s.comparison) return null;
      return {
        version: SAVED_SESSION_VERSION,
        scenarioId: s.scenario.id,
        sessionId: s.sessionId,
        design: s.design,
        comparison: s.comparison,
        undo: s.undo,
        redo: s.redo,
        trail: s.trail.slice(-1000),
        events: s.events.slice(-20000),
        presetId: s.presetId,
        hour: s.hour,
        priority: s.priority,
        designCounter: s.designCounter,
        initiative: s.initiative,
        stakeholders: s.stakeholders,
        deliberations: s.deliberations,
        brief: s.brief,
        predictions: s.predictions,
        studyCondition: s.features.conditionId,
      };
    },
  };
});

/** Synchronous engine access for small UI calculations (single cells); full runs use the worker. */
export { runSimulation };

export function resetStoreForTests(): void {
  runToken++;
  previewToken++;
  if (debounceTimer) clearTimeout(debounceTimer);
  if (saveTimer) clearTimeout(saveTimer);
}
