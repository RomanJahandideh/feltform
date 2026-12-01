/**
 * DRAFT study instruments. None of these items is a validated instrument as written.
 * Standard instruments (NASA-TLX, UMUX-Lite) appear only as clearly marked placeholders: the exact
 * published wording and any permissions must be verified and inserted before an approved study.
 */
export interface LikertItem {
  id: string;
  text: string;
  scale: 7;
  source: 'custom-draft' | 'placeholder-standard';
}

export const TLX_PLACEHOLDER = [
  { id: 'tlx_mental', label: 'Mental demand' },
  { id: 'tlx_physical', label: 'Physical demand' },
  { id: 'tlx_temporal', label: 'Temporal demand' },
  { id: 'tlx_performance', label: 'Performance' },
  { id: 'tlx_effort', label: 'Effort' },
  { id: 'tlx_frustration', label: 'Frustration' },
];

export const UMUX_LITE_PLACEHOLDER: LikertItem[] = [
  {
    id: 'umux_1',
    text: '[PLACEHOLDER: insert verified UMUX-Lite item 1 wording]',
    scale: 7,
    source: 'placeholder-standard',
  },
  {
    id: 'umux_2',
    text: '[PLACEHOLDER: insert verified UMUX-Lite item 2 wording]',
    scale: 7,
    source: 'placeholder-standard',
  },
];

/** Custom, unvalidated draft items. Each targets one separately measured agency facet. */
export const AGENCY_ITEMS: LikertItem[] = [
  {
    id: 'ag_authorship',
    text: 'I feel that I am the author of the final design.',
    scale: 7,
    source: 'custom-draft',
  },
  {
    id: 'ag_control',
    text: 'I had control over the final form of the design.',
    scale: 7,
    source: 'custom-draft',
  },
  {
    id: 'ag_correct',
    text: 'When the system proposed something, I could correct or override it.',
    scale: 7,
    source: 'custom-draft',
  },
  { id: 'ag_why', text: 'I understood why the system acted when it did.', scale: 7, source: 'custom-draft' },
  {
    id: 'ag_pressure',
    text: 'I felt pressure to accept what the system proposed.',
    scale: 7,
    source: 'custom-draft',
  },
  {
    id: 'ag_responsibility',
    text: 'I am willing to take responsibility for the decisions in this design.',
    scale: 7,
    source: 'custom-draft',
  },
];

export const MANIPULATION_CHECKS = [
  { id: 'mc_walk', text: 'Could you walk through the site at eye level in this session?' },
  { id: 'mc_questions', text: 'Did the system ask you questions about the evidence?' },
  { id: 'mc_recommend', text: 'Did the system recommend one alternative as the highest scoring?' },
] as const;

export const CAUSAL_QUESTIONS = [
  {
    id: 'cq_change',
    text: 'Which change you made most affected the seating zone, and why (in this model)?',
    kind: 'text' as const,
  },
  {
    id: 'cq_lowsun',
    text: 'If the sun were lower in the west, which area would most likely gain shade first in this layout?',
    kind: 'choice' as const,
    options: ['Seating zone', 'Sunny south forecourt', 'North wind edge', 'Pedestrian route', 'Not sure'],
  },
];
