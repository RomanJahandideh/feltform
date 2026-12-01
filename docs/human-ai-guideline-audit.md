# Human-AI interaction guideline audit

Guidelines paraphrased from Amershi et al., "Guidelines for Human-AI Interaction" (CHI 2019) and Horvitz, "Principles of
mixed-initiative user interfaces" (CHI 1999). Both citations are listed for verification in
[source-verification.md](source-verification.md). A document existing is not counted as compliance: each row points to a
UI state or an automated test. Remaining gaps are stated.

| Guideline | Design requirement in FeltForm | Where implemented | Test / inspection | Remaining gap |
|---|---|---|---|---|
| Make clear what the system can do | Permanent notice; System card lists intended and non-intended use, supported inputs, action boundaries | `NoticeBar` (Workspace.tsx), `SystemTab.tsx` | e2e demo asserts the notice text; axe checks the System route content | No user test of whether people read it |
| Make clear how well it can do it | Every metric shows unit label and confidence; validity range; unsupported interpretations; low-sun and tall-building warnings | `EvidenceTab`, `LedgerPanel`, engine warnings | `tests/engine.test.ts` honest labelling; `tests/critic.test.ts` uncertainty propagation | Confidence is itself a heuristic |
| Show why the system acted | "Why did the AI speak now?" on every response; level description; trail entry with trigger | `whyNow` in `initiative.ts`, `CriticCard` | `tests/store.test.ts` checks the after-edit reason text | |
| Time services on context / scope assistance under uncertainty | Question-first asks once after a recalculated edit; never speaks while a run is pending; declines unanswerable questions | `store.runAnalysis` proactive branch; `unsupportedTopics` | `tests/store.test.ts`, `tests/critic.test.ts` (declines temperature/safety) | Fixed trigger; no adaptive timing |
| Support efficient invocation | Mode buttons, typed questions, "Switch to Suggest on request" shortcut, inspector "What if?" | `AiTab.tsx`, `CausalInspector.tsx` | e2e demo uses each control | |
| Support efficient dismissal | Initiative "Off"; Reject on every preview; Discard on what-if; answers optional | `AiTab.tsx` | e2e condition tests; store tests | |
| Support efficient correction | "Edit before applying" for suggestions; every change undoable; reset undoable | `EditSuggestion.tsx`, store undo/redo | e2e demo edits a suggestion; `tests/store.test.ts` undo after accept | |
| Make consequences reversible | Ghost previews; nothing applies without Accept; snapshot undo/redo | `previewSuggestion`, `acceptPreview` | `tests/store.test.ts` (preview changes nothing; accepted change undone) | |
| Provide global controls | AI Initiative dial; protected-object locks; provider selector; preferences | `AiTab.tsx`, `PropertiesPanel.tsx` | `tests/critic.test.ts` policy matrix; store protection tests | Per-object locks only, no per-zone lock |
| Make changes traceable over time | Decision Trail with actor, evidence, decision, consequence, uncertainty; replay with hash verification | `HistoryTab.tsx`, `replay/index.ts` | `tests/store.test.ts` replay reconstructs all hashes; e2e opens replay | |
| Ground claims in evidence | Evidence IDs required; numbers checked against records; forbidden units rejected | `sanitize.ts` | `tests/critic.test.ts` rejection cases | Reasoning quality in prose is not checked |
| Respect user priorities and protected intent | Protected objects never targeted; protected brief intentions sent to the critic | `checkAiAction`, `briefIntentions` in context | `tests/critic.test.ts`, `tests/research.test.ts` model-led | The local critic only quotes intentions; it does not reason about them |
| Mitigate social biases / avoid unsupported judgments | No fairness, comfort, safety or health claims; stakeholder weights user-entered | `stakeholders/index.ts`, sanitizer | `tests/research.test.ts` (no fairness text), critic forbidden-claims tests | |
| Remember recent interactions | Critic context includes last human action and stated priority | `buildCriticContext` | critic tests | No longer-term memory by design |

## Inspection checklist before a study

- Re-run `npm test` and `npm run test:e2e` on the study build.
- Walk each condition with a screen reader (NVDA or VoiceOver) and keyboard only.
- Check that condition C's banner and D's initiative options match the protocol.
