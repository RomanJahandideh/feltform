# Limitations

## Representational

- Colours, wind particles and wind sound are representational cues of proxy values; they are not physical sensations and
  do not convey thermal comfort.
- The walkthrough is desktop first-person; WebXR is experimental and untested on headsets in this build.
- Procedural primitive geometry; no materials beyond four generic ground types; no furniture, people or vegetation
  species.

## Simulation

- All environmental outputs are uncalibrated proxies (see [simulation-assumptions.md](simulation-assumptions.md)); only
  their direction of change is designed to be plausible, and even that holds within the documented equations only.
- Simplified sun (no equation of time or diffuse light), one ray per cell, no reflections or longwave exchange.
- Wind is a wake/corner heuristic; it cannot determine pedestrian wind safety.
- Tree risk is a planting-condition proxy without species, roots or water.
- Geometric attribution in "What changed?" can miss indirect effects (for example neighbourhood heat storage on tree
  risk) and does not decompose values causally.
- Sensitivity bars are local perturbations at one point and one moment.
- The validation harness reports agreement only; with no real reference data supplied, no validity claim can be made.

## Stakeholder

- Example roles and weights are placeholders, not real people or communities; any weights are whatever users enter.
- Weighted changes are a deliberation aid; they are not welfare, equity or fairness measures and are never aggregated
  across roles.

## AI

- The local critic is rule-based: its questions can be repetitive, miss what matters, or be phrased awkwardly.
- The external provider is optional, untested with participants, and depends on a third-party service; its outputs are
  constrained by validation but may still be unhelpful.
- Grounding checks verify numbers and evidence IDs, not the quality of reasoning in free-text interpretations.

## Study and generalisability

- No study has been conducted; every effect named in the protocol is a hypothesis.
- One fictional site and one mirrored variant; results from a future study may not transfer to real sites, other climates,
  other building types, or experienced professionals versus students.
- Questionnaire items are drafts or placeholders; standard instruments need verified wording and permissions.
- No power analysis has been completed; no sample size is proposed.

## Engineering

- Large sessions (thousands of events) are stored in `localStorage`, which has browser-specific size limits; autosave
  fails silently into an in-memory session if storage is full.
- Replay re-validates actions against the current scenario version; sessions from older scenario versions may produce
  integrity warnings.
- The optional server route is a development/preview middleware, not a hardened production service.
