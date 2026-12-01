/**
 * Session migration, export bundles, replay reconstruction and analysis summaries.
 * Everything is local and pure: summaries never mutate the raw log.
 */
import { z } from 'zod';
import {
  DesignActionSchema,
  DesignSchema,
  SavedSessionSchema,
  SavedSessionV1Schema,
  type Design,
  type InitiativeLevel,
  type InteractionEvent,
  type SavedSession,
  type Scenario,
} from '../schemas';
import { designFromScenario } from '../scenarios';
import { applyAction, validateAction } from '../state/actions';
import { csvField } from '../export';
import { hashText } from '../evidence/ledger';

/** Content hash of a design (ignores the volatile design id). */
export function designStateHash(d: Design): string {
  return hashText(
    JSON.stringify({
      t: d.trees,
      c: d.canopies,
      s: d.surfaces,
      b: d.buildings,
      p: [...d.protectedIds].sort(),
    }),
  );
}

export const EXPORT_FORMAT = 'feltform-session-export';
export const ExportBundleSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  exportVersion: z.literal(1),
  scenarioId: z.string(),
  scenarioVersion: z.string(),
  engineVersion: z.string(),
  exportedAtSessionMs: z.number(),
  redacted: z.boolean(),
  session: z.unknown(),
});

export class MigrationError extends Error {}

/**
 * Accept a session or an export bundle of any supported version and return the current version.
 * Version 1 is migrated explicitly; unknown versions fail with a readable message.
 */
export function migrateSession(raw: unknown): { session: SavedSession; migratedFrom: number | null } {
  if (!raw || typeof raw !== 'object')
    throw new MigrationError('Not a FeltForm session: expected a JSON object.');
  const bundle = ExportBundleSchema.safeParse(raw);
  const candidate = (bundle.success ? bundle.data.session : raw) as { version?: unknown };
  if (!candidate || typeof candidate !== 'object')
    throw new MigrationError('The export bundle contains no session.');
  const v = candidate.version;
  if (v === 2) {
    const p = SavedSessionSchema.safeParse(candidate);
    if (!p.success)
      throw new MigrationError(
        `Session (version 2) failed validation at "${p.error.issues[0]?.path.join('.')}".`,
      );
    return { session: p.data, migratedFrom: null };
  }
  if (v === 1) {
    const p = SavedSessionV1Schema.safeParse(candidate);
    if (!p.success)
      throw new MigrationError(
        `Session (version 1) failed validation at "${p.error.issues[0]?.path.join('.')}".`,
      );
    const s = p.data;
    return {
      session: {
        ...s,
        version: 2,
        initiative: 'question-first',
        stakeholders: [],
        deliberations: [],
        brief: [],
        predictions: [],
        studyCondition: null,
      },
      migratedFrom: 1,
    };
  }
  throw new MigrationError(
    `Unsupported session version: ${JSON.stringify(v)}. This build reads versions 1 and 2.`,
  );
}

export function makeBundle(
  session: SavedSession,
  scenario: Scenario,
  engineVersion: string,
  t: number,
  redacted: boolean,
): z.infer<typeof ExportBundleSchema> {
  return {
    format: EXPORT_FORMAT,
    exportVersion: 1,
    scenarioId: scenario.id,
    scenarioVersion: scenario.version,
    engineVersion,
    exportedAtSessionMs: Math.round(t),
    redacted,
    session: redacted ? redactSession(session) : session,
  };
}

const R = '[redacted]';
/** Remove free text typed by people. Structure, counts and timings are kept. */
export function redactSession(s: SavedSession): SavedSession {
  return {
    ...s,
    priority: s.priority ? R : '',
    trail: s.trail.map((e) => (e.decision === 'answered' ? { ...e, summary: `Answer: ${R}` } : e)),
    brief: s.brief.map((b) => ({
      ...b,
      text: R,
      sourceRef: b.sourceRef ? R : undefined,
      sourceAuthor: b.sourceAuthor ? R : undefined,
    })),
    deliberations: s.deliberations.map((d) => ({ ...d, note: R, decidedBy: d.decidedBy ? R : '' })),
    stakeholders: s.stakeholders.map((p) => ({
      ...p,
      notes: p.notes ? R : undefined,
      enteredBy: p.enteredBy ? R : '',
    })),
    events: s.events.map((e) => {
      const data = { ...e.data };
      for (const k of ['text', 'note', 'priority']) if (k in data) data[k] = R;
      return { ...e, data };
    }),
  };
}

export interface ReplayFrame {
  eventIndex: number;
  event: InteractionEvent;
  design: Design;
  designStateHash: string;
  recordedHash: string | null;
  hashMatches: boolean | null;
  initiativeLevel: InitiativeLevel;
  visibleMode: string;
  presetId: string | null;
  condition: string | null;
  selected: string | null;
  activeEvidenceIds: string[];
  actor: string;
}

const DESIGN_EVENTS = new Set([
  'object_add',
  'object_move',
  'object_resize',
  'object_delete',
  'material_change',
  'building_change',
]);

/** Rebuild the state after every event by re-applying logged actions with the live undo rules. */
export function reconstruct(
  scenario: Scenario,
  events: InteractionEvent[],
): { frames: ReplayFrame[]; warnings: string[] } {
  const warnings: string[] = [];
  const baseline = designFromScenario(scenario);
  let design: Design = baseline;
  let undo: Design[] = [];
  let redo: Design[] = [];
  let initiative: InitiativeLevel = 'question-first';
  let mode = 'explore';
  let preset: string | null = null;
  let condition: string | null = null;
  let selected: string | null = null;
  let evidence: string[] = [];
  const frames: ReplayFrame[] = [];
  let lastSeq = -1;
  let lastT = -1;
  const keepProtected = (d: Design) => ({ ...d, protectedIds: design.protectedIds });

  events.forEach((e, idx) => {
    if (e.seq !== lastSeq + 1 && lastSeq >= 0)
      warnings.push(`Sequence gap before event ${e.seq} (previous ${lastSeq}).`);
    if (e.t < lastT) warnings.push(`Time goes backwards at event ${e.seq}.`);
    lastSeq = e.seq;
    lastT = e.t;
    const d = e.data;
    if (e.type === 'session_start' && idx === 0) {
      design = baseline;
      undo = [];
      redo = [];
    } else if (DESIGN_EVENTS.has(e.type)) {
      const parsed =
        typeof d.actionJson === 'string' ? DesignActionSchema.safeParse(safeJson(d.actionJson)) : null;
      if (!parsed?.success) warnings.push(`Event ${e.seq} (${e.type}) has no replayable action.`);
      else {
        const v = validateAction(scenario, design, parsed.data);
        if (!v.ok) warnings.push(`Event ${e.seq}: logged action no longer validates (${v.reason}).`);
        else {
          undo.push(design);
          redo = [];
          design = applyAction(design, v.action, `r-${e.seq}`);
        }
      }
    } else if (e.type === 'undo') {
      const prev = undo.pop();
      if (prev) {
        redo.push(design);
        design = keepProtected(prev);
      } else warnings.push(`Event ${e.seq}: undo with empty history.`);
    } else if (e.type === 'redo') {
      const next = redo.pop();
      if (next) {
        undo.push(design);
        design = keepProtected(next);
      } else warnings.push(`Event ${e.seq}: redo with empty history.`);
    } else if (e.type === 'reset') {
      undo.push(design);
      redo = [];
      design = { ...baseline, protectedIds: design.protectedIds };
    } else if (e.type === 'protect_toggle' && typeof d.object === 'string') {
      const set = new Set(design.protectedIds);
      if (d.protected === true) set.add(d.object);
      else set.delete(d.object);
      design = { ...design, protectedIds: [...set] };
    } else if (e.type === 'exchange_import' && typeof d.designJson === 'string') {
      const p = DesignSchema.safeParse(safeJson(d.designJson));
      if (p.success) {
        undo.push(design);
        redo = [];
        design = p.data;
      } else warnings.push(`Event ${e.seq}: imported design could not be read.`);
    } else if (e.type === 'mode_change') {
      if (typeof d.mode === 'string') mode = d.mode;
      if (typeof d.preset === 'string') preset = d.preset;
    } else if (e.type === 'initiative_change' && typeof d.level === 'string') {
      initiative = d.level as InitiativeLevel;
    } else if (e.type === 'condition_assigned' && typeof d.condition === 'string') {
      condition = d.condition;
    } else if (e.type === 'object_select') {
      selected = typeof d.object === 'string' ? d.object : null;
    } else if (e.type === 'critic_question' && typeof d.evidenceIds === 'string') {
      evidence = d.evidenceIds.split(' ').filter(Boolean);
    }
    const h = designStateHash(design);
    const recorded = typeof d.designHash === 'string' ? d.designHash : null;
    if (recorded && recorded !== h)
      warnings.push(`Event ${e.seq}: reconstructed design hash ${h} differs from recorded ${recorded}.`);
    frames.push({
      eventIndex: idx,
      event: e,
      design,
      designStateHash: h,
      recordedHash: recorded,
      hashMatches: recorded ? recorded === h : null,
      initiativeLevel: initiative,
      visibleMode: mode,
      presetId: preset,
      condition,
      selected,
      activeEvidenceIds: evidence,
      actor: actorOf(e),
    });
  });
  return { frames, warnings };
}

const SYSTEM_EVENTS = new Set(['session_start', 'simulation_run', 'condition_assigned', 'session_end']);

/** Who caused an event, as far as the log can tell. */
export function actorOf(e: InteractionEvent): string {
  const d = e.data;
  if (typeof d.actor === 'string') return d.actor;
  if (SYSTEM_EVENTS.has(e.type) || d.by === 'system-default') return 'System';
  if (e.type === 'critic_request' || e.type === 'critic_question')
    return d.trigger === 'after-edit'
      ? 'AI (own initiative)'
      : e.type === 'critic_question'
        ? 'AI (on request)'
        : 'Human';
  return 'Human';
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export interface SessionSummary {
  events: number;
  durationMs: number;
  byType: Record<string, number>;
  humanEdits: number;
  aiAcceptedEdits: number;
  humanRevisedSuggestions: number;
  suggestions: { previewed: number; accepted: number; edited: number; rejected: number };
  undos: number;
  criticRequests: Record<string, number>;
  initiativeChanges: number;
}

/** Counts only; the input array is read, never modified. */
export function summarize(events: readonly InteractionEvent[]): SessionSummary {
  const byType: Record<string, number> = {};
  const criticRequests: Record<string, number> = {};
  let humanEdits = 0;
  let aiAccepted = 0;
  let revised = 0;
  for (const e of events) {
    byType[e.type] = (byType[e.type] ?? 0) + 1;
    if (DESIGN_EVENTS.has(e.type)) {
      if (e.data.decision === 'accepted') aiAccepted++;
      else if (e.data.decision === 'revised') revised++;
      else humanEdits++;
    }
    if (e.type === 'critic_request') {
      const m = String(e.data.mode ?? 'unknown');
      criticRequests[m] = (criticRequests[m] ?? 0) + 1;
    }
  }
  const last = events.at(-1);
  return {
    events: events.length,
    durationMs: last ? last.t : 0,
    byType,
    humanEdits,
    aiAcceptedEdits: aiAccepted,
    humanRevisedSuggestions: revised,
    suggestions: {
      previewed: byType.suggestion_preview ?? 0,
      accepted: byType.suggestion_accept ?? 0,
      edited: byType.suggestion_edit ?? 0,
      rejected: byType.suggestion_reject ?? 0,
    },
    undos: byType.undo ?? 0,
    criticRequests,
    initiativeChanges: byType.initiative_change ?? 0,
  };
}

export function analysisCsv(frames: ReplayFrame[]): string {
  const header = [
    'event_index',
    'seq',
    't_ms',
    'type',
    'actor',
    'decision',
    'condition',
    'initiative',
    'mode',
    'preset',
    'selected',
    'design_hash',
    'recorded_hash',
    'hash_matches',
  ];
  const rows = frames.map((f) =>
    [
      f.eventIndex,
      f.event.seq,
      f.event.t,
      f.event.type,
      f.actor,
      f.event.data.decision ?? '',
      f.condition ?? '',
      f.initiativeLevel,
      f.visibleMode,
      f.presetId ?? '',
      f.selected ?? '',
      f.designStateHash,
      f.recordedHash ?? '',
      f.hashMatches === null ? '' : f.hashMatches,
    ]
      .map(csvField)
      .join(','),
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}
