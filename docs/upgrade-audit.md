# Upgrade audit: HCI and GenEnv upgrade

Date of audit: 2026-11-30. Audited state: the in-progress MVP (no release yet, nothing deployed).

## 1. What existed when the upgrade brief arrived

| Module | State | Verified by |
|--------|-------|-------------|
| `src/lib/schemas/*` (Scenario, Design, DesignAction, SimResult, InteractionEvent, CriticResponse, TrailEntry, SavedSession) | Complete, Zod-validated | `tsc --noEmit` |
| `src/lib/simulation/engine.ts`, `config.ts`, `sun.ts` (deterministic proxy engine, per-cell term decomposition `computeCell`) | Complete | 13 passing directionality / determinism / labelling tests in `tests/engine.test.ts` |
| `src/lib/simulation/client.ts` + `src/workers/simulation.worker.ts` (off-main-thread, cancellable) | Complete | type-check |
| `src/lib/state/actions.ts` (`validateAction`, pure `applyAction`) | Complete | type-check |
| `src/lib/critic/*` (minimum-state context, deterministic local critic, sanitizer, provider with fallback) | Complete, but no evidence IDs and no initiative policy | type-check |
| `server/critic-handler.ts` (optional Anthropic route, rate limit, schema validation) | Complete | type-check |
| `src/lib/state/store.ts` (snapshot undo/redo, trail with consequences after recalculation, event log, autosave) | Complete for MVP scope | type-check |
| `src/components/scene/SceneCanvas.tsx` (3D scene, drag edit, ghost previews, first-person rig, particles, WebXR entry) | Written, not yet wired | none yet |
| Panels, study mode, docs, e2e | Not started | none |

## 2. Retained modules and why

- **Proxy engine**: it already exposes every equation term per cell (`computeCell`), which is exactly what the Causal Evidence
  Inspector needs. It becomes the `FastProxyAdapter`; no equation changes are required by the upgrade.
- **DesignAction vocabulary + `validateAction`**: the single gate for human edits, AI suggestions and model-led alternatives.
  The upgrade adds protected objects and initiative permissions as additional checks in front of it.
- **Snapshot undo/redo**: makes replay reconstruction exact; replay re-applies the logged actions with the same stack rules.
- **Critic context / sanitizer / provider**: kept; extended so every evidence item must cite EvidenceRecord IDs and so the
  initiative level gates which critic modes and action types are possible.
- **Store**: extended, not replaced.

## 3. Gaps against the upgrade brief and how each is closed

| Brief section | Gap in the MVP | Resolution |
|---|---|---|
| 4.1 Four conditions | Three conditions; no model-led baseline | `src/lib/study/conditions.ts` defines A-D as data; C uses `src/lib/critic/modelLed.ts` (explicit weighted objective) over the same engine and action set as D |
| 4.2 Agency Dial | None | `src/lib/critic/initiative.ts` (InitiativePolicy, permissions, protected IDs, why-invoked reasons); `Design.protectedIds` with lock icons |
| 4.3 Causal Evidence Inspector | Only an "Explain" critic mode | `src/lib/simulation/inspector.ts`: factor decomposition from the proxy equations, local sensitivity by perturbation, one counterfactual preview |
| 4.4 Evidence Ledger | Evidence was free text | `src/lib/evidence/ledger.ts`; AI evidence must cite valid IDs or the whole response is rejected |
| 4.5 Dual adapters | Engine called directly | `src/lib/simulation/adapters.ts` (FastProxyAdapter, ImportedReferenceAdapter) + `validation.ts` harness; synthetic import fixture labelled as such |
| 4.6 Replay / researcher console | Logs only | `#/researcher` route, `src/lib/replay/*`, explicit session migration v1 to v2 |
| 4.7 Stakeholder deliberation | None | `#People` tab, `src/lib/stakeholders/*`; no fairness score anywhere |
| 4.8 Professional exchange | Documentation only | `src/lib/exchange/*` (.feltform.json, GeoJSON, zone CSV, glTF), `examples/professional-exchange/` |
| 5.1 Brief and constraints | None | Brief panel; only numeric rules with executable logic are checked |
| 5.2 Multi-temporal | Two presets | Summer Morning preset added; across-time comparison table with best-slice warning |
| 5.3 Exhibition mode | None | `#/exhibit` route, kiosk reset, Public / Research language toggle |
| 5.4 Cards | None | System Card and Interaction Strategy Card in the System tab |
| 5.5 Guideline audit | None | `docs/human-ai-guideline-audit.md`, each item linked to a UI state or test |
| 6 Study package | Draft not started | `docs/study-protocol-draft.md`, codebook, data dictionary, preregistration outline, analysis placeholder |

## 4. Scientific assumptions that cannot be supported (reported, not hidden)

- The proxy engine is uncalibrated; the validation harness can only report agreement once a user supplies real reference data.
- Stakeholder weights are declared by whoever types them; they do not represent real communities.
- "Contributed within this proxy model" is the strongest causal wording available: factor decomposition is exact only for
  the additive proxy equations; sensitivity values are local perturbation results, not causal effects in the world.
- The model-led condition's weighted objective is an experimental baseline, not a recommendation method.
