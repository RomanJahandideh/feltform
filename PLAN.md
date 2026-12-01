# FeltForm build plan

FeltForm: An Embodied Human-AI Microclimate Co-Designer for Early-Stage Landscape and Massing Design.
Research prototype by Roman Jahandideh.

## 1. Architecture

```
React UI (Explore / Experience / Compare / Study)
   |  user edits -> DesignAction (Zod-validated, constraint-checked)
   v
Zustand design store (pure reducer, snapshot undo/redo, decision trail, event log)
   |  design + preset + hour
   v
Simulation client -> Web Worker -> deterministic proxy engine (src/lib/simulation)
   |  SimResult (layers, zone metrics, uncertainty, hash, duration)
   v
Scene layers / probe / metric deltas / plan-view comparison
   |  baseline + current metrics, last human action, stated priority
   v
Critic provider (local rule engine | optional external LLM via server handler)
   |  CriticResponse (Zod-validated, suggestions re-validated as DesignActions)
   v
Ghost preview -> human Accept / Edit / Reject -> recorded in Decision Trail
```

## 2. Decision log

| # | Decision | Reason |
|---|----------|--------|
| D1 | Vite + React 18 + TypeScript strict instead of Next.js | The author's live prototypes deploy as static sites on GitHub Pages. Next.js API routes cannot run there. Vite matches the existing CurveWeave/Atlas stack and builds a static bundle that works offline after load. |
| D2 | Optional external critic runs as `server/critic-handler.ts`, mounted as Vite dev/preview middleware at `/api/critic` | Keeps `ANTHROPIC_API_KEY` server-side, keeps the static Pages build free of secrets, and the handler is framework-agnostic so it can move to a serverless function later. On GitHub Pages the endpoint is absent, the health check fails, and the UI uses the local critic. |
| D3 | Snapshot-based undo/redo (whole design per step) | Designs are small (tens of objects). Snapshots make undo provably exact and reproducible and simplify provenance. |
| D4 | Procedural primitive geometry, no model files | Lightweight repository, no licensing questions, deterministic scenes. |
| D5 | Grid 64 x 64 over an 80 m x 80 m site (1.25 m cells) | Readable spatial pattern, calculation in a few milliseconds in a worker. |
| D6 | Hash routing (`#/study`) | GitHub Pages has no server rewrites. |
| D7 | No charting library; small accessible SVG bars with text values | Fewer dependencies, every chart has a table alternative. |
| D8 | WebXR via three.js `renderer.xr` directly, not @react-three/xr | Avoids a version-coupled dependency; the button only renders when `navigator.xr.isSessionSupported('immersive-vr')` resolves true. |
| D9 | External model: `claude-opus-5-5` (overridable with `FELTFORM_CRITIC_MODEL`), JSON reply re-validated by FeltForm's own Zod schema | Free-form model output is never trusted; any failure falls back to the local critic. |

## 3. What is illustrative vs. what is a genuine system function

Scientifically illustrative (comparative proxies only, never engineering predictions):
shade/solar geometry simplifications, surface-temperature proxy, human heat-stress proxy, wind-exposure heuristic,
tree heat-stress risk proxy, uncertainty heuristic, material coefficients, fictional scenario, draft questionnaires.

Genuine system functions (implemented and tested as software):
editing, constraint validation, undo/redo, deterministic recalculation, hashing, worker offloading, metric deltas,
cell attribution heuristic (geometric, labelled as such), critic grounding and schema validation, suggestion preview
and human approval, decision trail, study conditions, counterbalancing, local logging and JSON/CSV export.

## 4. Milestones

- [x] Phase 0 inspect and protect (new standalone repository, website repository untouched until integration)
- [x] Phase 1 plan
- [x] Phase 2 foundation: config, schemas, store, design tokens, CI
- [x] Phase 3 editable 3D scenario
- [x] Phase 4 proxy simulation in a worker, layers, uncertainty
- [x] Phase 5 Experience mode and Compare mode
- [x] Phase 6 local critic, optional external provider, decision trail
- [x] Phase 7 Study mode
- [x] Phase 8 documentation, tests, e2e, polish

## 4b. Upgrade milestones (HCI and GenEnv upgrade, see docs/upgrade-audit.md)

- [x] U1 Gap report
- [x] U2 Four-condition study architecture (A-D)
- [x] U3 InitiativePolicy and Agency Dial, protected objects
- [x] U4 EvidenceRecord ledger and grounding enforcement
- [x] U5 Causal Evidence Inspector, uncertainty propagation
- [x] U6 SimulationAdapter: fast proxy and imported reference, validation harness
- [x] U7 Session replay and researcher console, schema migration
- [x] U8 Stakeholder deliberation
- [x] U9 Professional exchange (.feltform.json, GeoJSON, CSV, glTF)
- [x] U10 Multi-temporal comparison and exhibition mode
- [x] U11 Research documentation and study package
- [x] U12 Tests, accessibility, full quality suite, demo script

| # | Decision | Reason |
|---|----------|--------|
| D10 | Upgrade folded into the build before first release instead of retrofitting | The brief arrived mid-build; nothing was released, so retained modules were extended, not replaced |
| D11 | Imported reference layers shown only in the 2D plan with an amber dashed frame | Guarantees they are never visually confused with the 3D proxy overlay |
| D12 | Question-first never proposes geometry; suggestions require an explicit switch to Suggest on request | Reconciles brief 4.1 (D) with 4.2 (question-first does not propose geometry) |
| D13 | Stakeholder changes are never aggregated across roles | Prevents any implicit fairness or welfare score |
| D14 | Protection is outside the undo history | Undo can never silently unlock an object from AI changes |

## 5. Main schemas (src/lib/schemas)

`Scenario`, `Design`, `DesignAction`, `SimResult`, `InteractionEvent`, `CriticResponse`, `TrailEntry`,
`SavedSession`, `StudySession`. See docs/system-architecture.md.

## 6. Design risks

- Proxy values could be read as predictions: mitigated by the permanent notice, unit labels on every metric,
  and docs/simulation-assumptions.md.
- AI could be read as the designer: suggestions are ghost previews requiring explicit human approval.
- WebGL failure on low-end machines: low-quality mode, a tabular summary, and the plan view work without 3D.
- Study mode could be mistaken for an approved protocol: every consent and questionnaire screen is labelled draft.

## 7. Acceptance checklist

See README "Acceptance status". At the end of the build: lint clean, type-check clean, 77 unit/component tests, 12 Playwright e2e + axe tests, production build: all passing locally.
