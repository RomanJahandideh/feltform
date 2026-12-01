/**
 * Deterministic local reflective critic. Works with no network and no API key.
 *
 * Contract: every number it states comes from the CriticContext; it asks exactly one question;
 * it offers at most three reversible suggestions expressed as DesignActions; it never applies
 * anything itself; it names trade-offs and uncertainty and refuses unsupported interpretations.
 */
import type { CriticResponse, EvidenceItem, Suggestion } from '../schemas';
import type { CriticContext } from './context';
import { materialLabel } from '../state/actions';
import { sunwardOffset } from '../simulation/sun';

type M = CriticContext['metrics'][number];

const isPct = (m: M) => m.unit === '%';
const fmt = (m: M, v: number) => (isPct(m) ? `${Math.round(v)}%` : v.toFixed(2));
const round = (m: M, v: number) => (isPct(m) ? Math.round(v * 10) / 10 : Math.round(v * 1000) / 1000);
/** Normalised magnitude so % and 0-1 proxies can be ranked together. */
const magnitude = (m: M) => Math.abs(isPct(m) ? m.delta / 100 : m.delta);
const meaningful = (m: M) => (isPct(m) ? Math.abs(m.delta) >= 1 : Math.abs(m.delta) >= 0.01);

/** Is this change a gain, a burden, or neither, given the metric's polarity? */
export function valence(m: M): 'gain' | 'burden' | 'neutral' {
  if (!meaningful(m) || m.increaseIs === 'neutral') return 'neutral';
  const up = m.delta > 0;
  return (m.increaseIs === 'gain') === up ? 'gain' : 'burden';
}

export function toEvidence(m: M): EvidenceItem {
  return {
    metricId: m.id,
    label: m.label,
    before: round(m, m.baseline),
    after: round(m, m.current),
    delta: round(m, m.delta),
    unit: m.unit,
    confidence: m.confidence,
    evidenceIds: Array.from(new Set([m.baselineEvidenceId, m.currentEvidenceId])),
  };
}

const metric = (c: CriticContext, id: string) => c.metrics.find((m) => m.id === id);

function zoneLabel(c: CriticContext, m: M): string {
  const zid = m.id.split('.')[1];
  return c.zones.find((z) => z.id === zid)?.label.toLowerCase() ?? 'the site';
}

const UNSUPPORTED_TOPICS: Array<[RegExp, string]> = [
  [/(degree|celsius|fahrenheit|temperature in|°)/i, 'actual air or surface temperatures'],
  [/(utci|pet\b|thermal comfort index)/i, 'validated thermal-comfort indices such as UTCI or PET'],
  [/(safe|safety|danger)/i, 'safety'],
  [/(fair|fairness|equit|justice)/i, 'fairness or equity'],
  [/(health|medical|heat stroke|illness)/i, 'health outcomes'],
  [/(cost|price|budget|carbon|energy use)/i, 'cost, carbon or energy use'],
  [/(sustainab)/i, 'sustainability as a whole'],
  [/(best design|optimal|optimum|which design is better)/i, 'a single best or optimal design'],
  [/(wind speed|m\/s|km\/h|gust)/i, 'wind speeds or gusts'],
];

export function unsupportedTopics(text: string): string[] {
  return UNSUPPORTED_TOPICS.filter(([re]) => re.test(text)).map(([, label]) => label);
}

function uncertaintyText(c: CriticContext, used: M[]): string {
  const parts: string[] = [];
  const low = used.filter((m) => m.confidence === 'low');
  if (low.length) parts.push(`Confidence is low for ${low.map((m) => m.label.toLowerCase()).join('; ')}.`);
  if (used.some((m) => m.id.startsWith('wind')) || c.mode === 'explain')
    parts.push('The wind layer is a heuristic and cannot determine pedestrian wind safety.');
  for (const w of c.warnings.slice(0, 2)) parts.push(w);
  parts.push('All values are comparative proxies from a simplified model, not engineering predictions.');
  return parts.join(' ');
}

function seatingRect(c: CriticContext) {
  return c.zones.find((z) => z.id === 'seating')?.rect ?? c.zones[0]!.rect;
}

/** Build up to three minimal, reversible, deterministic suggestions from the current state. */
export function localSuggestions(c: CriticContext): Suggestion[] {
  const out: Suggestion[] = [];
  const seat = seatingRect(c);
  const cx = (seat.minX + seat.maxX) / 2;
  const cz = (seat.minZ + seat.maxZ) / 2;
  const hsSeat = metric(c, 'heat_stress.seating');
  const shadeSeat = metric(c, 'shade_cover.seating');
  const canopyOverSeat = c.design.canopies.some(
    (k) => k.x >= seat.minX && k.x <= seat.maxX && k.z >= seat.minZ && k.z <= seat.maxZ,
  );

  if (hsSeat && shadeSeat && shadeSeat.current < 60 && !canopyOverSeat) {
    // Offset toward the sun so the canopy's shadow (not its footprint) covers the seats.
    const off = sunwardOffset(c.sun, 3.4, 6);
    out.push({
      id: 'sg-canopy-seating',
      label: 'Preview a light shade canopy over the seating zone',
      rationale: `Seating shade coverage is ${fmt(shadeSeat, shadeSeat.current)} and its heat-stress proxy is ${fmt(hsSeat, hsSeat.current)}. A fabric canopy blocks most direct sun underneath; it does not change the paving or the wind heuristic.`,
      action: {
        type: 'add_canopy',
        canopy: {
          id: c.nextIds.canopy,
          label: 'Seating shade canopy',
          x: Math.round((cx + off.dx) * 10) / 10,
          z: Math.round((cz + off.dz) * 10) / 10,
          width: 8,
          depth: 6,
          rotationDeg: 0,
          height: 3.5,
          transmittance: 0.15,
        },
      },
      expectedDirection: [
        { metricId: 'shade_cover.seating', direction: 'increase' },
        { metricId: 'heat_stress.seating', direction: 'decrease' },
        { metricId: 'wind.seating', direction: 'uncertain' },
      ],
      requiresSimulation: true,
    });
  }

  const seatSurface = c.design.surfaces.find((s) => s.id === 'seating-terrace');
  const surfSeat = metric(c, 'surface_temp.seating');
  if (seatSurface && seatSurface.material === 'dark_paving' && surfSeat) {
    out.push({
      id: 'sg-seating-paving',
      label: 'Preview light permeable paving on the seating terrace',
      rationale: `The seating terrace is ${materialLabel(seatSurface.material)}, and its surface-temperature proxy is ${fmt(surfSeat, surfSeat.current)}. Lighter, permeable ground has higher albedo and lower heat storage in the model.`,
      action: { type: 'set_material', surfaceId: 'seating-terrace', material: 'light_permeable' },
      expectedDirection: [
        { metricId: 'surface_temp.seating', direction: 'decrease' },
        { metricId: 'heat_stress.seating', direction: 'decrease' },
      ],
      requiresSimulation: true,
    });
  }

  const highTrees = c.treeRisks.filter((t) => t.currentLevel === 'high');
  const south = c.design.surfaces.find((s) => s.id === 'south-forecourt');
  if (highTrees.length && south && south.material === 'dark_paving') {
    out.push({
      id: 'sg-forecourt-paving',
      label: 'Preview light permeable paving in the south forecourt',
      rationale: `${highTrees.map((t) => t.label).join(' and ')} ${highTrees.length > 1 ? 'are' : 'is'} at high illustrative heat-stress risk. Their surroundings are dark paving with high heat storage and no soil support in the model.`,
      action: { type: 'set_material', surfaceId: 'south-forecourt', material: 'light_permeable' },
      expectedDirection: [
        { metricId: 'tree_risk.mean', direction: 'decrease' },
        { metricId: 'surface_temp.south-forecourt', direction: 'decrease' },
      ],
      requiresSimulation: true,
    });
  }

  // A tree placed toward the sun from the seating centre, so its crown shadow falls on the seats.
  if (out.length < 3 && c.sun.elevationDeg > 5) {
    const el = (c.sun.elevationDeg * Math.PI) / 180;
    const az = (c.sun.azimuthDeg * Math.PI) / 180;
    const crownCentre = 2.2 + 3.5;
    const reach = Math.min(14, crownCentre / Math.tan(el));
    const x = Math.round((cx + Math.sin(az) * reach) * 10) / 10;
    const z = Math.round((cz - Math.cos(az) * reach) * 10) / 10;
    out.push({
      id: 'sg-tree-sunward',
      label: 'Preview a medium-canopy tree on the sun side of the seating',
      rationale: `At this preset the sun is at ${Math.round(c.sun.azimuthDeg)} degrees azimuth and ${Math.round(c.sun.elevationDeg)} degrees elevation, so a crown about ${reach.toFixed(1)} m toward the sun would cast shade on the seating centre. Its own planting conditions will be reported after recalculation.`,
      action: {
        type: 'add_tree',
        tree: {
          id: c.nextIds.tree,
          label: 'Seating shade tree',
          x,
          z,
          canopyDiameter: 7,
          density: 0.7,
          existing: false,
        },
      },
      expectedDirection: [
        { metricId: 'shade_cover.seating', direction: 'increase' },
        { metricId: 'tree_risk.mean', direction: 'uncertain' },
      ],
      requiresSimulation: true,
    });
  }

  // Respect the stated priority by moving tree-related ideas first when the designer asked for them.
  const allowed = out.filter((sg) => {
    const target =
      sg.action.type === 'add_tree'
        ? sg.action.tree.id
        : sg.action.type === 'add_canopy'
          ? sg.action.canopy.id
          : sg.action.type === 'set_material'
            ? sg.action.surfaceId
            : sg.action.id;
    return !c.protectedObjectIds.includes(target);
  });
  out.length = 0;
  out.push(...allowed);
  if (/tree/i.test(c.priority))
    out.sort((a, b) => Number(b.id.includes('forecourt')) - Number(a.id.includes('forecourt')));
  return out.slice(0, 3);
}

export function localCritic(c: CriticContext): CriticResponse {
  const changed = c.metrics.filter(meaningful).sort((a, b) => magnitude(b) - magnitude(a));
  const riskChanges = c.treeRisks.filter((t) => t.baselineLevel && t.baselineLevel !== t.currentLevel);
  const protectedIntent = c.briefIntentions.filter((b) => b.protected).map((b) => `"${b.text}"`);
  const priorityNote =
    (c.priority.trim() ? ` Your stated priority is "${c.priority.trim()}".` : '') +
    (protectedIntent.length ? ` Protected intentions: ${protectedIntent.join('; ')}.` : '');
  const flagged = unsupportedTopics(`${c.userQuestion ?? ''} ${c.priority}`);
  const unsupportedClaims = flagged.length
    ? flagged.map((t) => `The proxy model cannot establish ${t}; it only compares relative proxies.`)
    : undefined;

  // A direct question the model cannot answer is declined explicitly, then redirected.
  if (c.userQuestion && flagged.length) {
    const focus = metric(c, 'heat_stress.seating') ?? c.metrics[0]!;
    return {
      observedEvidence: [toEvidence(focus)],
      interpretation: `That question cannot be answered by the available proxy model, which does not compute ${flagged.join(', ')}. It can compare relative proxies between the comparison point and the current design.`,
      question: `Would a comparison of the relative heat-stress and shade proxies in ${zoneLabel(c, focus)} help with what you wanted to know?`,
      suggestions: [],
      uncertainty: uncertaintyText(c, [focus]),
      unsupportedClaims,
    };
  }

  if (c.mode === 'explain' && c.point) {
    const p = c.point;
    const t = p.terms;
    const termList = [
      ['weather preset background', t.preset],
      ['direct sun on the body', t.solar],
      ['warm ground (surface proxy)', t.surface],
    ] as const;
    const largest = [...termList].sort((a, b) => b[1] - a[1])[0]!;
    const evidence: EvidenceItem[] = [
      {
        metricId: 'point.heatStress',
        label: `Heat-stress proxy at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`,
        before: p.baselineHeatStress === null ? 'n/a' : Math.round(p.baselineHeatStress * 1000) / 1000,
        after: Math.round(p.heatStress * 1000) / 1000,
        delta:
          p.baselineHeatStress === null
            ? undefined
            : Math.round((p.heatStress - p.baselineHeatStress) * 1000) / 1000,
        unit: 'normalized proxy (0-1)',
        confidence: p.confidence,
        evidenceIds: [p.evidenceId],
      },
    ];
    const shadeBy = p.shadeBy.length ? `shaded by ${p.shadeBy.join(', ')}` : 'not shaded by any object';
    return {
      observedEvidence: evidence,
      interpretation: `At this point the proxy combines a base of ${t.base.toFixed(2)}, ${t.preset.toFixed(2)} from the weather preset, ${t.solar.toFixed(2)} from direct sun (${shadeBy}), and ${t.surface.toFixed(2)} from ${materialLabel(p.material)}, minus ${t.wind.toFixed(2)} for air movement. The largest term is ${largest[0]}.`,
      question: `Is ${largest[0]} the term you want to change here, or is another term more important for how this spot is used?`,
      suggestions: [],
      uncertainty: [
        p.uncertaintyReasons.length ? `Uncertainty here: ${p.uncertaintyReasons.join('; ')}.` : '',
        'The wind layer is a heuristic and cannot determine pedestrian wind safety.',
        'All values are comparative proxies, not engineering predictions.',
      ]
        .filter(Boolean)
        .join(' '),
      unsupportedClaims,
    };
  }

  if (c.mode === 'suggest') {
    const suggestions = localSuggestions(c);
    const used = ['heat_stress.seating', 'shade_cover.seating', 'surface_temp.seating']
      .map((id) => metric(c, id))
      .filter((m): m is M => !!m);
    return {
      observedEvidence: used.map(toEvidence),
      interpretation: suggestions.length
        ? `These are minimal, reversible options, each previewed before anything changes. None is the single best design; each trades something else.${priorityNote}`
        : 'No minimal suggestion applies to the current state within the scenario constraints.',
      question: suggestions.length
        ? 'Which of these, if any, fits what you want this iteration to achieve?'
        : 'What would you like to test next?',
      suggestions,
      uncertainty: uncertaintyText(c, used),
      unsupportedClaims,
    };
  }

  // compare and question modes
  if (!changed.length && !riskChanges.length) {
    const focus = ['heat_stress.seating', 'shade_cover.seating']
      .map((id) => metric(c, id))
      .filter((m): m is M => !!m);
    const hs = focus[0];
    const sh = focus[1];
    return {
      observedEvidence: focus.map(toEvidence),
      interpretation:
        'The current design matches the comparison point, so there are no consequences to compare yet.',
      question:
        hs && sh
          ? `The seating zone has ${fmt(sh, sh.current)} shade coverage and a heat-stress proxy of ${fmt(hs, hs.current)}. What do you expect to change there if you intervene?`
          : 'What do you expect your first intervention to change?',
      suggestions: [],
      uncertainty: uncertaintyText(c, focus),
      unsupportedClaims,
    };
  }

  const top = changed.slice(0, c.mode === 'question' ? 2 : 4);
  const gains = changed.filter((m) => valence(m) === 'gain');
  const burdens = changed.filter((m) => valence(m) === 'burden');
  const riskWorse = riskChanges.filter((t) => rank(t.currentLevel) > rank(t.baselineLevel!));

  const evidence = top.map(toEvidence);
  for (const t of riskChanges.slice(0, 2)) {
    if (evidence.length >= 6) break;
    evidence.push({
      metricId: `tree_risk.${t.treeId}`,
      label: `${t.label} heat-stress risk`,
      before: t.baselineLevel!,
      after: t.currentLevel,
      unit: 'illustrative risk',
      confidence: 'medium',
      evidenceIds: [t.baselineEvidenceId, t.currentEvidenceId].filter((x): x is string => !!x),
    });
  }

  const describe = (m: M) =>
    `${m.label.split(',')[0]} in ${zoneLabel(c, m)} ${m.delta > 0 ? 'rose' : 'fell'} from ${fmt(m, m.baseline)} to ${fmt(m, m.current)}`;
  const parts: string[] = [];
  if (gains.length) parts.push(`Gains: ${gains.slice(0, 2).map(describe).join('; ')}.`);
  if (burdens.length) parts.push(`Burdens: ${burdens.slice(0, 2).map(describe).join('; ')}.`);
  if (riskWorse.length)
    parts.push(
      `Tree risk worsened for ${riskWorse.map((t) => `${t.label} (${t.baselineLevel} to ${t.currentLevel})`).join(', ')}.`,
    );
  if (c.lastHumanAction) parts.push(`Most recent change: ${c.lastHumanAction}.`);

  let question: string;
  const g = gains[0];
  const b = burdens[0];
  if (g && (b || riskWorse.length)) {
    const short = (m: M) => (m.label.split(',')[0] ?? m.label).toLowerCase();
    const burdenText = b
      ? `the worsening of ${short(b)} in ${zoneLabel(c, b)}`
      : `the higher risk to ${riskWorse[0]!.label}`;
    question = `Which matters more for this iteration: the improved ${short(g)} in ${zoneLabel(c, g)}, or avoiding ${burdenText}?`;
  } else if (g) {
    question = `The changes so far read as gains in these proxies. What would you check before trusting that they hold at a different time of day?`;
  } else if (b) {
    question = `${describe(b)}. Was that an intended trade-off, or should the last change be revised?`;
  } else {
    question = 'Which of these differences matters most for how the space will be used?';
  }

  return {
    observedEvidence: evidence.slice(0, 6),
    interpretation: (parts.join(' ') + priorityNote).trim() || undefined,
    question,
    suggestions: [],
    uncertainty: uncertaintyText(c, top),
    unsupportedClaims,
  };
}

function rank(l: 'low' | 'medium' | 'high'): number {
  return l === 'low' ? 0 : l === 'medium' ? 1 : 2;
}
