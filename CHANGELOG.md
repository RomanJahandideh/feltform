# Changelog

All entries describe software changes. None reports study findings; no study has been run.

## 0.2.0 (2026-12-01): HCI and GenEnv upgrade

Gap report: [docs/upgrade-audit.md](docs/upgrade-audit.md).

- Four study conditions (A conventional visual analysis, B embodied, C model-led baseline, D question-first reflective AI),
  balanced rotation, mirrored near-transfer task, manipulation checks.
- AI Initiative dial (Off, Explain only, Question first, Suggest on request, Model led study only) enforced in the store,
  the sanitizer and previews; "Why did the AI speak now?"; per-object protection (human-only).
- Evidence Ledger with typed EvidenceRecords; AI evidence must cite valid, related IDs or the whole response is rejected.
- Causal Evidence Inspector: equation-term decomposition, comparison value, geometric attribution, local sensitivity,
  previewable minimal counterfactual, uncertainty and validity range.
- SimulationAdapter interface; FastProxyAdapter and ImportedReferenceAdapter; validation harness; synthetic format fixture.
- Researcher console with replay, hash-verified reconstruction, summaries, analysis CSV, raw and redacted exports;
  session schema v2 with explicit v1 migration.
- Stakeholder lenses, trade-off matrix, conflict pins, deliberation record (no fairness computation).
- Professional exchange: .feltform.json, GeoJSON, zone CSV, glTF; examples and Grasshopper quickstart.
- Design brief and constraints panel; Summer Morning time slice and across-time comparison.
- Exhibition mode with public/research terminology and kiosk reset.
- System card and Interaction Strategy card; human-AI guideline audit; expanded study package.
- Physics fix found by tests: shade canopies proposed by the critic, the inspector and the model-led baseline are now
  offset toward the sun so their shadow, not their footprint, covers the target.

## 0.1.0 (2026-11-30): MVP foundation

- Vite + React + TypeScript strict; Zod schemas; deterministic proxy engine in a Web Worker with directionality tests.
- Editable 3D North Campus Commons (fictional); Explore, Experience and Compare modes; snapshot undo/redo.
- Local reflective critic, optional Anthropic server route, suggestion previews with accept/edit/reject, Decision Trail.
